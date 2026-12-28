import type {
  FinishSessionInput,
  GearProfile,
  MatchWhistleKind,
  ReactiveCommandDef,
  SessionSampleInput,
  SessionSprintMetric,
  WorkoutBlock,
  WorkoutDefinition,
  WorkoutMode,
} from "@shared/types";
import {
  getTotalDurationSec,
  resolveBlockSlopeGrade,
  resolveBlockTargetWatts,
} from "@shared/workout-presets";
import {
  computeFatigueIndex,
  computeRollingPeak,
  computeSessionMetrics,
  computeTimeToPeakSec,
} from "./metrics";

export type WorkoutEngineStatus = "idle" | "running" | "paused" | "completed";

export interface LiveTelemetrySample {
  powerWatts: number | null;
  cadenceRpm: number | null;
  torqueNm: number | null;
  speedKmh: number | null;
  hrBpm: number | null;
}

export type WorkoutCueEvent =
  | { type: "countdown"; secondsLeft: 3 | 2 | 1 }
  | { type: "end-countdown"; secondsLeft: 3 | 2 | 1 }
  | { type: "go" }
  | { type: "effort-end" }
  | { type: "erg-step"; direction: "up" | "down" }
  | { type: "whistle"; kind: MatchWhistleKind }
  | { type: "reactive"; commandId: string; label: string }
  | { type: "lap" }
  | { type: "complete" };

export interface ActiveReactiveState {
  commandId: string;
  label: string;
  cueText?: string;
  cadenceTargetRpm?: number;
  gradePercent: number;
  durationSec: number;
  remainingSec: number;
}

export interface LiveSamplePoint {
  timelineSec: number;
  powerW: number;
  segmentId: number;
}

export interface WorkoutEngineSnapshot {
  status: WorkoutEngineStatus;
  totalDurationSec: number;
  totalElapsedSec: number;
  plannedElapsedSec: number;
  timelineSegmentId: number;
  totalRemainingSec: number;
  currentBlockIndex: number;
  blockCount: number;
  currentBlock: WorkoutBlock | null;
  nextBlock: WorkoutBlock | null;
  blockElapsedSec: number;
  blockRemainingSec: number;
  activeMode: WorkoutMode;
  targetWatts: number | null;
  targetGradePct: number | null;
  ergOffsetWatts: number;
  preSwitchActive: boolean;
  preSwitchGradePct: number | null;
  preSwitchRemainingSec: number;
  activeReactive: ActiveReactiveState | null;
  nextReactiveInSec: number | null;
  peak1s: number | null;
  peak5s: number | null;
  peak10s: number | null;
  lastSprint: SessionSprintMetric | null;
  completedSprints: SessionSprintMetric[];
  fatigueIndexPct: number | null;
  lapCount: number;
  completedRampStepWatts: number[];
  isRampStepActive: boolean;
}

export interface WorkoutEngineOptions {
  definition: WorkoutDefinition;
  ftpWatts: number;
  gearProfile: GearProfile;
  preSwitchSec: number;
  now?: () => number;
  random?: () => number;
  getTelemetry: () => LiveTelemetrySample;
  onApplyErg: (watts: number) => void;
  onApplySlope: (gradePercent: number, sprintActive?: boolean) => void;
  onCue: (event: WorkoutCueEvent) => void;
  onLiveSample?: (point: LiveSamplePoint) => void;
  onSampleBatch: (samples: SessionSampleInput[]) => void;
  onStateChange: (snapshot: WorkoutEngineSnapshot) => void;
  onComplete: (result: FinishSessionInput) => void;
}

interface ActiveSprintTracker {
  label: string;
  startElapsedSec: number;
  powers: number[];
}

const SAMPLE_BATCH_SIZE = 10;

export class WorkoutEngine {
  private readonly definition: WorkoutDefinition;
  private readonly blockStartSecs: number[] = [];
  private readonly totalDurationSec: number;
  private readonly ftpWatts: number;
  private gearProfile: GearProfile;
  private preSwitchSec: number;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly getTelemetry: () => LiveTelemetrySample;
  private readonly onApplyErg: (watts: number) => void;
  private readonly onApplySlope: (gradePercent: number, sprintActive?: boolean) => void;
  private readonly onCue: (event: WorkoutCueEvent) => void;
  private readonly onLiveSample?: (point: LiveSamplePoint) => void;
  private readonly onSampleBatch: (samples: SessionSampleInput[]) => void;
  private readonly onStateChange: (snapshot: WorkoutEngineSnapshot) => void;
  private readonly onComplete: (result: FinishSessionInput) => void;

