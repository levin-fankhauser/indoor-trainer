import {
  Encoder,
  Profile,
  type ActivityMesg,
  type EventMesg,
  type FileCreatorMesg,
  type FileIdMesg,
  type LapMesg,
  type Mesg,
  type RecordMesg,
  type SessionMesg,
} from "@garmin/fitsdk";
import type { SessionRecord, SessionSampleRecord } from "@shared/types";

export interface FitLapSegment {
  messageIndex: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  distanceM: number;
  lapTrigger: "manual" | "time" | "sessionEnd";
  samples: SessionSampleRecord[];
  cumulativeStartM: number;
}

function roundInt(value: number): number {
  return Math.round(value);
}

function meanOfPositive(values: Array<number | null>): number | null {
  let sum = 0;
  let count = 0;
  for (const v of values) {
    if (v !== null && Number.isFinite(v) && v > 0) {
      sum += v;
      count++;
    }
  }
  return count > 0 ? sum / count : null;
}

function meanOfNonNegative(values: Array<number | null>): number | null {
  let sum = 0;
  let count = 0;
  for (const v of values) {
    if (v !== null && Number.isFinite(v) && v >= 0) {
      sum += v;
      count++;
    }
  }
  return count > 0 ? sum / count : null;
}

function maxOfNonNegative(values: Array<number | null>): number | null {
  let max = -Infinity;
  for (const v of values) {
    if (v !== null && Number.isFinite(v) && v >= 0 && v > max) {
      max = v;
    }
  }
  return max === -Infinity ? null : max;
}

function computeTotalWorkJoules(samples: SessionSampleRecord[]): number | null {
  if (samples.length === 0) return null;
  let work = 0;
  let hasPower = false;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i].powerW;
    if (p === null || !Number.isFinite(p) || p < 0) continue;
    hasPower = true;
    const dt =
      i === 0
        ? 1
        : Math.max(0, Math.min(10, samples[i].elapsedSec - samples[i - 1].elapsedSec));
    work += p * dt;
  }
  return hasPower ? Math.round(work) : null;
}

function computeNormalizedPowerForFit(samples: SessionSampleRecord[]): number | null {
  const powers = samples.map((s) =>
    s.powerW !== null && Number.isFinite(s.powerW) && s.powerW >= 0 ? s.powerW : 0,
  );
  if (powers.length < 30) return null;

  const prefix = new Float64Array(powers.length + 1);
  for (let i = 0; i < powers.length; i++) {
    prefix[i + 1] = prefix[i] + powers[i];
  }

  let sumFourth = 0;
  let count = 0;
  for (let i = 30; i <= powers.length; i++) {
    const avg30 = (prefix[i] - prefix[i - 30]) / 30;
    sumFourth += avg30 ** 4;
    count++;
  }
  if (count === 0) return null;
  return Math.round((sumFourth / count) ** 0.25);
}

function computeSampleDistances(samples: SessionSampleRecord[]): number[] {
  const distances: number[] = [];
  let cumulativeM = 0;
  for (let i = 0; i < samples.length; i++) {
    const speedKmh = samples[i].speedKmh;
    const speedMs =
      speedKmh !== null && Number.isFinite(speedKmh) && speedKmh >= 0
        ? speedKmh / 3.6
        : 0;
    const dt =
      i === 0
        ? 0
        : Math.max(0, Math.min(10, samples[i].elapsedSec - samples[i - 1].elapsedSec));
    cumulativeM += speedMs * dt;
    distances.push(Math.round(cumulativeM * 100) / 100);
  }
  return distances;
}

