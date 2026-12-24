import { asc, eq } from "drizzle-orm";
import type { GearProfile } from "@shared/types";
import { getDb } from "../client";
import { gearProfiles } from "../schema";

function mapRow(row: typeof gearProfiles.$inferSelect): GearProfile {
  let grades: number[] = [];
  try {
    const parsed = JSON.parse(row.gradesJson);
    if (Array.isArray(parsed)) {
      grades = parsed.map((v) => Number(v));
    }
  } catch {
    grades = [];
  }

  return {
    id: row.id,
    name: row.name,
    grades,
    sprintGearIndex: row.sprintGearIndex,
    recoveryGearIndex: row.recoveryGearIndex,
  };
}

export function listGearProfiles(): GearProfile[] {
  const db = getDb();
  return db
    .select()
    .from(gearProfiles)
    .orderBy(asc(gearProfiles.name))
    .all()
    .map(mapRow);
}

export function getGearProfile(id: string): GearProfile | null {
  const db = getDb();
  const row = db.select().from(gearProfiles).where(eq(gearProfiles.id, id)).get();
  return row ? mapRow(row) : null;
}

export function upsertGearProfile(profile: GearProfile): GearProfile {
  const db = getDb();
  const maxIndex = Math.max(0, profile.grades.length - 1);
  const sanitized: GearProfile = {
    id: profile.id,
    name: profile.name,
    grades: profile.grades.map((g) => Number(g)),
    sprintGearIndex: Math.max(0, Math.min(maxIndex, Math.round(profile.sprintGearIndex))),
    recoveryGearIndex: Math.max(
      0,
      Math.min(maxIndex, Math.round(profile.recoveryGearIndex)),
    ),
  };

  db.insert(gearProfiles)
    .values({
      id: sanitized.id,
      name: sanitized.name,
      gradesJson: JSON.stringify(sanitized.grades),
      sprintGearIndex: sanitized.sprintGearIndex,
      recoveryGearIndex: sanitized.recoveryGearIndex,
    })
    .onConflictDoUpdate({
      target: gearProfiles.id,
      set: {
        name: sanitized.name,
        gradesJson: JSON.stringify(sanitized.grades),
        sprintGearIndex: sanitized.sprintGearIndex,
        recoveryGearIndex: sanitized.recoveryGearIndex,
      },
    })
    .run();

  return sanitized;
}

export function deleteGearProfile(id: string): boolean {
  const db = getDb();
  const res = db.delete(gearProfiles).where(eq(gearProfiles.id, id)).run();
  return res.changes > 0;
}