  private status: WorkoutEngineStatus = "idle";
  private segmentStartMs = 0;
  private accumulatedRunMs = 0;
  private blockIndex = 0;
  private blockStartElapsedMs = 0;
  private blockElapsedOffsetMs = 0;

  private lastEmittedSampleSec = -1;
  private timelineSegmentId = 0;
  private pendingBatch: SessionSampleInput[] = [];
  private allSamples: SessionSampleInput[] = [];
  private powerSeries: number[] = [];

  private ergOffsetWatts = 0;
  private activeMode: WorkoutMode = "erg";
  private targetWatts: number | null = null;
  private targetGradePct: number | null = null;

  private preSwitchActive = false;
  private preSwitchGradePct: number | null = null;
  private preSwitchTriggeredForBlock = -1;
  private countdownFiredKeys = new Set<string>();
  private endCountdownFiredKeys = new Set<string>();

  private activeReactive: {
    cmd: ReactiveCommandDef;
    gradePercent: number;
    endBlockElapsedSec: number;
  } | null = null;
  private nextReactiveAtBlockSec: number | null = null;
  private reactiveBlockIndex = -1;

  private activeSprint: ActiveSprintTracker | null = null;
  private completedSprints: SessionSprintMetric[] = [];
  private laps: Array<{ index: number; elapsedSec: number }> = [];
  private completedRampStepWatts: number[] = [];
  private recordedRampBlockIndices = new Set<number>();
  private pendingEventTag: string | null = null;

  private lastSnapshotEmitMs = 0;

  constructor(options: WorkoutEngineOptions) {
    this.definition = options.definition;
    this.ftpWatts = Math.max(50, Math.round(options.ftpWatts));
    this.gearProfile = options.gearProfile;
    this.preSwitchSec = Math.max(0.5, Math.min(10, options.preSwitchSec));
    this.now = options.now ?? (() => performance.now());
    this.random = options.random ?? (() => Math.random());
    this.getTelemetry = options.getTelemetry;
    this.onApplyErg = options.onApplyErg;
    this.onApplySlope = options.onApplySlope;
    this.onCue = options.onCue;
    this.onLiveSample = options.onLiveSample;
    this.onSampleBatch = options.onSampleBatch;
    this.onStateChange = options.onStateChange;
    this.onComplete = options.onComplete;

    let acc = 0;
    for (const block of this.definition.blocks) {
      this.blockStartSecs.push(acc);
      acc += Math.max(0, block.durationSec);
    }
    this.totalDurationSec = getTotalDurationSec(this.definition);
  }

  updateConfig(gearProfile: GearProfile, preSwitchSec: number): void {
    this.gearProfile = gearProfile;
    this.preSwitchSec = Math.max(0.5, Math.min(10, preSwitchSec));
  }

  start(): void {
    if (this.definition.blocks.length === 0) {
      this.finish();
      return;
    }

    const t = this.now();
    this.status = "running";
    this.segmentStartMs = t;
    this.accumulatedRunMs = 0;
    this.blockIndex = 0;
    this.blockStartElapsedMs = 0;
    this.blockElapsedOffsetMs = 0;
    this.countdownFiredKeys.clear();
    this.endCountdownFiredKeys.clear();
    this.enterBlock(0, false);
    this.sampleIfDue(0);
    this.emitSnapshot(true);
  }

  pause(): void {
    if (this.status !== "running") return;
    this.accumulatedRunMs += Math.max(0, this.now() - this.segmentStartMs);
    this.status = "paused";
    this.emitSnapshot(true);
  }

  resume(): void {
    if (this.status !== "paused") return;
    this.segmentStartMs = this.now();
    this.status = "running";
    this.reapplyCurrentTarget();
    this.emitSnapshot(true);
  }

