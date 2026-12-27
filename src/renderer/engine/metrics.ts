import type {
  FinishSessionInput,
  SessionSampleInput,
  SessionSprintMetric,
  SessionSummary,
  WorkoutDefinition,
} from "@shared/types";

export const PDC_WINDOWS_SEC = [
  1, 5, 10, 15, 30, 60, 120, 180, 240, 300, 420, 1200,
] as const;

/**
 * O(N) sliding window maximum average over 1-Hz samples.
 */
export function computeBestWindowAverage(
  values: number[],
  windowSec: number,
): number | null {
  const w = Math.max(1, Math.floor(windowSec));
  if (values.length < w) return null;

  const prefix = new Float64Array(values.length + 1);
  for (let i = 0; i < values.length; i++) {
    prefix[i + 1] = prefix[i] + (Number.isFinite(values[i]) ? values[i] : 0);
  }

  let best = -Infinity;
  for (let i = w; i <= values.length; i++) {
    const avg = (prefix[i] - prefix[i - w]) / w;
    if (avg > best) best = avg;
  }

  return best === -Infinity ? null : Math.round(best);
}

export function computeRollingPeak(
  powerSamples: number[],
  windowSec: number,
): number | null {
  return computeBestWindowAverage(powerSamples, windowSec);
}

export function computePowerDurationCurve(
  powerSamples: number[],
): Record<string, number> {
  const pdc: Record<string, number> = {};
  for (const w of PDC_WINDOWS_SEC) {
    const avg = computeBestWindowAverage(powerSamples, w);
    if (avg !== null) {
      pdc[String(w)] = avg;
    }
  }
  return pdc;
}

/**
 * Percentage drop from first sprint peak to last sprint peak.
 */
export function computeFatigueIndex(
  sprints: Array<{ peakWatts: number }>,
): number | null {
  if (sprints.length < 2) return null;
  const first = sprints[0]?.peakWatts ?? 0;
  const last = sprints[sprints.length - 1]?.peakWatts ?? 0;
  if (first <= 0) return null;
  const pct = ((first - last) / first) * 100;
  return Math.round(pct * 10) / 10;
}

/**
 * Elapsed second inside a sprint at which power first reached >= 95% of peak power.
 */
export function computeTimeToPeakSec(sprintPowers: number[]): number | null {
  if (sprintPowers.length === 0) return null;
  let peak = 0;
  for (const p of sprintPowers) {
    if (Number.isFinite(p) && p > peak) peak = p;
  }
  if (peak <= 0) return null;

  const threshold = peak * 0.95;
  for (let i = 0; i < sprintPowers.length; i++) {
    if (sprintPowers[i] >= threshold) {
      return i;
    }
  }
  return null;
}

export function computeFtpEstimate(
  workoutDef: WorkoutDefinition,
  samples: SessionSampleInput[],
  completedRampStepWatts: number[],
): SessionSummary["ftpEstimate"] | undefined {
  if (workoutDef.ftpTestType === "20min") {
    const testBlockIndices = new Set<number>();
    workoutDef.blocks.forEach((block, idx) => {
      if (block.isFtpTestBlock) testBlockIndices.add(idx);
    });

    const testPowers = samples
      .filter(
        (s) =>
          s.intervalIndex !== null &&
          testBlockIndices.has(s.intervalIndex) &&
          s.powerW !== null &&
          Number.isFinite(s.powerW),
      )
      .map((s) => s.powerW as number);

    if (testPowers.length < 60) {
      return undefined;
    }

    const avg =
      testPowers.reduce((sum, value) => sum + value, 0) / testPowers.length;
    const ftp = Math.max(50, Math.round(avg * 0.95));
    const minutes = (testPowers.length / 60).toFixed(1);
    const partialHint =
      testPowers.length < 1140 ? ` (Teilabschnitt: ${minutes} min)` : "";

    return {
      watts: ftp,
      source: "20min",
      detail: `Ø ${Math.round(avg)} W × 0,95${partialHint}`,
    };
  }

  if (workoutDef.ftpTestType === "ramp") {
    if (completedRampStepWatts.length > 0) {
      const highestCompleted = Math.max(...completedRampStepWatts);
      const ftp = Math.max(50, Math.round(highestCompleted * 0.75));
      return {
        watts: ftp,
        source: "ramp",
        detail: `Letzte volle 60-s-Stufe: ${Math.round(highestCompleted)} W × 0,75`,
      };
    }

    // Fallback: if stopped during the very first step after >= 30 s
    const rampBlockIndices = new Set<number>();
    workoutDef.blocks.forEach((block, idx) => {
      if (typeof block.rampStepWatts === "number") rampBlockIndices.add(idx);
    });

    const stepPowers = samples
      .filter(
        (s) =>
          s.intervalIndex !== null &&
          rampBlockIndices.has(s.intervalIndex) &&
          s.powerW !== null &&
          Number.isFinite(s.powerW),
      )
      .map((s) => s.powerW as number);

    if (stepPowers.length < 30) {
      return undefined;
    }

    const avg =
      stepPowers.reduce((sum, value) => sum + value, 0) / stepPowers.length;
    const ftp = Math.max(50, Math.round(avg * 0.75));
    return {
      watts: ftp,
      source: "ramp",
      detail: `Ø erste Stufe (${stepPowers.length} s): ${Math.round(avg)} W × 0,75`,
    };
  }

  return undefined;
}

function meanOfValid(values: Array<number | null>): number | null {
  let sum = 0;
  let count = 0;
  for (const v of values) {
    if (v !== null && Number.isFinite(v)) {
      sum += v;
      count++;
    }
  }
  return count > 0 ? Math.round((sum / count) * 10) / 10 : null;
}

export interface ComputeSessionMetricsInput {
  endedAt: number;
  durationSec: number;
  workoutDef: WorkoutDefinition;
  samples: SessionSampleInput[];
  sprints: SessionSprintMetric[];
  laps: Array<{ index: number; elapsedSec: number }>;
  completedRampStepWatts: number[];
}

export function computeSessionMetrics(
  input: ComputeSessionMetricsInput,
): FinishSessionInput {
  const powerSamples = input.samples.map((s) =>
    s.powerW !== null && Number.isFinite(s.powerW) ? s.powerW : 0,
  );

  const avgPower = meanOfValid(input.samples.map((s) => s.powerW));
  const avgHr = meanOfValid(
    input.samples.map((s) => (s.hrBpm !== null && s.hrBpm > 0 ? s.hrBpm : null)),
  );
  const avgCadence = meanOfValid(
    input.samples.map((s) =>
      s.cadenceRpm !== null && s.cadenceRpm > 0 ? s.cadenceRpm : null,
    ),
  );

  const maxPower1s = computeBestWindowAverage(powerSamples, 1);
  const maxPower5s = computeBestWindowAverage(powerSamples, 5);
  const maxPower10s = computeBestWindowAverage(powerSamples, 10);
  const fatigueIndexPct = computeFatigueIndex(input.sprints);
  const pdcWatts = computePowerDurationCurve(powerSamples);
  const ftpEstimate = computeFtpEstimate(
    input.workoutDef,
    input.samples,
    input.completedRampStepWatts,
  );

  const summary: SessionSummary = {
    pdcWatts,
    sprints: input.sprints,
    laps: input.laps,
    ...(ftpEstimate ? { ftpEstimate } : {}),
  };

  return {
    endedAt: input.endedAt,
    durationSec: Math.max(0, Math.round(input.durationSec)),
    avgPower,
    maxPower1s,
    maxPower5s,
    maxPower10s,
    avgHr,
    avgCadence,
    fatigueIndexPct,
    summary,
  };
}
