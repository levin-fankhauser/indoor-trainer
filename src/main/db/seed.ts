import { count } from "drizzle-orm";
import {
  DEFAULT_CONTROLLER_MAPPINGS,
  DEFAULT_GEAR_PROFILE,
  DEFAULT_SETTINGS,
} from "@shared/default-mappings";
import { getDefaultBuiltinWorkouts } from "@shared/workout-presets";
import type { AppDatabase } from "./client";
import {
  controllerMappings,
  ftpHistory,
  gearProfiles,
  settings,
  workouts,
} from "./schema";

export function seedDefaults(db: AppDatabase): void {
  const now = Date.now();

  const gearCount = db.select({ value: count() }).from(gearProfiles).get()?.value ?? 0;
  if (gearCount === 0) {
    db.insert(gearProfiles)
      .values({
        id: DEFAULT_GEAR_PROFILE.id,
        name: DEFAULT_GEAR_PROFILE.name,
        gradesJson: JSON.stringify(DEFAULT_GEAR_PROFILE.grades),
        sprintGearIndex: DEFAULT_GEAR_PROFILE.sprintGearIndex,
        recoveryGearIndex: DEFAULT_GEAR_PROFILE.recoveryGearIndex,
      })
      .run();
  }

  const mappingCount =
    db.select({ value: count() }).from(controllerMappings).get()?.value ?? 0;
  if (mappingCount === 0) {
    db.insert(controllerMappings)
      .values(
        DEFAULT_CONTROLLER_MAPPINGS.map((entry) => ({
          context: entry.context,
          action: entry.action,
          inputId: entry.inputId,
          enabled: entry.enabled,
        })),
      )
      .run();
  }

  const defaultSettingsEntries: Array<[string, unknown]> = [
    ["ftpWatts", DEFAULT_SETTINGS.ftpWatts],
    ["weightKg", DEFAULT_SETTINGS.weightKg],
    ["audioEnabled", DEFAULT_SETTINGS.audioEnabled],
    ["speechEnabled", DEFAULT_SETTINGS.speechEnabled],
    ["audioVolume", DEFAULT_SETTINGS.audioVolume],
    ["preSwitchSec", DEFAULT_SETTINGS.preSwitchSec],
    ["activeGearProfileId", DEFAULT_SETTINGS.activeGearProfileId],
    ["ble.trainer.deviceId", DEFAULT_SETTINGS.ble.trainer.deviceId],
    ["ble.trainer.deviceName", DEFAULT_SETTINGS.ble.trainer.deviceName],
    ["ble.zwiftRide.masterId", DEFAULT_SETTINGS.ble.zwiftRide.masterId],
    ["ble.zwiftRide.slaveId", DEFAULT_SETTINGS.ble.zwiftRide.slaveId],
    ["ble.hr.deviceId", DEFAULT_SETTINGS.ble.hr.deviceId],
    ["ble.hr.deviceName", DEFAULT_SETTINGS.ble.hr.deviceName],
  ];

  for (const [key, value] of defaultSettingsEntries) {
    db.insert(settings)
      .values({
        key,
        valueJson: JSON.stringify(value),
        updatedAt: now,
      })
      .onConflictDoNothing()
      .run();
  }

  const ftpCount = db.select({ value: count() }).from(ftpHistory).get()?.value ?? 0;
  if (ftpCount === 0) {
    db.insert(ftpHistory)
      .values({
        recordedAt: now,
        ftpWatts: DEFAULT_SETTINGS.ftpWatts,
        source: "manual",
        sessionId: null,
      })
      .run();
  }

  for (const preset of getDefaultBuiltinWorkouts()) {
    db.insert(workouts)
      .values({
        id: preset.id,
        name: preset.name,
        category: preset.category,
        source: preset.source,
        definitionJson: JSON.stringify(preset.definition),
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .run();
  }
}
