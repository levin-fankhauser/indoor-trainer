import { eq } from "drizzle-orm";
import { DEFAULT_SETTINGS } from "@shared/default-mappings";
import type { AppSettings } from "@shared/types";
import { getDb } from "../client";
import { settings } from "../schema";

function parseJsonValue<T>(raw: string | undefined, fallback: T): T {
  if (raw === undefined) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getSetting<T>(key: string, fallback: T): T {
  const db = getDb();
  const row = db.select().from(settings).where(eq(settings.key, key)).get();
  return parseJsonValue(row?.valueJson, fallback);
}

export function setSetting(key: string, value: unknown): void {
  const db = getDb();
  const now = Date.now();
  const valueJson = JSON.stringify(value);
  db.insert(settings)
    .values({ key, valueJson, updatedAt: now })
    .onConflictDoUpdate({
      target: settings.key,
      set: { valueJson, updatedAt: now },
    })
    .run();
}

export function getAppSettings(): AppSettings {
  const db = getDb();
  const rows = db.select().from(settings).all();
  const map = new Map(rows.map((row) => [row.key, row.valueJson]));

  return {
    ftpWatts: parseJsonValue(map.get("ftpWatts"), DEFAULT_SETTINGS.ftpWatts),
    weightKg: parseJsonValue(map.get("weightKg"), DEFAULT_SETTINGS.weightKg),
    audioEnabled: parseJsonValue(map.get("audioEnabled"), DEFAULT_SETTINGS.audioEnabled),
    speechEnabled: parseJsonValue(map.get("speechEnabled"), DEFAULT_SETTINGS.speechEnabled),
    audioVolume: parseJsonValue(map.get("audioVolume"), DEFAULT_SETTINGS.audioVolume),
    preSwitchSec: parseJsonValue(map.get("preSwitchSec"), DEFAULT_SETTINGS.preSwitchSec),
    activeGearProfileId: parseJsonValue(
      map.get("activeGearProfileId"),
      DEFAULT_SETTINGS.activeGearProfileId,
    ),
    ble: {
      trainer: {
        deviceId: parseJsonValue(
          map.get("ble.trainer.deviceId"),
          DEFAULT_SETTINGS.ble.trainer.deviceId,
        ),
        deviceName: parseJsonValue(
          map.get("ble.trainer.deviceName"),
          DEFAULT_SETTINGS.ble.trainer.deviceName,
        ),
      },
      zwiftRide: {
        masterId: parseJsonValue(
          map.get("ble.zwiftRide.masterId"),
          DEFAULT_SETTINGS.ble.zwiftRide.masterId,
        ),
        slaveId: parseJsonValue(
          map.get("ble.zwiftRide.slaveId"),
          DEFAULT_SETTINGS.ble.zwiftRide.slaveId,
        ),
      },
      hr: {
        deviceId: parseJsonValue(
          map.get("ble.hr.deviceId"),
          DEFAULT_SETTINGS.ble.hr.deviceId,
        ),
        deviceName: parseJsonValue(
          map.get("ble.hr.deviceName"),
          DEFAULT_SETTINGS.ble.hr.deviceName,
        ),
      },
    },
  };
}

export function updateAppSettings(partial: Partial<AppSettings>): AppSettings {
  const entries: Array<[string, unknown]> = [];

  if (partial.ftpWatts !== undefined) {
    entries.push(["ftpWatts", Math.max(50, Math.min(1000, Math.round(partial.ftpWatts)))]);
  }
  if (partial.weightKg !== undefined) {
    entries.push(["weightKg", Math.max(30, Math.min(250, Number(partial.weightKg)))]);
  }
  if (partial.audioEnabled !== undefined) {
    entries.push(["audioEnabled", Boolean(partial.audioEnabled)]);
  }
  if (partial.speechEnabled !== undefined) {
    entries.push(["speechEnabled", Boolean(partial.speechEnabled)]);
  }
  if (partial.audioVolume !== undefined) {
    const vol = Number(partial.audioVolume);
    if (Number.isFinite(vol)) {
      entries.push(["audioVolume", Math.max(0, Math.min(100, Math.round(vol)))]);
    }
  }
  if (partial.preSwitchSec !== undefined) {
    entries.push([
      "preSwitchSec",
      Math.max(0, Math.min(10, Number(partial.preSwitchSec))),
    ]);
  }
  if (partial.activeGearProfileId !== undefined) {
    entries.push(["activeGearProfileId", String(partial.activeGearProfileId)]);
  }
  if (partial.ble !== undefined) {
    if (partial.ble.trainer !== undefined) {
      if (partial.ble.trainer.deviceId !== undefined) {
        entries.push(["ble.trainer.deviceId", partial.ble.trainer.deviceId]);
      }
      if (partial.ble.trainer.deviceName !== undefined) {
        entries.push(["ble.trainer.deviceName", partial.ble.trainer.deviceName]);
      }
    }
    if (partial.ble.zwiftRide !== undefined) {
      if (partial.ble.zwiftRide.masterId !== undefined) {
        entries.push(["ble.zwiftRide.masterId", partial.ble.zwiftRide.masterId]);
      }
      if (partial.ble.zwiftRide.slaveId !== undefined) {
        entries.push(["ble.zwiftRide.slaveId", partial.ble.zwiftRide.slaveId]);
      }
    }
    if (partial.ble.hr !== undefined) {
      if (partial.ble.hr.deviceId !== undefined) {
        entries.push(["ble.hr.deviceId", partial.ble.hr.deviceId]);
      }
      if (partial.ble.hr.deviceName !== undefined) {
        entries.push(["ble.hr.deviceName", partial.ble.hr.deviceName]);
      }
    }
  }

  for (const [key, value] of entries) {
    setSetting(key, value);
  }

  return getAppSettings();
}