  tick(): void {
    if (this.status !== "running") return;

    const totalRunMs = this.getTotalRunMs();
    const totalRunSec = totalRunMs / 1000;

    const block = this.definition.blocks[this.blockIndex];
    if (!block) {
      this.finish();
      return;
    }

    let blockElapsedSec = this.getBlockElapsedSec(totalRunMs);

    // Handle block transitions first so 1-Hz samples are attributed to the active block
    while (blockElapsedSec >= this.definition.blocks[this.blockIndex].durationSec) {
      const finishedBlock = this.definition.blocks[this.blockIndex];
      this.onBlockCompleted(finishedBlock, this.blockIndex);

      const nextIdx = this.blockIndex + 1;
      if (nextIdx >= this.definition.blocks.length) {
        const targetSec = Math.floor(totalRunSec);
        while (this.lastEmittedSampleSec < targetSec) {
          this.sampleIfDue(this.lastEmittedSampleSec + 1);
        }
        this.finish();
        return;
      }

      const overflowMs =
        (blockElapsedSec - finishedBlock.durationSec) * 1000;
      this.blockStartElapsedMs = totalRunMs - overflowMs;
      this.blockElapsedOffsetMs = 0;
      this.blockIndex = nextIdx;
      this.enterBlock(nextIdx, true, finishedBlock);
      blockElapsedSec = this.getBlockElapsedSec(totalRunMs);
    }

    const activeBlock = this.definition.blocks[this.blockIndex];
    const blockRemainingSec = Math.max(0, activeBlock.durationSec - blockElapsedSec);

    // Active reactive command expiration
    if (this.activeReactive && blockElapsedSec >= this.activeReactive.endBlockElapsedSec) {
      this.endActiveReactive(activeBlock, true);
    }

    // Reactive command scheduling inside reactiveAllowed blocks
    this.updateReactiveScheduling(activeBlock, blockElapsedSec, blockRemainingSec);

    // Endspurt 3-2-1 countdown for longer hard efforts (>= 10 s)
    this.updateEndspurtCountdowns(activeBlock, blockElapsedSec, blockRemainingSec);

    // Pre-Switch ERG -> Slope before next slope/sprint block
    this.updatePreSwitchAndCountdowns(activeBlock, blockRemainingSec);

    // Sample once per integer second up to current elapsed second
    const targetSec = Math.floor(totalRunSec);
    while (this.lastEmittedSampleSec < targetSec) {
      this.sampleIfDue(this.lastEmittedSampleSec + 1);
    }

    this.emitSnapshot(false);
  }

  skipInterval(): void {
    if (this.status !== "running" && this.status !== "paused") return;
    if (this.activeReactive) {
      const block = this.definition.blocks[this.blockIndex];
      if (block) this.endActiveReactive(block, false);
    } else if (this.activeSprint) {
      this.closeActiveSprint();
    }

    const nextIdx = this.blockIndex + 1;
    if (nextIdx >= this.definition.blocks.length) {
      this.finish();
      return;
    }

    this.jumpToBlock(nextIdx);
  }

  prevInterval(): void {
    if (this.status !== "running" && this.status !== "paused") return;
    const totalRunMs = this.getTotalRunMs();
    const blockElapsedSec = this.getBlockElapsedSec(totalRunMs);

    if (this.activeReactive) {
      const block = this.definition.blocks[this.blockIndex];
      if (block) this.endActiveReactive(block, false);
    } else if (this.activeSprint) {
      this.closeActiveSprint();
    }

    if (blockElapsedSec > 3 || this.blockIndex === 0) {
      this.jumpToBlock(this.blockIndex);
    } else {
      this.jumpToBlock(this.blockIndex - 1);
    }
  }

  /**
   * Used during Ramp Tests when the rider reaches exhaustion and moves to Cool-down.
   * Only records fully completed 60-s steps (not the aborted current step).
   */
  abortRampToCooldown(): void {
    if (this.status !== "running" && this.status !== "paused") return;
    const cooldownIdx = this.definition.blocks.findIndex(
      (b, idx) => idx > this.blockIndex && !b.rampStepWatts && !b.isFtpTestBlock,
    );
    if (cooldownIdx < 0) {
      this.finish();
      return;
    }
    this.jumpToBlock(cooldownIdx);
  }

