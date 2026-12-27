import { describe, expect, it } from "vitest";
import { Decoder, Stream } from "@garmin/fitsdk";
import type { SessionRecord, SessionSampleRecord } from "@shared/types";
import { buildFitLaps, encodeSessionToFit } from "../fit-writer";

function makeSample(
  id: number,
  elapsedSec: number,
  overrides: Partial<SessionSampleRecord> = {},
): SessionSampleRecord {
  return {
    id,
    sessionId: "sess-1",
    elapsedSec,
    powerW: 200,
    cadenceRpm: 88,
    torqueNm: 21.7,
    speedKmh: 36,
    hrBpm: 145,
    mode: "erg",
    targetValue: 200,
    intervalIndex: 0,
    eventTag: null,
    ...overrides,
  };
}

function makeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: "sess-1",
    workoutId: "radball-antritt",
    title: "Antrittstraining Test",
    startedAt: Date.UTC(2026, 11, 27, 18, 0, 0),
    endedAt: Date.UTC(2026, 11, 27, 18, 1, 0),
    durationSec: 60,
    ftpAtTime: 260,
    avgPower: 250,
    maxPower1s: 820,
    maxPower5s: 700,
    maxPower10s: 540,
    avgHr: 152,
    avgCadence: 86,
    fatigueIndexPct: null,
    summary: {
      laps: [{ index: 1, elapsedSec: 45 }],
    },
    ...overrides,
  };
}

describe("fit-writer", () => {
  it("builds contiguous FIT laps from interval transitions and manual lap markers", () => {
    const samples: SessionSampleRecord[] = [];
    for (let s = 0; s < 60; s++) {
      samples.push(
        makeSample(s + 1, s, {
          intervalIndex: s < 20 ? 0 : s < 30 ? 1 : 2,
          mode: s >= 20 && s < 30 ? "slope" : "erg",
          powerW: s >= 20 && s < 30 ? 750 : 180,
          speedKmh: s >= 20 && s < 30 ? 45 : 30,
        }),
      );
    }

    const laps = buildFitLaps(makeSession(), samples);
    expect(laps.length).toBe(4);
    expect(laps[0].startSec).toBe(0);
    expect(laps[0].endSec).toBe(20);
    expect(laps[0].lapTrigger).toBe("time");
    expect(laps[1].startSec).toBe(20);
    expect(laps[1].endSec).toBe(30);
    expect(laps[2].startSec).toBe(30);
    expect(laps[2].endSec).toBe(45);
    expect(laps[2].lapTrigger).toBe("manual");
    expect(laps[3].startSec).toBe(45);
    expect(laps[3].endSec).toBe(60);
    expect(laps[3].lapTrigger).toBe("sessionEnd");
  });

  it("encodes a valid multi-lap indoor cycling FIT file that round-trips through Decoder", () => {
    const samples: SessionSampleRecord[] = [];
    for (let s = 0; s < 60; s++) {
      const isSprint = s >= 20 && s < 30;
      samples.push(
        makeSample(s + 1, s, {
          intervalIndex: s < 20 ? 0 : s < 30 ? 1 : 2,
          mode: isSprint ? "slope" : "erg",
          powerW: isSprint ? 800 : 180,
          cadenceRpm: isSprint ? 105 : 85,
          hrBpm: isSprint ? 172 : 138,
          speedKmh: isSprint ? 43.2 : 28.8, // 12 m/s vs 8 m/s
          eventTag: s === 45 ? "lap:1" : isSprint ? "sprint" : null,
        }),
      );
    }

    const session = makeSession();
    const bytes = encodeSessionToFit(session, samples);
    const stream = Stream.fromByteArray(bytes);

    expect(Decoder.isFIT(stream)).toBe(true);
    const decoder = new Decoder(stream);
    expect(decoder.checkIntegrity()).toBe(true);

    const { messages, errors } = decoder.read();
    expect(errors).toHaveLength(0);
    expect(messages.fileIdMesgs?.[0]?.type).toBe("activity");
    expect(messages.sessionMesgs).toHaveLength(1);
    expect(messages.sessionMesgs?.[0]?.sport).toBe("cycling");
    expect(messages.sessionMesgs?.[0]?.subSport).toBe("indoorCycling");
    expect(messages.sessionMesgs?.[0]?.thresholdPower).toBe(260);
    expect(messages.sessionMesgs?.[0]?.numLaps).toBe(4);
    expect(messages.sessionMesgs?.[0]?.normalizedPower).toBeGreaterThan(0);
    expect(messages.lapMesgs).toHaveLength(4);
    expect(messages.recordMesgs).toHaveLength(60);

    expect(messages.recordMesgs?.[0]?.power).toBe(180);
    expect(messages.recordMesgs?.[0]?.heartRate).toBe(138);
    expect(messages.recordMesgs?.[22]?.power).toBe(800);
    expect(messages.recordMesgs?.[22]?.cadence).toBe(105);
    expect(messages.recordMesgs?.[59]?.distance).toBeGreaterThan(400);
  });

  it("handles empty samples and missing HR gracefully", () => {
    const emptySession = makeSession({
      id: "empty-1",
      durationSec: 10,
      avgHr: null,
      avgPower: null,
      avgCadence: null,
      summary: null,
    });
    const emptyBytes = encodeSessionToFit(emptySession, []);
    const emptyStream = Stream.fromByteArray(emptyBytes);
    expect(Decoder.isFIT(emptyStream)).toBe(true);
    const emptyDecoder = new Decoder(emptyStream);
    expect(emptyDecoder.checkIntegrity()).toBe(true);
    const emptyDecoded = emptyDecoder.read();
    expect(emptyDecoded.errors).toHaveLength(0);
    expect(emptyDecoded.messages.lapMesgs).toHaveLength(1);

    const noHrSamples = [
      makeSample(1, 0, { hrBpm: null, cadenceRpm: null, speedKmh: null }),
      makeSample(2, 1, { hrBpm: null, cadenceRpm: null, speedKmh: null }),
    ];
    const noHrBytes = encodeSessionToFit(emptySession, noHrSamples);
    const noHrStream = Stream.fromByteArray(noHrBytes);
    const noHrDecoder = new Decoder(noHrStream);
    expect(noHrDecoder.checkIntegrity()).toBe(true);
    const noHrDecoded = noHrDecoder.read();
    expect(noHrDecoded.errors).toHaveLength(0);
    expect(noHrDecoded.messages.recordMesgs).toHaveLength(2);
    expect(noHrDecoded.messages.recordMesgs?.[0]?.heartRate).toBeUndefined();
  });
});
