import { desc, eq } from "drizzle-orm";
import type {
  UpsertWorkoutInput,
  WorkoutCategory,
  WorkoutDefinition,
  WorkoutRecord,
  WorkoutSource,
} from "@shared/types";
import { getDb } from "../client";
import { workouts } from "../schema";

function mapRow(row: typeof workouts.$inferSelect): WorkoutRecord {
  let definition: WorkoutDefinition = { blocks: [] };
  try {
    definition = JSON.parse(row.definitionJson) as WorkoutDefinition;
  } catch {
    definition = { blocks: [] };
  }

  return {
    id: row.id,
    name: row.name,
    category: row.category as WorkoutCategory,
    source: row.source as WorkoutSource,
    definition,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function listWorkouts(): WorkoutRecord[] {
  const db = getDb();
  return db
    .select()
    .from(workouts)
    .orderBy(desc(workouts.updatedAt))
    .all()
    .map(mapRow);
}

export function getWorkout(id: string): WorkoutRecord | null {
  const db = getDb();
  const row = db.select().from(workouts).where(eq(workouts.id, id)).get();
  return row ? mapRow(row) : null;
}

export function upsertWorkout(input: UpsertWorkoutInput): WorkoutRecord {
  const db = getDb();
  const now = Date.now();
  const existing = db.select().from(workouts).where(eq(workouts.id, input.id)).get();
  const createdAt = existing?.createdAt ?? now;
  const definitionJson = JSON.stringify(input.definition);

  db.insert(workouts)
    .values({
      id: input.id,
      name: input.name,
      category: input.category,
      source: input.source,
      definitionJson,
      createdAt,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: workouts.id,
      set: {
        name: input.name,
        category: input.category,
        source: input.source,
        definitionJson,
        updatedAt: now,
      },
    })
    .run();

  return {
    id: input.id,
    name: input.name,
    category: input.category,
    source: input.source,
    definition: input.definition,
    createdAt,
    updatedAt: now,
  };
}

export function deleteWorkout(id: string): boolean {
  const db = getDb();
  const res = db.delete(workouts).where(eq(workouts.id, id)).run();
  return res.changes > 0;
}
