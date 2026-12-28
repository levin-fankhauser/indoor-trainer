import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR_PROFILE } from "@shared/default-mappings";
import type {
  FinishSessionInput,
  SessionSampleInput,
  WorkoutDefinition,
} from "@shared/types";
import {
  WorkoutEngine,
  type LiveSamplePoint,
  type WorkoutCueEvent,
} from "../workout-engine";

function createTestHarness(
  definition: WorkoutDefinition,
  options?: { preSwitchSec?: number; random?: () => number },
) {
  let fakeNowMs = 0;
  let telemetryPower = 200;
  const ergCalls: number[] = [];
  const slopeCalls: Array<{ grade: number; sprintActive?: boolean }> = [];
  const cues: WorkoutCueEvent[] = [];
  const liveSamples: LiveSamplePoint[] = [];
  const batches: SessionSampleInput[][] = [];
  let completed: FinishSessionInput | null = null;

  const engine = new WorkoutEngine({
    definition,
    ftpWatts: 250,
    gearProfile: DEFAULT_GEAR_PROFILE,
    preSwitchSec: options?.preSwitchSec ?? 2.5,
    now: () => fakeNowMs,
    random: options?.random ?? (() => 0),
    getTelemetry: () => ({
      powerWatts: telemetryPower,
      cadenceRpm: 80,
      torqueNm: 24,
      speedKmh: 30,
      hrBpm: 155,
    }),
    onApplyErg: (watts) => ergCalls.push(watts),
    onApplySlope: (grade, sprintActive) => slopeCalls.push({ grade, sprintActive }),
    onCue: (event) => cues.push(event),
    onLiveSample: (point) => liveSamples.push(point),
    onSampleBatch: (batch) => batches.push(batch),
    onStateChange: () => {},
    onComplete: (result) => {
      completed = result;
    },
  });

  const advanceSec = (sec: number) => {
    const steps = Math.round(sec * 10);
    for (let i = 0; i < steps; i++) {
      fakeNowMs += 100;
      engine.tick();
    }
  };

  return {
    engine,
    ergCalls,
    slopeCalls,
    cues,
    liveSamples,
    batches,
    getCompleted: () => completed,
    setPower: (w: number) => {
      telemetryPower = w;
    },
    advanceSec,
    addRawMs: (ms: number) => {
      fakeNowMs += ms;
    },
  };
}

