import { and, asc, eq } from "drizzle-orm";
import { DEFAULT_CONTROLLER_MAPPINGS } from "@shared/default-mappings";
import type {
  AppAction,
  ControllerMappingRecord,
  MappingContext,
  RideInputId,
} from "@shared/types";
import { getDb, getSqlite } from "../client";
import { controllerMappings } from "../schema";

function mapRow(row: typeof controllerMappings.$inferSelect): ControllerMappingRecord {
  return {
    id: row.id,
    context: row.context as MappingContext,
    action: row.action as AppAction,
    inputId: row.inputId as RideInputId,
    enabled: Boolean(row.enabled),
  };
}

export function listMappings(context?: MappingContext): ControllerMappingRecord[] {
  const db = getDb();
  const rows = context
    ? db
        .select()
        .from(controllerMappings)
        .where(eq(controllerMappings.context, context))
        .orderBy(asc(controllerMappings.id))
        .all()
    : db
        .select()
        .from(controllerMappings)
        .orderBy(asc(controllerMappings.context), asc(controllerMappings.id))
        .all();

  return rows.map(mapRow);
}

export function replaceActionMappings(
  context: MappingContext,
  action: AppAction,
  inputIds: RideInputId[],
): ControllerMappingRecord[] {
  const db = getDb();
  const sqlite = getSqlite();
  const uniqueInputs = Array.from(new Set(inputIds));

  const tx = sqlite.transaction(() => {
    db.delete(controllerMappings)
      .where(
        and(
          eq(controllerMappings.context, context),
          eq(controllerMappings.action, action),
        ),
      )
      .run();

    if (uniqueInputs.length > 0) {
      db.insert(controllerMappings)
        .values(
          uniqueInputs.map((inputId) => ({
            context,
            action,
            inputId,
            enabled: true,
          })),
        )
        .run();
    }
  });
  tx();

  return listMappings(context);
}

export function setMappingEnabled(
  id: number,
  enabled: boolean,
): ControllerMappingRecord | null {
  const db = getDb();
  const row = db
    .update(controllerMappings)
    .set({ enabled })
    .where(eq(controllerMappings.id, id))
    .returning()
    .get();
  return row ? mapRow(row) : null;
}

export function resetMappingsToDefault(
  context?: MappingContext,
): ControllerMappingRecord[] {
  const db = getDb();
  const sqlite = getSqlite();
  const entries = context
    ? DEFAULT_CONTROLLER_MAPPINGS.filter((entry) => entry.context === context)
    : DEFAULT_CONTROLLER_MAPPINGS;

  const tx = sqlite.transaction(() => {
    if (context) {
      db.delete(controllerMappings)
        .where(eq(controllerMappings.context, context))
        .run();
    } else {
      db.delete(controllerMappings).run();
    }

    if (entries.length > 0) {
      db.insert(controllerMappings)
        .values(
          entries.map((entry) => ({
            context: entry.context,
            action: entry.action,
            inputId: entry.inputId,
            enabled: entry.enabled,
          })),
        )
        .run();
    }
  });
  tx();

  return listMappings(context);
}
