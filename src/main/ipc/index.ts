import { ipcMain } from "electron";
import { IPC_CHANNELS } from "@shared/ipc-channels";
import type {
  AddFtpEntryInput,
  AppAction,
  AppSettings,
  CreateSessionInput,
  FinishSessionInput,
  GearProfile,
  MappingContext,
  RideInputId,
  SessionSampleInput,
  UpsertWorkoutInput,
} from "@shared/types";
import { getDbInfo } from "../db/client";
import { addFtpEntry, getLatestFtp, listFtpHistory } from "../db/repositories/ftp-repo";
import {
  deleteGearProfile,
  getGearProfile,
  listGearProfiles,
  upsertGearProfile,
} from "../db/repositories/gear-profiles-repo";
import {
  listMappings,
  replaceActionMappings,
  resetMappingsToDefault,
  setMappingEnabled,
} from "../db/repositories/mappings-repo";
import {
  createSession,
  deleteSession,
  finishSession,
  getSession,
  getSessionSamples,
  insertSessionSamples,
  listSessions,
} from "../db/repositories/sessions-repo";
import { getAppSettings, updateAppSettings } from "../db/repositories/settings-repo";
import {
  deleteWorkout,
  getWorkout,
  listWorkouts,
  upsertWorkout,
} from "../db/repositories/workouts-repo";

function assertContext(value: unknown): asserts value is MappingContext {
  if (value !== "ride" && value !== "menu") {
    throw new Error(`Invalid mapping context: ${String(value)}`);
  }
}

function assertNonEmptyString(value: unknown, field: string): asserts value is string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Field "${field}" must be a non-empty string.`);
  }
}

function assertObject(value: unknown, field: string): asserts value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Field "${field}" must be an object.`);
  }
}

let registered = false;

