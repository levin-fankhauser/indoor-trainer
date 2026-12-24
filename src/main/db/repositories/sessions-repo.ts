import { asc, desc, eq } from "drizzle-orm";
import type {
  CreateSessionInput,
  FinishSessionInput,
  SessionRecord,
  SessionSampleInput,
  SessionSampleRecord,
  SessionSummary,
  WorkoutMode,
} from "@shared/types";
import { getDb, getSqlite } from "../client";
import { sessionSamples, sessions } from "../schema";

function mapSessionRow(row: typeof sessions.$inferSelect): SessionRecord {
  let summary: SessionSummary | null = null;
  if (row.summaryJson) {
    try {
      summary = JSON.parse(row.summaryJson) as SessionSummary;
    } catch {
      summary = null;
    }
  }

  return {
    id: row.id,
    workoutId: row.workoutId,
    title: row.title,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    durationSec: row.durationSec,
    ftpAtTime: row.ftpAtTime,
    avgPower: row.avgPower,
    maxPower1s: row.maxPower1s,
    maxPower5s: row.maxPower5s,
    maxPower10s: row.maxPower10s,
    avgHr: row.avgHr,
    avgCadence: row.avgCadence,
    fatigueIndexPct: row.fatigueIndexPct,
    summary,
  };
}

function mapSampleRow(row: typeof sessionSamples.$inferSelect): SessionSampleRecord {
  return {
    id: row.id,
    sessionId: row.sessionId,
    elapsedSec: row.elapsedSec,
    powerW: row.powerW,
    cadenceRpm: row.cadenceRpm,
    torqueNm: row.torqueNm,
    speedKmh: row.speedKmh,
    hrBpm: row.hrBpm,
    mode: row.mode as WorkoutMode,
    targetValue: row.targetValue,
    intervalIndex: row.intervalIndex,
    eventTag: row.eventTag,
  };
}

export function listSessions(): SessionRecord[] {
  const db = getDb();
  return db
    .select()
    .from(sessions)
    .orderBy(desc(sessions.startedAt))
    .all()
    .map(mapSessionRow);
}

export function getSession(id: string): SessionRecord | null {
  const db = getDb();
  const row = db.select().from(sessions).where(eq(sessions.id, id)).get();
  return row ? mapSessionRow(row) : null;
}

export function createSession(input: CreateSessionInput): SessionRecord {
  const db = getDb();
  const row = db
    .insert(sessions)
    .values({
      id: input.id,
      workoutId: input.workoutId ?? null,
      title: input.title,
      startedAt: input.startedAt,
      endedAt: null,
      durationSec: 0,
      ftpAtTime: Math.round(input.ftpAtTime),
    })
    .returning()
    .get();

  return mapSessionRow(row);
}

export function finishSession(
  id: string,
  input: FinishSessionInput,
): SessionRecord | null {
  const db = getDb();
  const row = db
    .update(sessions)
    .set({
      endedAt: input.endedAt,
      durationSec: Math.max(0, Math.round(input.durationSec)),
      avgPower: input.avgPower ?? null,
      maxPower1s: input.maxPower1s ?? null,
      maxPower5s: input.maxPower5s ?? null,
      maxPower10s: input.maxPower10s ?? null,
      avgHr: input.avgHr ?? null,
      avgCadence: input.avgCadence ?? null,
      fatigueIndexPct: input.fatigueIndexPct ?? null,
      summaryJson: input.summary ? JSON.stringify(input.summary) : null,
    })
    .where(eq(sessions.id, id))
    .returning()
    .get();

  return row ? mapSessionRow(row) : null;
}

export function deleteSession(id: string): boolean {
  const db = getDb();
  const res = db.delete(sessions).where(eq(sessions.id, id)).run();
  return res.changes > 0;
}

export function insertSessionSamples(
  sessionId: string,
  samples: SessionSampleInput[],
): number {
  if (samples.length === 0) return 0;

  const db = getDb();
  const sqlite = getSqlite();

  const tx = sqlite.transaction((rows: SessionSampleInput[]) => {
    for (const sample of rows) {
      db.insert(sessionSamples)
        .values({
          sessionId,
          elapsedSec: Math.round(sample.elapsedSec),
          powerW: sample.powerW,
          cadenceRpm: sample.cadenceRpm,
          torqueNm: sample.torqueNm,
          speedKmh: sample.speedKmh,
          hrBpm: sample.hrBpm !== null ? Math.round(sample.hrBpm) : null,
          mode: sample.mode,
          targetValue: sample.targetValue,
          intervalIndex: sample.intervalIndex,
          eventTag: sample.eventTag,
        })
        .run();
    }
  });

  tx(samples);
  return samples.length;
}

export function getSessionSamples(sessionId: string): SessionSampleRecord[] {
  const db = getDb();
  return db
    .select()
    .from(sessionSamples)
    .where(eq(sessionSamples.sessionId, sessionId))
    .orderBy(asc(sessionSamples.elapsedSec), asc(sessionSamples.id))
    .all()
    .map(mapSampleRow);
}