describe("WorkoutEngine", () => {
  it("performs automatic ERG -> Slope pre-switch using sprint gear and returns to ERG", () => {
    const def: WorkoutDefinition = {
      blocks: [
        { id: "prep", label: "Prep", durationSec: 10, mode: "erg", targetFtpPct: 50 },
        {
          id: "sprint",
          label: "Sprint",
          durationSec: 6,
          mode: "slope",
          isSprint: true,
          useSprintGear: true,
        },
        { id: "rest", label: "Rest", durationSec: 5, mode: "erg", targetFtpPct: 50 },
      ],
    };

    const h = createTestHarness(def, { preSwitchSec: 2.5 });
    h.engine.start();
    expect(h.ergCalls).toEqual([125]);

    h.advanceSec(7.0);
    expect(h.engine.getSnapshot().preSwitchActive).toBe(false);

    h.advanceSec(1.0); // 8.0s elapsed -> 2.0s remaining (<= 2.5s)
    expect(h.engine.getSnapshot().preSwitchActive).toBe(true);
    expect(h.slopeCalls[0]).toEqual({
      grade: DEFAULT_GEAR_PROFILE.grades[DEFAULT_GEAR_PROFILE.sprintGearIndex],
      sprintActive: true,
    });
    expect(h.cues.some((c) => c.type === "countdown" && c.secondsLeft === 3)).toBe(true);

    h.setPower(900);
    h.advanceSec(2.1); // inside sprint
    expect(h.engine.getSnapshot().currentBlockIndex).toBe(1);
    expect(h.slopeCalls).toHaveLength(1);
    expect(h.cues.some((c) => c.type === "go")).toBe(true);

    h.advanceSec(6.2); // inside rest block
    expect(h.engine.getSnapshot().currentBlockIndex).toBe(2);
    expect(h.ergCalls[h.ergCalls.length - 1]).toBe(125);

    h.advanceSec(5.2);
    const completed = h.getCompleted();
    expect(completed).not.toBeNull();
    expect(completed!.maxPower1s).toBe(900);
    expect(completed!.summary?.sprints).toHaveLength(1);
    expect(h.batches.flat().length).toBeGreaterThanOrEqual(20);
  });

  it("handles pause/resume without clock drift", () => {
    const def: WorkoutDefinition = {
      blocks: [
        { id: "b1", label: "Block 1", durationSec: 20, mode: "erg", targetFtpPct: 60 },
      ],
    };
    const h = createTestHarness(def);
    h.engine.start();
    h.advanceSec(5);
    expect(h.engine.getSnapshot().totalElapsedSec).toBe(5);

    h.engine.pause();
    h.addRawMs(30_000); // paused for 30s
    h.engine.tick();
    expect(h.engine.getSnapshot().totalElapsedSec).toBe(5);

    h.engine.resume();
    h.advanceSec(3);
    expect(h.engine.getSnapshot().totalElapsedSec).toBe(8);
  });

  it("triggers reactive commands and restores ERG afterwards", () => {
    const def: WorkoutDefinition = {
      reactive: {
        enabled: true,
        minIntervalSec: 10,
        maxIntervalSec: 10,
        commands: [
          {
            id: "konter",
            label: "Konter!",
            durationSec: 6,
            useSprintGear: true,
            cueText: "6 s All-Out!",
          },
        ],
      },
      blocks: [
        {
          id: "h1",
          label: "1. HZ",
          durationSec: 40,
          mode: "erg",
          targetFtpPct: 65,
          reactiveAllowed: true,
        },
      ],
    };

    const h = createTestHarness(def, { random: () => 0 });
    h.engine.start();
    expect(h.ergCalls[0]).toBe(163);

    h.advanceSec(10.2);
    expect(h.engine.getSnapshot().activeReactive?.label).toBe("Konter!");
    expect(h.cues.some((c) => c.type === "reactive" && c.label === "Konter!")).toBe(
      true,
    );
    expect(h.slopeCalls).toHaveLength(1);

    h.setPower(750);
    h.advanceSec(6.5);
    expect(h.engine.getSnapshot().activeReactive).toBeNull();
    expect(h.ergCalls[h.ergCalls.length - 1]).toBe(163);
  });

  it("records only completed ramp steps when aborted to cooldown", () => {
    const def: WorkoutDefinition = {
      ftpTestType: "ramp",
      blocks: [
        { id: "r1", label: "S1", durationSec: 60, mode: "erg", targetWatts: 200, rampStepWatts: 200, isFtpTestBlock: true },
        { id: "r2", label: "S2", durationSec: 60, mode: "erg", targetWatts: 220, rampStepWatts: 220, isFtpTestBlock: true },
        { id: "r3", label: "S3", durationSec: 60, mode: "erg", targetWatts: 240, rampStepWatts: 240, isFtpTestBlock: true },
        { id: "cd", label: "CD", durationSec: 10, mode: "erg", targetFtpPct: 45 },
      ],
    };

    const h = createTestHarness(def);
    h.engine.start();
    h.advanceSec(60.5); // completes 200 W
    h.advanceSec(60.5); // completes 220 W
    h.advanceSec(20); // midway through 240 W
    h.engine.abortRampToCooldown();
    expect(h.engine.getSnapshot().currentBlock?.id).toBe("cd");

    h.engine.finish();
    const completed = h.getCompleted();
    expect(completed?.summary?.ftpEstimate?.source).toBe("ramp");
    expect(completed?.summary?.ftpEstimate?.watts).toBe(Math.round(220 * 0.75));
  });

  it("supports ERG offset, skipInterval and prevInterval", () => {
    const def: WorkoutDefinition = {
      blocks: [
        { id: "b1", label: "B1", durationSec: 20, mode: "erg", targetWatts: 200 },
        { id: "b2", label: "B2", durationSec: 20, mode: "erg", targetWatts: 250 },
      ],
    };
    const h = createTestHarness(def);
    h.engine.start();
    expect(h.liveSamples).toHaveLength(1);
    expect(h.liveSamples[0]).toMatchObject({ timelineSec: 0, segmentId: 0 });
    expect(h.engine.getSnapshot().plannedElapsedSec).toBe(0);

    h.advanceSec(2);
    expect(h.liveSamples.length).toBeGreaterThanOrEqual(3);
    expect(h.engine.getSnapshot().plannedElapsedSec).toBeCloseTo(2, 1);

    h.engine.adjustErgOffset(10);
    expect(h.engine.getSnapshot().targetWatts).toBe(210);

    h.engine.skipInterval();
    expect(h.engine.getSnapshot().currentBlockIndex).toBe(1);
    expect(h.engine.getSnapshot().plannedElapsedSec).toBeCloseTo(20, 1);
    expect(h.engine.getSnapshot().timelineSegmentId).toBe(1);
    expect(h.engine.getSnapshot().targetWatts).toBe(260);

    h.advanceSec(1);
    const lastSample = h.liveSamples[h.liveSamples.length - 1];
    expect(lastSample.segmentId).toBe(1);
    expect(lastSample.timelineSec).toBeGreaterThanOrEqual(20);

    h.engine.prevInterval();
    expect(h.engine.getSnapshot().currentBlockIndex).toBe(0);
    expect(h.engine.getSnapshot().timelineSegmentId).toBe(2);
    expect(h.engine.getSnapshot().plannedElapsedSec).toBeCloseTo(0, 1);
  });

  it("attributes block-transition samples to the newly entered sprint block", () => {
    const def: WorkoutDefinition = {
      blocks: [
        { id: "prep", label: "Prep", durationSec: 5, mode: "erg", targetFtpPct: 50 },
        {
          id: "sprint",
          label: "Sprint",
          durationSec: 6,
          mode: "slope",
          isSprint: true,
          useSprintGear: true,
        },
      ],
    };

    const h = createTestHarness(def);
    h.engine.start();
    h.advanceSec(4.9);
    h.setPower(950);
    h.advanceSec(0.2); // crosses t=5.0s into sprint block

    const samples = h.engine.getAllSamples();
    const t5Sample = samples.find((s) => s.elapsedSec === 5);
    expect(t5Sample?.intervalIndex).toBe(1);
    expect(t5Sample?.eventTag).toBe("sprint");
    expect(t5Sample?.powerW).toBe(950);
  });

  it("resets ERG offset, syncs slope grade only in slope mode, and locks ramp steps", () => {
    const ergDef: WorkoutDefinition = {
      blocks: [
        { id: "b1", label: "ERG", durationSec: 20, mode: "erg", targetWatts: 200 },
        { id: "b2", label: "Slope", durationSec: 20, mode: "slope", targetGradePct: 8 },
      ],
    };
    const h = createTestHarness(ergDef);
    h.engine.start();
    h.engine.adjustErgOffset(15);
    expect(h.engine.getSnapshot().targetWatts).toBe(215);

    // Must ignore shifter grade sync while in ERG mode
    h.engine.syncSlopeGradeFromShifter(12);
    expect(h.engine.getSnapshot().activeMode).toBe("erg");
    expect(h.engine.getSnapshot().targetGradePct).toBeNull();

    h.engine.resetErgOffset();
    expect(h.engine.getSnapshot().ergOffsetWatts).toBe(0);
    expect(h.engine.getSnapshot().targetWatts).toBe(200);

    // In Slope mode, shifter sync updates targetGradePct
    h.engine.skipInterval();
    h.engine.syncSlopeGradeFromShifter(10.5);
    expect(h.engine.getSnapshot().activeMode).toBe("slope");
    expect(h.engine.getSnapshot().targetGradePct).toBe(10.5);

    // Ramp steps lock ERG offset
    const rampDef: WorkoutDefinition = {
      ftpTestType: "ramp",
      blocks: [
        {
          id: "r1",
          label: "Step 1",
          durationSec: 60,
          mode: "erg",
          targetWatts: 180,
          rampStepWatts: 180,
          isFtpTestBlock: true,
        },
      ],
    };
    const rh = createTestHarness(rampDef);
    rh.engine.start();
    rh.engine.adjustErgOffset(20);
    expect(rh.engine.getSnapshot().ergOffsetWatts).toBe(0);
    expect(rh.engine.getSnapshot().targetWatts).toBe(180);
  });

  it("emits effort-end after sprint and natural reactive expiry, not on skip", () => {
    const sprintDef: WorkoutDefinition = {
      blocks: [
        { id: "s1", label: "Sprint", durationSec: 6, mode: "slope", isSprint: true, useSprintGear: true },
        { id: "r1", label: "Rest", durationSec: 10, mode: "erg", targetWatts: 120 },
      ],
    };
    const sh = createTestHarness(sprintDef);
    sh.engine.start();
    sh.advanceSec(6.2);
    expect(sh.cues.some((c) => c.type === "effort-end")).toBe(true);
    expect(sh.cues.some((c) => c.type === "end-countdown")).toBe(false);

    const reactiveDef: WorkoutDefinition = {
      reactive: {
        enabled: true,
        minIntervalSec: 10,
        maxIntervalSec: 10,
        commands: [{ id: "konter", label: "Konter", durationSec: 6, useSprintGear: true }],
      },
      blocks: [
        { id: "h1", label: "1. HZ", durationSec: 40, mode: "erg", targetWatts: 150, reactiveAllowed: true },
      ],
    };
    const rh = createTestHarness(reactiveDef, { random: () => 0 });
    rh.engine.start();
    rh.advanceSec(10.2);
    expect(rh.cues.some((c) => c.type === "reactive" && c.commandId === "konter")).toBe(true);
    rh.advanceSec(6.2);
    expect(rh.cues.some((c) => c.type === "effort-end")).toBe(true);
    expect(rh.cues.some((c) => c.type === "end-countdown")).toBe(false);

    const skipH = createTestHarness(reactiveDef, { random: () => 0 });
    skipH.engine.start();
    skipH.advanceSec(10.2);
    skipH.engine.skipInterval();
    expect(skipH.cues.some((c) => c.type === "effort-end")).toBe(false);
  });

  it("emits go on non-sprint slope blocks and end-countdown on efforts >= 10s", () => {
    const slopeDef: WorkoutDefinition = {
      blocks: [
        { id: "wu", label: "WU", durationSec: 5, mode: "erg", targetWatts: 120 },
        { id: "tt", label: "20m TT", durationSec: 20, mode: "slope", targetGradePct: 2 },
      ],
    };
    const sh = createTestHarness(slopeDef);
    sh.engine.start();
    sh.advanceSec(5.2);
    expect(sh.cues.some((c) => c.type === "go")).toBe(true);

    const longSprintDef: WorkoutDefinition = {
      blocks: [
        { id: "s1", label: "Sprint 15s", durationSec: 15, mode: "slope", isSprint: true, useSprintGear: true },
        { id: "r1", label: "Rest", durationSec: 15, mode: "erg", targetWatts: 120 },
      ],
    };
    const lh = createTestHarness(longSprintDef);
    lh.engine.start();
    lh.advanceSec(15.2);
    const endTicks = lh.cues
      .filter((c): c is { type: "end-countdown"; secondsLeft: 3 | 2 | 1 } => c.type === "end-countdown")
      .map((c) => c.secondsLeft);
    expect(endTicks).toEqual([3, 2, 1]);
    expect(lh.cues.some((c) => c.type === "effort-end")).toBe(true);

    const longReactiveDef: WorkoutDefinition = {
      reactive: {
        enabled: true,
        minIntervalSec: 10,
        maxIntervalSec: 10,
        commands: [{ id: "zweikampf", label: "Zweikampf", durationSec: 15, useSprintGear: true }],
      },
      blocks: [
        { id: "h1", label: "1. HZ", durationSec: 40, mode: "erg", targetWatts: 150, reactiveAllowed: true },
      ],
    };
    const rlh = createTestHarness(longReactiveDef, { random: () => 0 });
    rlh.engine.start();
    rlh.advanceSec(10.2);
    rlh.advanceSec(15.2);
    const rEndTicks = rlh.cues
      .filter((c): c is { type: "end-countdown"; secondsLeft: 3 | 2 | 1 } => c.type === "end-countdown")
      .map((c) => c.secondsLeft);
    expect(rEndTicks).toEqual([3, 2, 1]);
    expect(rlh.cues.some((c) => c.type === "effort-end")).toBe(true);
  });

  it("emits erg-step only for >= 15 W changes and whistles for match blocks", () => {
    const ergDef: WorkoutDefinition = {
      blocks: [
        { id: "b1", label: "B1", durationSec: 5, mode: "erg", targetWatts: 150 },
        { id: "b2", label: "B2", durationSec: 5, mode: "erg", targetWatts: 160 }, // +10 W -> silent
        { id: "b3", label: "B3", durationSec: 5, mode: "erg", targetWatts: 200 }, // +40 W -> up
        { id: "b4", label: "B4", durationSec: 5, mode: "erg", targetWatts: 140 }, // -60 W -> down
      ],
    };
    const eh = createTestHarness(ergDef);
    eh.engine.start();
    eh.advanceSec(15.2);
    const steps = eh.cues
      .filter((c): c is { type: "erg-step"; direction: "up" | "down" } => c.type === "erg-step")
      .map((c) => c.direction);
    expect(steps).toEqual(["up", "down"]);

    const matchDef: WorkoutDefinition = {
      blocks: [
        { id: "wu", label: "WU", durationSec: 5, mode: "erg", targetWatts: 120 },
        { id: "h1", label: "1. HZ", durationSec: 5, mode: "erg", targetWatts: 160, whistle: "kickoff" },
        { id: "ht", label: "HT", durationSec: 5, mode: "erg", targetWatts: 110, whistle: "halftime" },
        { id: "cd", label: "CD", durationSec: 5, mode: "erg", targetWatts: 110, whistle: "fulltime" },
      ],
    };
    const mh = createTestHarness(matchDef);
    mh.engine.start();
    mh.advanceSec(15.2);
    const whistles = mh.cues
      .filter((c): c is { type: "whistle"; kind: "kickoff" | "halftime" | "fulltime" } => c.type === "whistle")
      .map((c) => c.kind);
    expect(whistles).toEqual(["kickoff", "halftime", "fulltime"]);
    const kickoffCountdown = mh.cues
      .filter((c): c is { type: "countdown"; secondsLeft: 3 | 2 | 1 } => c.type === "countdown")
      .map((c) => c.secondsLeft);
    expect(kickoffCountdown).toEqual([3, 2, 1]);
    // Whistle supersedes erg-step on those transitions
    expect(mh.cues.some((c) => c.type === "erg-step")).toBe(false);
  });
});