export function registerDbIpcHandlers(): void {
  if (registered) return;
  registered = true;

  ipcMain.handle(IPC_CHANNELS.DB_GET_INFO, () => getDbInfo());

  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET_ALL, () => getAppSettings());
  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, (_event, partial: unknown) => {
    assertObject(partial, "partial");
    return updateAppSettings(partial as Partial<AppSettings>);
  });

  ipcMain.handle(IPC_CHANNELS.MAPPINGS_LIST, (_event, context?: unknown) => {
    if (context !== undefined) {
      assertContext(context);
    }
    return listMappings(context as MappingContext | undefined);
  });
  ipcMain.handle(
    IPC_CHANNELS.MAPPINGS_REPLACE_ACTION,
    (_event, context: unknown, action: unknown, inputIds: unknown) => {
      assertContext(context);
      assertNonEmptyString(action, "action");
      if (!Array.isArray(inputIds)) {
        throw new Error('Field "inputIds" must be an array.');
      }
      return replaceActionMappings(
        context,
        action as AppAction,
        inputIds as RideInputId[],
      );
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.MAPPINGS_SET_ENABLED,
    (_event, id: unknown, enabled: unknown) => {
      if (typeof id !== "number" || !Number.isFinite(id)) {
        throw new Error('Field "id" must be a number.');
      }
      return setMappingEnabled(id, Boolean(enabled));
    },
  );
  ipcMain.handle(IPC_CHANNELS.MAPPINGS_RESET, (_event, context?: unknown) => {
    if (context !== undefined) {
      assertContext(context);
    }
    return resetMappingsToDefault(context as MappingContext | undefined);
  });

  ipcMain.handle(IPC_CHANNELS.GEAR_PROFILES_LIST, () => listGearProfiles());
  ipcMain.handle(IPC_CHANNELS.GEAR_PROFILES_GET, (_event, id: unknown) => {
    assertNonEmptyString(id, "id");
    return getGearProfile(id);
  });
  ipcMain.handle(IPC_CHANNELS.GEAR_PROFILES_UPSERT, (_event, profile: unknown) => {
    assertObject(profile, "profile");
    assertNonEmptyString(profile.id, "profile.id");
    assertNonEmptyString(profile.name, "profile.name");
    if (!Array.isArray(profile.grades) || profile.grades.length === 0) {
      throw new Error('Field "profile.grades" must be a non-empty array.');
    }
    return upsertGearProfile(profile as unknown as GearProfile);
  });
  ipcMain.handle(IPC_CHANNELS.GEAR_PROFILES_DELETE, (_event, id: unknown) => {
    assertNonEmptyString(id, "id");
    return deleteGearProfile(id);
  });

  ipcMain.handle(IPC_CHANNELS.WORKOUTS_LIST, () => listWorkouts());
  ipcMain.handle(IPC_CHANNELS.WORKOUTS_GET, (_event, id: unknown) => {
    assertNonEmptyString(id, "id");
    return getWorkout(id);
  });
  ipcMain.handle(IPC_CHANNELS.WORKOUTS_UPSERT, (_event, input: unknown) => {
    assertObject(input, "input");
    assertNonEmptyString(input.id, "input.id");
    assertNonEmptyString(input.name, "input.name");
    assertNonEmptyString(input.category, "input.category");
    assertNonEmptyString(input.source, "input.source");
    assertObject(input.definition, "input.definition");
    return upsertWorkout(input as unknown as UpsertWorkoutInput);
  });
  ipcMain.handle(IPC_CHANNELS.WORKOUTS_DELETE, (_event, id: unknown) => {
    assertNonEmptyString(id, "id");
    return deleteWorkout(id);
  });

  ipcMain.handle(IPC_CHANNELS.SESSIONS_LIST, () => listSessions());
  ipcMain.handle(IPC_CHANNELS.SESSIONS_GET, (_event, id: unknown) => {
    assertNonEmptyString(id, "id");
    return getSession(id);
  });
  ipcMain.handle(IPC_CHANNELS.SESSIONS_CREATE, (_event, input: unknown) => {
    assertObject(input, "input");
    assertNonEmptyString(input.id, "input.id");
    assertNonEmptyString(input.title, "input.title");
    return createSession(input as unknown as CreateSessionInput);
  });
  ipcMain.handle(
    IPC_CHANNELS.SESSIONS_FINISH,
    (_event, id: unknown, input: unknown) => {
      assertNonEmptyString(id, "id");
      assertObject(input, "input");
      return finishSession(id, input as unknown as FinishSessionInput);
    },
  );
  ipcMain.handle(IPC_CHANNELS.SESSIONS_DELETE, (_event, id: unknown) => {
    assertNonEmptyString(id, "id");
    return deleteSession(id);
  });
  ipcMain.handle(
    IPC_CHANNELS.SESSIONS_INSERT_SAMPLES,
    (_event, sessionId: unknown, samples: unknown) => {
      assertNonEmptyString(sessionId, "sessionId");
      if (!Array.isArray(samples)) {
        throw new Error('Field "samples" must be an array.');
      }
      return insertSessionSamples(sessionId, samples as SessionSampleInput[]);
    },
  );
  ipcMain.handle(IPC_CHANNELS.SESSIONS_GET_SAMPLES, (_event, sessionId: unknown) => {
    assertNonEmptyString(sessionId, "sessionId");
    return getSessionSamples(sessionId);
  });

  ipcMain.handle(IPC_CHANNELS.FTP_LIST, () => listFtpHistory());
  ipcMain.handle(IPC_CHANNELS.FTP_LATEST, () => getLatestFtp());
  ipcMain.handle(IPC_CHANNELS.FTP_ADD, (_event, input: unknown) => {
    assertObject(input, "input");
    if (typeof input.ftpWatts !== "number" || !Number.isFinite(input.ftpWatts)) {
      throw new Error('Field "input.ftpWatts" must be a finite number.');
    }
    assertNonEmptyString(input.source, "input.source");
    return addFtpEntry(input as unknown as AddFtpEntryInput);
  });
}