  adjustErgOffset(deltaWatts: number): void {
    const block = this.definition.blocks[this.blockIndex];
    if (!block || block.rampStepWatts !== undefined) return;
    if (this.activeMode !== "erg") return;

    this.ergOffsetWatts = Math.max(
      -150,
      Math.min(150, Math.round(this.ergOffsetWatts + deltaWatts)),
    );
    if (!this.activeReactive && !this.preSwitchActive) {
      this.targetWatts = Math.max(
        50,
        resolveBlockTargetWatts(block, this.ftpWatts) + this.ergOffsetWatts,
      );
      if (this.status === "running") {
        this.onApplyErg(this.targetWatts);
      }
    }
    this.emitSnapshot(true);
  }

  resetErgOffset(): void {
    if (this.ergOffsetWatts === 0) return;
    const block = this.definition.blocks[this.blockIndex];
    this.ergOffsetWatts = 0;
    if (
      block &&
      this.activeMode === "erg" &&
      !this.activeReactive &&
      !this.preSwitchActive
    ) {
      this.targetWatts = Math.max(50, resolveBlockTargetWatts(block, this.ftpWatts));
      if (this.status === "running") {
        this.onApplyErg(this.targetWatts);
      }
    }
    this.emitSnapshot(true);
  }

  syncSlopeGradeFromShifter(gradePercent: number): void {
    if (this.activeMode !== "slope") return;
    this.targetGradePct = Math.round(gradePercent * 10) / 10;
    this.emitSnapshot(true);
  }

  markLap(): void {
    if (this.status !== "running" && this.status !== "paused") return;
    const elapsedSec = Math.floor(this.getTotalRunMs() / 1000);
    this.laps.push({ index: this.laps.length + 1, elapsedSec });
    this.pendingEventTag = `lap:${this.laps.length}`;
    this.onCue({ type: "lap" });
    this.emitSnapshot(true);
  }

  finish(): void {
    if (this.status === "completed") return;
    if (this.status === "running") {
      this.accumulatedRunMs += Math.max(0, this.now() - this.segmentStartMs);
    }
    this.status = "completed";

    if (this.activeSprint) {
      this.closeActiveSprint();
    }
    this.activeReactive = null;
    this.preSwitchActive = false;

    this.flushSampleBatch();

    const durationSec = Math.max(
      this.allSamples.length,
      Math.round(this.accumulatedRunMs / 1000),
    );
    const result = computeSessionMetrics({
      endedAt: Date.now(),
      durationSec,
      workoutDef: this.definition,
      samples: this.allSamples,
      sprints: this.completedSprints,
      laps: this.laps,
      completedRampStepWatts: this.completedRampStepWatts,
    });

    this.onCue({ type: "complete" });
    this.emitSnapshot(true);
    this.onComplete(result);
  }

  discard(): void {
    this.status = "idle";
    this.pendingBatch = [];
    this.allSamples = [];
    this.powerSeries = [];
    this.activeSprint = null;
    this.activeReactive = null;
    this.emitSnapshot(true);
  }

