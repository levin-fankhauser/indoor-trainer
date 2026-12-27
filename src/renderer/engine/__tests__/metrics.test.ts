import { describe, expect, it } from "vitest";
import type { SessionSampleInput, WorkoutDefinition } from "@shared/types";
import {
  computeBestWindowAverage,
  computeFatigueIndex,
  computeFtpEstimate,
  computePowerDurationCurve,
  computeTimeToPeakSec,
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
});
