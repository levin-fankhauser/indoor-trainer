import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const controllerMappings = sqliteTable(
  "controller_mappings",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    context: text("context").notNull(),
    action: text("action").notNull(),
    inputId: text("input_id").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  },
  (table) => [
    uniqueIndex("idx_controller_mappings_unique").on(
      table.context,
      table.action,
      table.inputId,
    ),
  ],
);

export const gearProfiles = sqliteTable("gear_profiles", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  gradesJson: text("grades_json").notNull(),
  sprintGearIndex: integer("sprint_gear_index").notNull(),
  recoveryGearIndex: integer("recovery_gear_index").notNull(),
});

export const workouts = sqliteTable("workouts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  source: text("source").notNull(),
  definitionJson: text("definition_json").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  workoutId: text("workout_id").references(() => workouts.id, {
    onDelete: "set null",
  }),
  title: text("title").notNull(),
  startedAt: integer("started_at").notNull(),
  endedAt: integer("ended_at"),
  durationSec: integer("duration_sec").notNull().default(0),
  ftpAtTime: integer("ftp_at_time").notNull(),
  avgPower: real("avg_power"),
  maxPower1s: real("max_power_1s"),
  maxPower5s: real("max_power_5s"),
  maxPower10s: real("max_power_10s"),
  avgHr: real("avg_hr"),
  avgCadence: real("avg_cadence"),
  fatigueIndexPct: real("fatigue_index_pct"),
  summaryJson: text("summary_json"),
});

export const sessionSamples = sqliteTable(
  "session_samples",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    elapsedSec: integer("elapsed_sec").notNull(),
    powerW: real("power_w"),
    cadenceRpm: real("cadence_rpm"),
    torqueNm: real("torque_nm"),
    speedKmh: real("speed_kmh"),
    hrBpm: integer("hr_bpm"),
    mode: text("mode").notNull(),
    targetValue: real("target_value"),
    intervalIndex: integer("interval_index"),
    eventTag: text("event_tag"),
  },
  (table) => [
    index("idx_session_samples_session_elapsed").on(
      table.sessionId,
      table.elapsedSec,
    ),
  ],
);

export const ftpHistory = sqliteTable("ftp_history", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  recordedAt: integer("recorded_at").notNull(),
  ftpWatts: integer("ftp_watts").notNull(),
  source: text("source").notNull(),
  sessionId: text("session_id").references(() => sessions.id, {
    onDelete: "set null",
  }),
});