  getSnapshot(): WorkoutEngineSnapshot {
    const totalRunMs = this.getTotalRunMs();
    const totalRunSec = Math.floor(totalRunMs / 1000);
    const block = this.definition.blocks[this.blockIndex] ?? null;
    const nextBlock = this.definition.blocks[this.blockIndex + 1] ?? null;
    const blockElapsedSec = block
      ? Math.min(block.durationSec, this.getBlockElapsedSec(totalRunMs))
      : 0;
    const blockRemainingSec = block
      ? Math.max(0, block.durationSec - blockElapsedSec)
      : 0;

    const plannedStart = this.blockStartSecs[this.blockIndex] ?? 0;
    const plannedTotalElapsed = Math.min(
      this.totalDurationSec,
      plannedStart + blockElapsedSec,
    );

    const activeReactiveState: ActiveReactiveState | null = this.activeReactive
      ? {
          commandId: this.activeReactive.cmd.id,
          label: this.activeReactive.cmd.label,
          cueText: this.activeReactive.cmd.cueText,
          cadenceTargetRpm: this.activeReactive.cmd.cadenceTargetRpm,
          gradePercent: this.activeReactive.gradePercent,
          durationSec: this.activeReactive.cmd.durationSec,
          remainingSec: Math.max(
            0,
            this.activeReactive.endBlockElapsedSec - blockElapsedSec,
          ),
        }
      : null;

    const nextReactiveInSec =
      !this.activeReactive &&
      block?.reactiveAllowed &&
      this.nextReactiveAtBlockSec !== null
        ? Math.max(0, Math.ceil(this.nextReactiveAtBlockSec - blockElapsedSec))
        : null;

    return {
      status: this.status,
      totalDurationSec: this.totalDurationSec,
      totalElapsedSec: totalRunSec,
      plannedElapsedSec: plannedTotalElapsed,
      timelineSegmentId: this.timelineSegmentId,
      totalRemainingSec: Math.max(0, Math.ceil(this.totalDurationSec - plannedTotalElapsed)),
      currentBlockIndex: this.blockIndex,
      blockCount: this.definition.blocks.length,
      currentBlock: block,
      nextBlock,
      blockElapsedSec,
      blockRemainingSec,
      activeMode: this.activeMode,
      targetWatts: this.targetWatts,
      targetGradePct: this.targetGradePct,
      ergOffsetWatts: this.ergOffsetWatts,
      preSwitchActive: this.preSwitchActive,
      preSwitchGradePct: this.preSwitchGradePct,
      preSwitchRemainingSec: this.preSwitchActive ? Math.ceil(blockRemainingSec) : 0,
      activeReactive: activeReactiveState,
      nextReactiveInSec,
      peak1s: computeRollingPeak(this.powerSeries, 1),
      peak5s: computeRollingPeak(this.powerSeries, 5),
      peak10s: computeRollingPeak(this.powerSeries, 10),
      lastSprint:
        this.completedSprints.length > 0
          ? this.completedSprints[this.completedSprints.length - 1]
          : null,
      completedSprints: [...this.completedSprints],
      fatigueIndexPct: computeFatigueIndex(this.completedSprints),
      lapCount: this.laps.length,
      completedRampStepWatts: [...this.completedRampStepWatts],
      isRampStepActive: Boolean(block?.rampStepWatts),
    };
  }

  getAllSamples(): SessionSampleInput[] {
    return this.allSamples;
  }

  private getTotalRunMs(): number {
    if (this.status === "running") {
      return this.accumulatedRunMs + Math.max(0, this.now() - this.segmentStartMs);
    }
    return this.accumulatedRunMs;
  }

  private getBlockElapsedSec(totalRunMs: number): number {
    return Math.max(
      0,
      (totalRunMs - this.blockStartElapsedMs + this.blockElapsedOffsetMs) / 1000,
    );
  }

  private jumpToBlock(targetIndex: number): void {
    const totalRunMs = this.getTotalRunMs();
    this.blockIndex = Math.max(
      0,
      Math.min(this.definition.blocks.length - 1, targetIndex),
    );
    this.timelineSegmentId += 1;
    this.blockStartElapsedMs = totalRunMs;
    this.blockElapsedOffsetMs = 0;
    this.preSwitchActive = false;
    this.preSwitchGradePct = null;
    this.preSwitchTriggeredForBlock = -1;
    this.countdownFiredKeys.clear();
    this.endCountdownFiredKeys.clear();
    this.enterBlock(this.blockIndex, true);
    this.emitSnapshot(true);
  }