export function buildFitLaps(
  session: SessionRecord,
  samples: SessionSampleRecord[],
): FitLapSegment[] {
  const sorted = [...samples].sort((a, b) => a.elapsedSec - b.elapsedSec);
  const totalTimerSec = Math.max(
    1,
    session.durationSec ||
      (sorted.length > 0 ? sorted[sorted.length - 1].elapsedSec + 1 : 1),
  );
  const distances = computeSampleDistances(sorted);
  const totalDistanceM = distances.length > 0 ? distances[distances.length - 1] : 0;

  // Map split second -> trigger type ("manual" takes precedence over "time")
  const splitMap = new Map<number, "manual" | "time">();

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (
      prev.intervalIndex !== null &&
      curr.intervalIndex !== null &&
      curr.intervalIndex !== prev.intervalIndex
    ) {
      const sec = Math.round(curr.elapsedSec);
      if (!splitMap.has(sec)) {
        splitMap.set(sec, "time");
      }
    }
    if (curr.eventTag?.startsWith("lap:")) {
      splitMap.set(Math.round(curr.elapsedSec), "manual");
    }
  }

  for (const lap of session.summary?.laps ?? []) {
    if (Number.isFinite(lap.elapsedSec)) {
      splitMap.set(Math.round(lap.elapsedSec), "manual");
    }
  }

  // Filter out degenerate splits too close to start, end, or previous split
  const sortedBoundaries = Array.from(splitMap.entries()).sort((a, b) => a[0] - b[0]);
  const cleanSplits: Array<{ sec: number; trigger: "manual" | "time" }> = [];
  let lastSec = 0;

  for (const [sec, trigger] of sortedBoundaries) {
    if (sec - lastSec < 2) continue;
    if (totalTimerSec - sec < 2) continue;
    cleanSplits.push({ sec, trigger });
    lastSec = sec;
  }

  if (cleanSplits.length === 0) {
    return [
      {
        messageIndex: 0,
        startSec: 0,
        endSec: totalTimerSec,
        durationSec: totalTimerSec,
        distanceM: totalDistanceM,
        lapTrigger: "sessionEnd",
        samples: sorted,
        cumulativeStartM: 0,
      },
    ];
  }

  const segments: FitLapSegment[] = [];
  let segStart = 0;

  for (let i = 0; i <= cleanSplits.length; i++) {
    const isLast = i === cleanSplits.length;
    const segEnd = isLast ? totalTimerSec : cleanSplits[i].sec;
    const trigger: "manual" | "time" | "sessionEnd" = isLast
      ? "sessionEnd"
      : cleanSplits[i].trigger;

    const segSamples: SessionSampleRecord[] = [];
    let startDist = 0;
    let endDist = 0;
    let hasFirst = false;

    for (let j = 0; j < sorted.length; j++) {
      const s = sorted[j];
      const inRange = isLast
        ? s.elapsedSec >= segStart
        : s.elapsedSec >= segStart && s.elapsedSec < segEnd;
      if (inRange) {
        if (!hasFirst) {
          startDist = j > 0 ? distances[j - 1] : 0;
          hasFirst = true;
        }
        endDist = distances[j];
        segSamples.push(s);
      }
    }

    if (!hasFirst) {
      startDist = segments.length > 0 ? segments[segments.length - 1].cumulativeStartM + segments[segments.length - 1].distanceM : 0;
      endDist = startDist;
    }

    segments.push({
      messageIndex: i,
      startSec: segStart,
      endSec: segEnd,
      durationSec: Math.max(1, segEnd - segStart),
      distanceM: Math.max(0, Math.round((endDist - startDist) * 100) / 100),
      lapTrigger: trigger,
      samples: segSamples,
      cumulativeStartM: startDist,
    });

    segStart = segEnd;
  }

  return segments;
}

