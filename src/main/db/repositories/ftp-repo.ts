import { desc } from "drizzle-orm";
import type { AddFtpEntryInput, FtpHistoryRecord, FtpSource } from "@shared/types";
import { getDb } from "../client";
import { ftpHistory } from "../schema";
import { setSetting } from "./settings-repo";

function mapRow(row: typeof ftpHistory.$inferSelect): FtpHistoryRecord {
  return {
    id: row.id,
    recordedAt: row.recordedAt,
    ftpWatts: row.ftpWatts,
    source: row.source as FtpSource,
    sessionId: row.sessionId,
  };
}

export function listFtpHistory(): FtpHistoryRecord[] {
  const db = getDb();
  return db
    .select()
    .from(ftpHistory)
    .orderBy(desc(ftpHistory.recordedAt), desc(ftpHistory.id))
    .all()
    .map(mapRow);
}

export function getLatestFtp(): FtpHistoryRecord | null {
  const db = getDb();
  const row = db
    .select()
    .from(ftpHistory)
    .orderBy(desc(ftpHistory.recordedAt), desc(ftpHistory.id))
    .limit(1)
    .get();
  return row ? mapRow(row) : null;
}

export function addFtpEntry(input: AddFtpEntryInput): FtpHistoryRecord {
  const db = getDb();
  const ftpWatts = Math.max(50, Math.min(1000, Math.round(input.ftpWatts)));
  const recordedAt = input.recordedAt ?? Date.now();

  const row = db
    .insert(ftpHistory)
    .values({
      recordedAt,
      ftpWatts,
      source: input.source,
      sessionId: input.sessionId ?? null,
    })
    .returning()
    .get();

  if (input.updateSettings) {
    setSetting("ftpWatts", ftpWatts);
  }

  return mapRow(row);
}