  private enterBlock(
    index: number,
    withCue: boolean,
    prevBlock?: WorkoutBlock,
  ): void {
    const block = this.definition.blocks[index];
    if (!block) return;

    const wasPreSwitched = this.preSwitchActive;
    const preSwitchedGrade = this.preSwitchActive ? this.preSwitchGradePct : null;

    this.preSwitchActive = false;
    this.preSwitchGradePct = null;
    this.activeReactive = null;

    if (block.reactiveAllowed && this.definition.reactive?.enabled) {
      this.scheduleNextReactive(index, 0);
    } else {
      this.nextReactiveAtBlockSec = null;
      this.reactiveBlockIndex = -1;
    }

    if (block.mode === "slope") {
      const grade = resolveBlockSlopeGrade(block, this.gearProfile);
      this.activeMode = "slope";
      this.targetGradePct = grade;
      this.targetWatts = null;
      const alreadyApplied =
        wasPreSwitched &&
        preSwitchedGrade !== null &&
        Math.abs(preSwitchedGrade - grade) < 0.05;
      if (!alreadyApplied) {
        this.onApplySlope(grade, Boolean(block.isSprint));
      }
      if (withCue) {
        if (block.whistle) {
          this.onCue({ type: "whistle", kind: block.whistle });
        } else {
          this.onCue({ type: "go" });
        }
      }
    } else {
      const watts = Math.max(
        50,
        resolveBlockTargetWatts(block, this.ftpWatts) + this.ergOffsetWatts,
      );
      this.activeMode = "erg";
      this.targetWatts = watts;
      this.targetGradePct = null;
      this.onApplyErg(watts);
      if (withCue) {
        if (block.whistle) {
          this.onCue({ type: "whistle", kind: block.whistle });
        } else if (prevBlock && (prevBlock.isSprint || prevBlock.mode === "slope")) {
          this.onCue({ type: "effort-end" });
        } else if (prevBlock && prevBlock.mode === "erg") {
          const prevWatts = Math.max(
            50,
            resolveBlockTargetWatts(prevBlock, this.ftpWatts) + this.ergOffsetWatts,
          );
          if (Math.abs(watts - prevWatts) >= 15) {
            this.onCue({
              type: "erg-step",
              direction: watts > prevWatts ? "up" : "down",
            });
          }
        }
      }
    }

    if (block.isSprint) {
      this.activeSprint = {
        label: block.label,
        startElapsedSec: Math.floor(this.getTotalRunMs() / 1000),
        powers: [],
      };
    }
  }

  private reapplyCurrentTarget(): void {
    if (this.activeMode === "slope" && this.targetGradePct !== null) {
      this.onApplySlope(
        this.targetGradePct,
        Boolean(this.activeReactive || this.definition.blocks[this.blockIndex]?.isSprint),
      );
    } else if (this.activeMode === "erg" && this.targetWatts !== null) {
      this.onApplyErg(this.targetWatts);
    }
  }

  private onBlockCompleted(block: WorkoutBlock, index: number): void {
    if (this.activeSprint) {
      this.closeActiveSprint();
    }
    if (
      typeof block.rampStepWatts === "number" &&
      !this.recordedRampBlockIndices.has(index)
    ) {
      this.recordedRampBlockIndices.add(index);
      this.completedRampStepWatts.push(block.rampStepWatts);
    }
  }

  private updatePreSwitchAndCountdowns(
    currentBlock: WorkoutBlock,
    blockRemainingSec: number,
  ): void {
    const nextBlock = this.definition.blocks[this.blockIndex + 1];
    if (!nextBlock) return;

    const needsPreSwitch =
      currentBlock.mode === "erg" &&
      nextBlock.mode === "slope" &&
      !this.activeReactive;

    if (
      needsPreSwitch &&
      blockRemainingSec <= this.preSwitchSec &&
      this.preSwitchTriggeredForBlock !== this.blockIndex
    ) {
      const grade = resolveBlockSlopeGrade(nextBlock, this.gearProfile);
      this.preSwitchTriggeredForBlock = this.blockIndex;
      this.preSwitchActive = true;
      this.preSwitchGradePct = grade;
      this.activeMode = "slope";
      this.targetGradePct = grade;
      this.targetWatts = null;
      this.onApplySlope(grade, Boolean(nextBlock.isSprint));
    }

    // 3-2-1 countdown before sprints, slope blocks, or match kickoffs
    if (
      nextBlock.isSprint ||
      nextBlock.mode === "slope" ||
      nextBlock.whistle === "kickoff"
    ) {
      for (const sec of [3, 2, 1] as const) {
        const key = `${this.blockIndex}:${sec}`;
        if (
          blockRemainingSec <= sec &&
          blockRemainingSec > sec - 0.85 &&
          !this.countdownFiredKeys.has(key)
        ) {
          this.countdownFiredKeys.add(key);
          this.onCue({ type: "countdown", secondsLeft: sec });
        }
      }
    }
  }