export function encodeSessionToFit(
  session: SessionRecord,
  samples: SessionSampleRecord[],
): Uint8Array {
  const sorted = [...samples].sort((a, b) => a.elapsedSec - b.elapsedSec);
  const startMs = session.startedAt;
  const startTime = new Date(startMs);
  const totalTimerSec = Math.max(
    1,
    session.durationSec ||
      (sorted.length > 0 ? sorted[sorted.length - 1].elapsedSec + 1 : 1),
  );
  const endTime = new Date(startMs + totalTimerSec * 1000);
  const distances = computeSampleDistances(sorted);
  const totalDistanceM = distances.length > 0 ? distances[distances.length - 1] : 0;

  const encoder = new Encoder();
  const write = (mesgNum: number, mesg: Mesg) => {
    encoder.onMesg(mesgNum, mesg);
  };

  // 1. FILE_ID (must be first message)
  const fileId: FileIdMesg = {
    type: "activity",
    manufacturer: "development",
    product: 1,
    serialNumber: 1,
    timeCreated: startTime,
  };
  write(Profile.MesgNum.FILE_ID, fileId);

  // 2. FILE_CREATOR
  const fileCreator: FileCreatorMesg = {
    softwareVersion: 100,
  };
  write(Profile.MesgNum.FILE_CREATOR, fileCreator);

  // 3. Timer START event
  const startEvent: EventMesg = {
    timestamp: startTime,
    event: "timer",
    eventType: "start",
    eventGroup: 0,
  };
  write(Profile.MesgNum.EVENT, startEvent);

  // 4. 1-Hz RECORD messages
  if (sorted.length === 0) {
    const emptyRecord: RecordMesg = {
      timestamp: startTime,
      distance: 0,
    };
    write(Profile.MesgNum.RECORD, emptyRecord);
  } else {
    for (let i = 0; i < sorted.length; i++) {
      const s = sorted[i];
      const rec: RecordMesg = {
        timestamp: new Date(startMs + Math.max(0, s.elapsedSec) * 1000),
        distance: distances[i],
      };

      if (s.powerW !== null && Number.isFinite(s.powerW) && s.powerW >= 0) {
        rec.power = Math.min(65534, roundInt(s.powerW));
      }
      if (s.cadenceRpm !== null && Number.isFinite(s.cadenceRpm) && s.cadenceRpm >= 0) {
        rec.cadence = Math.min(254, roundInt(s.cadenceRpm));
      }
      if (s.hrBpm !== null && Number.isFinite(s.hrBpm) && s.hrBpm > 0) {
        rec.heartRate = Math.min(254, roundInt(s.hrBpm));
      }
      if (s.speedKmh !== null && Number.isFinite(s.speedKmh) && s.speedKmh >= 0) {
        const speedMs = Math.round((s.speedKmh / 3.6) * 1000) / 1000;
        rec.speed = speedMs;
        rec.enhancedSpeed = speedMs;
      }

      write(Profile.MesgNum.RECORD, rec);
    }
  }

  // 5. Timer STOP event
  const stopEvent: EventMesg = {
    timestamp: endTime,
    event: "timer",
    eventType: "stopAll",
    eventGroup: 0,
  };
  write(Profile.MesgNum.EVENT, stopEvent);

  // 6. LAP messages
  const laps = buildFitLaps(session, sorted);
  for (const lap of laps) {
    const lapStartTime = new Date(startMs + lap.startSec * 1000);
    const lapEndTime = new Date(startMs + lap.endSec * 1000);
    const lapMsg: LapMesg = {
      messageIndex: lap.messageIndex,
      timestamp: lapEndTime,
      startTime: lapStartTime,
      totalElapsedTime: lap.durationSec,
      totalTimerTime: lap.durationSec,
      totalDistance: lap.distanceM,
      sport: "cycling",
      subSport: "indoorCycling",
      event: "lap",
      eventType: "stop",
      lapTrigger: lap.lapTrigger,
    };

    const avgPower = meanOfNonNegative(lap.samples.map((s) => s.powerW));
    const maxPower = maxOfNonNegative(lap.samples.map((s) => s.powerW));
    const avgCadence = meanOfPositive(lap.samples.map((s) => s.cadenceRpm));
    const maxCadence = maxOfNonNegative(lap.samples.map((s) => s.cadenceRpm));
    const avgHr = meanOfPositive(lap.samples.map((s) => s.hrBpm));
    const maxHr = maxOfNonNegative(
      lap.samples.map((s) => (s.hrBpm !== null && s.hrBpm > 0 ? s.hrBpm : null)),
    );
    const totalWork = computeTotalWorkJoules(lap.samples);

    if (avgPower !== null) lapMsg.avgPower = roundInt(avgPower);
    if (maxPower !== null) lapMsg.maxPower = roundInt(maxPower);
    if (avgCadence !== null) lapMsg.avgCadence = Math.min(254, roundInt(avgCadence));
    if (maxCadence !== null) lapMsg.maxCadence = Math.min(254, roundInt(maxCadence));
    if (avgHr !== null) lapMsg.avgHeartRate = Math.min(254, roundInt(avgHr));
    if (maxHr !== null) lapMsg.maxHeartRate = Math.min(254, roundInt(maxHr));
    if (totalWork !== null) lapMsg.totalWork = totalWork;

    write(Profile.MesgNum.LAP, lapMsg);
  }

  // 7. SESSION message
  const sessionMsg: SessionMesg = {
    messageIndex: 0,
    timestamp: endTime,
    startTime,
    totalElapsedTime: totalTimerSec,
    totalTimerTime: totalTimerSec,
    totalDistance: totalDistanceM,
    sport: "cycling",
    subSport: "indoorCycling",
    firstLapIndex: 0,
    numLaps: laps.length,
    event: "session",
    eventType: "stop",
    trigger: "activityEnd",
  };

  if (session.ftpAtTime > 0) {
    sessionMsg.thresholdPower = roundInt(session.ftpAtTime);
  }

  const avgPower =
    meanOfNonNegative(sorted.map((s) => s.powerW)) ?? session.avgPower;
  const maxPower =
    maxOfNonNegative(sorted.map((s) => s.powerW)) ?? session.maxPower1s;
  const np = computeNormalizedPowerForFit(sorted);
  const totalWork = computeTotalWorkJoules(sorted);
  const avgCadence =
    meanOfPositive(sorted.map((s) => s.cadenceRpm)) ?? session.avgCadence;
  const maxCadence = maxOfNonNegative(sorted.map((s) => s.cadenceRpm));
  const avgHr = meanOfPositive(sorted.map((s) => s.hrBpm)) ?? session.avgHr;
  const maxHr = maxOfNonNegative(
    sorted.map((s) => (s.hrBpm !== null && s.hrBpm > 0 ? s.hrBpm : null)),
  );
  const avgSpeedKmh = meanOfNonNegative(sorted.map((s) => s.speedKmh));
  const maxSpeedKmh = maxOfNonNegative(sorted.map((s) => s.speedKmh));

  if (avgPower !== null && Number.isFinite(avgPower)) {
    sessionMsg.avgPower = roundInt(avgPower);
  }
  if (maxPower !== null && Number.isFinite(maxPower)) {
    sessionMsg.maxPower = roundInt(maxPower);
  }
  if (np !== null) sessionMsg.normalizedPower = np;
  if (totalWork !== null) sessionMsg.totalWork = totalWork;
  if (avgCadence !== null && Number.isFinite(avgCadence)) {
    sessionMsg.avgCadence = Math.min(254, roundInt(avgCadence));
  }
  if (maxCadence !== null && Number.isFinite(maxCadence)) {
    sessionMsg.maxCadence = Math.min(254, roundInt(maxCadence));
  }
  if (avgHr !== null && Number.isFinite(avgHr)) {
    sessionMsg.avgHeartRate = Math.min(254, roundInt(avgHr));
  }
  if (maxHr !== null && Number.isFinite(maxHr)) {
    sessionMsg.maxHeartRate = Math.min(254, roundInt(maxHr));
  }
  if (avgSpeedKmh !== null && Number.isFinite(avgSpeedKmh)) {
    const avgMs = Math.round((avgSpeedKmh / 3.6) * 1000) / 1000;
    sessionMsg.avgSpeed = avgMs;
    sessionMsg.enhancedAvgSpeed = avgMs;
  }
  if (maxSpeedKmh !== null && Number.isFinite(maxSpeedKmh)) {
    const maxMs = Math.round((maxSpeedKmh / 3.6) * 1000) / 1000;
    sessionMsg.maxSpeed = maxMs;
    sessionMsg.enhancedMaxSpeed = maxMs;
  }

  write(Profile.MesgNum.SESSION, sessionMsg);

  // 8. ACTIVITY message
  const activityMsg: ActivityMesg = {
    timestamp: endTime,
    totalTimerTime: totalTimerSec,
    numSessions: 1,
    type: "manual",
    event: "activity",
    eventType: "stop",
  };
  write(Profile.MesgNum.ACTIVITY, activityMsg);

  return encoder.close();
}
