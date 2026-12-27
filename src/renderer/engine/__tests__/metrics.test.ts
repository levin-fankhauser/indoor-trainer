import { describe, expect, it } from "vitest";
import type {
  SessionRecord,
  SessionSampleInput,
  SessionSampleRecord,
  WorkoutDefinition,
} from "@shared/types";
import {
  computeBestPdcAcrossSessions,
  computeBestWindowAverage,
  computeFatigueIndex,
  computeFtpEstimate,
  computeNormalizedPower,
  computePowerDurationCurve,
  computeTimeToPeakSec,
  computeZoneDistribution,
} from "../metrics";

function sample(
  elapsedSec: number,
  powerW: number,
  intervalIndex: number,
): SessionSampleInput {
  return {
    elapsedSec,
    powerW,
    cadenceRpm: 85,
    torqueNm: 25,
    speedKmh: 30,
    hrBpm: 150,
    mode: "erg",
    targetValue: 250,
    intervalIndex,
    eventTag: null,
  };
}

describe("metrics", () => {
  it("computes sliding window peak averages and PDC", () => {
    const powers = [100, 100, 500, 600, 700, 600, 500, 100, 100, 100];
    expect(computeBestWindowAverage(powers, 1)).toBe(700);
    expect(computeBestWindowAverage(powers, 5)).toBe(580);
    expect(computeBestWindowAverage(powers, 10)).toBe(340);
    expect(computeBestWindowAverage(powers, 15)).toBeNull();

    const pdc = computePowerDurationCurve(powers);
    expect(pdc["1"]).toBe(700);
    expect(pdc["5"]).toBe(580);
    expect(pdc["10"]).toBe(340);
    expect(pdc["15"]).toBeUndefined();
  });

  it("computes Time-to-Peak (>=95% peak) and Fatigue Index", () => {
    expect(computeTimeToPeakSec([200, 600, 960, 1000, 920])).toBe(2);
    expect(computeTimeToPeakSec([])).toBeNull();
    expect(computeFatigueIndex([{ peakWatts: 1000 }])).toBeNull();
    expect(
      computeFatigueIndex([
        { peakWatts: 1000 },
        { peakWatts: 950 },
        { peakWatts: 880 },
      ]),
    ).toBe(12);
  });

  it("computes 20-min FTP test estimate (avg * 0.95)", () => {
    const def: WorkoutDefinition = {
      ftpTestType: "20min",
      blocks: [
        { id: "wu", label: "WU", durationSec: 60, mode: "erg", targetFtpPct: 55 },
        {
          id: "test",
          label: "20m Test",
          durationSec: 1200,
          mode: "slope",
          isFtpTestBlock: true,
        },
      ],
    };
    const samples = Array.from({ length: 1200 }, (_, i) => sample(i, 300, 1));
    const estimate = computeFtpEstimate(def, samples, []);
    expect(estimate?.source).toBe("20min");
    expect(estimate?.watts).toBe(285);
  });

  it("computes Ramp FTP estimate (75% of last completed 60-s step)", () => {
    const def: WorkoutDefinition = {
      ftpTestType: "ramp",
      blocks: [
        {
          id: "r1",
          label: "Step 1",
          durationSec: 60,
          mode: "erg",
          rampStepWatts: 200,
        },
        {
          id: "r2",
          label: "Step 2",
          durationSec: 60,
          mode: "erg",
          rampStepWatts: 320,
        },
      ],
    };
    const estimate = computeFtpEstimate(def, [], [200, 240, 280, 320]);
    expect(estimate?.source).toBe("ramp");
    expect(estimate?.watts).toBe(240);
  });

  it("aggregates best PDC across sessions with optional timeframe filter and fallbacks", () => {
    const now = Date.UTC(2026, 11, 27, 12, 0, 0);
    const oldSession: SessionRecord = {
      id: "old",
      workoutId: null,
      title: "Alt",
      startedAt: now - 100 * 86_400_000,
      endedAt: now - 100 * 86_400_000 + 600_000,
      durationSec: 600,
      ftpAtTime: 250,
      avgPower: 220,
      maxPower1s: 1100,
      maxPower5s: 900,
      maxPower10s: 700,
      avgHr: 150,
      avgCadence: 85,
      fatigueIndexPct: null,
      summary: { pdcWatts: { "1": 1100, "5": 900, "60": 420 } },
    };
    const recentSession: SessionRecord = {
      id: "recent",
      workoutId: null,
      title: "Neu",
      startedAt: now - 10 * 86_400_000,
      endedAt: now - 10 * 86_400_000 + 600_000,
      durationSec: 600,
      ftpAtTime: 260,
      avgPower: 240,
      maxPower1s: 980,
      maxPower5s: 940,
      maxPower10s: 760,
      avgHr: 155,
      avgCadence: 90,
      fatigueIndexPct: null,
      summary: null, // tests maxPower* fallback
    };

    const allBest = computeBestPdcAcrossSessions([oldSession, recentSession]);
    expect(allBest["1"].watts).toBe(1100);
    expect(allBest["1"].sessionId).toBe("old");
    expect(allBest["5"].watts).toBe(940);
    expect(allBest["5"].sessionId).toBe("recent");
    expect(allBest["10"].watts).toBe(760);
    expect(allBest["60"].watts).toBe(420);

    const last30 = computeBestPdcAcrossSessions(
      [oldSession, recentSession],
      now - 30 * 86_400_000,
    );
    expect(last30["1"].watts).toBe(980);
    expect(last30["60"]).toBeUndefined();
  });

  it("computes Normalized Power and zone distribution", () => {
    expect(computeNormalizedPower([200, 200, 200])).toBeNull();
    const steady = Array.from({ length: 60 }, () => 250);
    expect(computeNormalizedPower(steady)).toBe(250);

    const spiky = Array.from({ length: 60 }, (_, i) => (i < 30 ? 400 : 100));
    expect(computeNormalizedPower(spiky)).toBeGreaterThan(250);

    const samples: SessionSampleRecord[] = [
      { ...sample(0, 100, 0), id: 1, sessionId: "s" }, // 40% -> Z1
      { ...sample(1, 175, 0), id: 2, sessionId: "s" }, // 70% -> Z2
      { ...sample(2, 250, 0), id: 3, sessionId: "s" }, // 100% -> Z4
      { ...sample(3, 450, 0), id: 4, sessionId: "s" }, // 180% -> Z7
    ];
    const dist = computeZoneDistribution(samples, 250);
    expect(dist).toHaveLength(7);
    expect(dist[0].seconds).toBe(1);
    expect(dist[0].pct).toBe(25);
    expect(dist[1].seconds).toBe(1);
    expect(dist[3].seconds).toBe(1);
    expect(dist[6].seconds).toBe(1);
  });
});