  private updateEndspurtCountdowns(
    currentBlock: WorkoutBlock,
    blockElapsedSec: number,
    blockRemainingSec: number,
  ): void {
    if (this.activeReactive && this.activeReactive.cmd.durationSec >= 10) {
      const rem = Math.max(0, this.activeReactive.endBlockElapsedSec - blockElapsedSec);
      const id = Math.round(this.activeReactive.endBlockElapsedSec);
      for (const sec of [3, 2, 1] as const) {
        const key = `reactive:${id}:${sec}`;
        if (
          rem <= sec &&
          rem > sec - 0.85 &&
          !this.endCountdownFiredKeys.has(key)
        ) {
          this.endCountdownFiredKeys.add(key);
          this.onCue({ type: "end-countdown", secondsLeft: sec });
        }
      }
      return;
    }

    const nextBlock = this.definition.blocks[this.blockIndex + 1];
    const nextHasStartCountdown = Boolean(
      nextBlock &&
        (nextBlock.isSprint ||
          nextBlock.mode === "slope" ||
          nextBlock.whistle === "kickoff"),
    );

    if (
      !this.activeReactive &&
      currentBlock.isSprint &&
      currentBlock.durationSec >= 10 &&
      !nextHasStartCountdown
    ) {
      for (const sec of [3, 2, 1] as const) {
        const key = `block:${this.blockIndex}:${sec}`;
        if (
          blockRemainingSec <= sec &&
          blockRemainingSec > sec - 0.85 &&
          !this.endCountdownFiredKeys.has(key)
        ) {
          this.endCountdownFiredKeys.add(key);
          this.onCue({ type: "end-countdown", secondsLeft: sec });
        }
      }
    }
  }

  private updateReactiveScheduling(
    block: WorkoutBlock,
    blockElapsedSec: number,
    blockRemainingSec: number,
  ): void {
    const reactive = this.definition.reactive;
    if (!reactive?.enabled || !block.reactiveAllowed || reactive.commands.length === 0) {
      return;
    }
    if (this.activeReactive) return;

    if (this.reactiveBlockIndex !== this.blockIndex) {
      this.scheduleNextReactive(this.blockIndex, blockElapsedSec);
    }

    if (
      this.nextReactiveAtBlockSec !== null &&
      blockElapsedSec >= this.nextReactiveAtBlockSec
    ) {
      const cmdIdx = Math.min(
        reactive.commands.length - 1,
        Math.floor(this.random() * reactive.commands.length),
      );
      const cmd = reactive.commands[cmdIdx];

      // Don't fire a reactive command that would cut off at the end of the half
      if (blockRemainingSec < cmd.durationSec + 4) {
        this.nextReactiveAtBlockSec = null;
        return;
      }

      const sprintGrade = this.resolveActiveSprintGrade();
      const grade =
        typeof cmd.gradePct === "number"
          ? cmd.gradePct
          : cmd.id === "zweikampf"
            ? sprintGrade + 1.5
            : sprintGrade;

      this.activeReactive = {
        cmd,
        gradePercent: Math.round(grade * 10) / 10,
        endBlockElapsedSec: blockElapsedSec + cmd.durationSec,
      };
      this.activeMode = "slope";
      this.targetGradePct = this.activeReactive.gradePercent;
      this.targetWatts = null;
      this.pendingEventTag = `reactive:${cmd.id}`;

      this.activeSprint = {
        label: cmd.label,
        startElapsedSec: Math.floor(this.getTotalRunMs() / 1000),
        powers: [],
      };

      this.onApplySlope(this.activeReactive.gradePercent, true);
      this.onCue({ type: "reactive", commandId: cmd.id, label: cmd.label });
      this.emitSnapshot(true);
    }
  }

  private endActiveReactive(block: WorkoutBlock, emitEndCue: boolean): void {
    this.activeReactive = null;
    if (this.activeSprint) {
      this.closeActiveSprint();
    }

    const watts = Math.max(
      50,
      resolveBlockTargetWatts(block, this.ftpWatts) + this.ergOffsetWatts,
    );
    this.activeMode = "erg";
    this.targetWatts = watts;
    this.targetGradePct = null;
    this.onApplyErg(watts);
    if (emitEndCue) {
      this.onCue({ type: "effort-end" });
    }

    const blockElapsedSec = this.getBlockElapsedSec(this.getTotalRunMs());
    this.scheduleNextReactive(this.blockIndex, blockElapsedSec);
    this.emitSnapshot(true);
  }

  private scheduleNextReactive(blockIndex: number, fromBlockSec: number): void {
    const reactive = this.definition.reactive;
    if (!reactive?.enabled) return;
    const min = Math.max(5, reactive.minIntervalSec);
    const max = Math.max(min, reactive.maxIntervalSec);
    const waitSec = min + this.random() * (max - min);
    this.reactiveBlockIndex = blockIndex;
    this.nextReactiveAtBlockSec = fromBlockSec + waitSec;
  }

  private resolveActiveSprintGrade(): number {
    const sprintIdx = Math.max(
      0,
      Math.min(this.gearProfile.grades.length - 1, this.gearProfile.sprintGearIndex),
    );
    return this.gearProfile.grades[sprintIdx] ?? 10;
  }

  private closeActiveSprint(): void {
    if (!this.activeSprint) return;
    const tracker = this.activeSprint;
    this.activeSprint = null;

    if (tracker.powers.length === 0) return;
    const peakWatts = Math.round(Math.max(...tracker.powers));
    if (peakWatts <= 0) return;

    this.completedSprints.push({
      index: this.completedSprints.length + 1,
      label: tracker.label,
      startElapsedSec: tracker.startElapsedSec,
      durationSec: tracker.powers.length,
      peakWatts,
      timeToPeakSec: computeTimeToPeakSec(tracker.powers),
    });
  }

  private sampleIfDue(elapsedSec: number): void {
    if (elapsedSec <= this.lastEmittedSampleSec) return;
    this.lastEmittedSampleSec = elapsedSec;

    const telemetry = this.getTelemetry();
    const powerVal =
      telemetry.powerWatts !== null && Number.isFinite(telemetry.powerWatts)
        ? Math.round(telemetry.powerWatts)
        : 0;
    this.powerSeries.push(powerVal);

    if (this.activeSprint) {
      this.activeSprint.powers.push(powerVal);
    }

    const timelineSec = Math.min(
      this.totalDurationSec,
      (this.blockStartSecs[this.blockIndex] ?? 0) +
        this.getBlockElapsedSec(this.getTotalRunMs()),
    );
    this.onLiveSample?.({
      timelineSec,
      powerW: powerVal,
      segmentId: this.timelineSegmentId,
    });

    const eventTag =
      this.pendingEventTag ??
      (this.activeReactive
        ? `reactive:${this.activeReactive.cmd.id}`
        : this.preSwitchActive
          ? "pre-switch"
          : this.definition.blocks[this.blockIndex]?.isSprint
            ? "sprint"
            : null);
    this.pendingEventTag = null;

    const sample: SessionSampleInput = {
      elapsedSec,
      powerW: telemetry.powerWatts,
      cadenceRpm: telemetry.cadenceRpm,
      torqueNm: telemetry.torqueNm,
      speedKmh: telemetry.speedKmh,
      hrBpm: telemetry.hrBpm,
      mode: this.activeMode,
      targetValue:
        this.activeMode === "slope" ? this.targetGradePct : this.targetWatts,
      intervalIndex: this.blockIndex,
      eventTag,
    };

    this.allSamples.push(sample);
    this.pendingBatch.push(sample);

    if (this.pendingBatch.length >= SAMPLE_BATCH_SIZE) {
      this.flushSampleBatch();
    }
  }

  private flushSampleBatch(): void {
    if (this.pendingBatch.length === 0) return;
    const batch = this.pendingBatch;
    this.pendingBatch = [];
    this.onSampleBatch(batch);
  }

  private emitSnapshot(force: boolean): void {
    const t = this.now();
    if (!force && t - this.lastSnapshotEmitMs < 180) return;
    this.lastSnapshotEmitMs = t;
    this.onStateChange(this.getSnapshot());
  }
}
