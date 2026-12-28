import { create } from "zustand";
import type {
  AppAction,
  AppSettings,
  ControllerMappingRecord,
  DbInfo,
  FtpHistoryRecord,
  FtpSource,
  GearProfile,
  MappingContext,
  RideInputId,
  SessionRecord,
  UpsertWorkoutInput,
  WindowNativeState,
  WorkoutCategory,
  WorkoutRecord,
} from "@shared/types";
import {
  BUILTIN_PRESET_TEMPLATES,
  getDefaultParamsForPreset,
  type PresetParams,
} from "@shared/workout-presets";

export type ActiveView = "hud" | "workouts" | "history" | "settings";
export type NavZone = "sidebar" | "content";
export type WorkoutFilterCategory = "all" | WorkoutCategory;

function buildInitialPresetParams(): Record<string, PresetParams> {
  const initial: Record<string, PresetParams> = {};
  for (const template of BUILTIN_PRESET_TEMPLATES) {
    initial[template.id] = getDefaultParamsForPreset(template);
  }
  return initial;
}

interface AppState {
  activeView: ActiveView;
  navZone: NavZone;
  selectedHistorySessionId: string | null;
  workoutFilter: WorkoutFilterCategory;
  selectedWorkoutId: string;
  presetParamsById: Record<string, PresetParams>;
  isFullScreen: boolean;
  isAlwaysOnTop: boolean;
  loading: boolean;
  error: string | null;
  dbInfo: DbInfo | null;
  settings: AppSettings | null;
  gearProfiles: GearProfile[];
  mappings: ControllerMappingRecord[];
  workouts: WorkoutRecord[];
  sessions: SessionRecord[];
  ftpHistory: FtpHistoryRecord[];

  setActiveView: (view: ActiveView) => void;
  setNavZone: (zone: NavZone) => void;
  setSelectedHistorySessionId: (id: string | null) => void;
  setWorkoutFilter: (filter: WorkoutFilterCategory) => void;
  setSelectedWorkoutId: (id: string) => void;
  setPresetParam: (
    presetId: string,
    key: string,
    value: string | number,
  ) => void;
  setWindowNativeState: (state: WindowNativeState) => void;
  hydrate: () => Promise<void>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  replaceActionMappings: (
    context: MappingContext,
    action: AppAction,
    inputIds: RideInputId[],
  ) => Promise<void>;
  resetMappings: (context?: MappingContext) => Promise<void>;
  upsertGearProfile: (profile: GearProfile) => Promise<void>;
  upsertWorkout: (input: UpsertWorkoutInput) => Promise<WorkoutRecord>;
  deleteWorkout: (id: string) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  refreshSessions: () => Promise<void>;
  refreshWorkouts: () => Promise<void>;
  addFtpEntry: (
    ftpWatts: number,
    source: FtpSource,
    sessionId?: string | null,
  ) => Promise<void>;
}

export const useAppStore = create<AppState>((set) => ({
  activeView: "hud",
  navZone: "content",
  selectedHistorySessionId: null,
  workoutFilter: "all",
  selectedWorkoutId: BUILTIN_PRESET_TEMPLATES[0].id,
  presetParamsById: buildInitialPresetParams(),
  isFullScreen: false,
  isAlwaysOnTop: false,
  loading: true,
  error: null,
  dbInfo: null,
  settings: null,
  gearProfiles: [],
  mappings: [],
  workouts: [],
  sessions: [],
  ftpHistory: [],

  setActiveView: (view) => set({ activeView: view }),
  setNavZone: (zone) => set({ navZone: zone }),
  setSelectedHistorySessionId: (id) => set({ selectedHistorySessionId: id }),
  setWorkoutFilter: (workoutFilter) => set({ workoutFilter }),
  setSelectedWorkoutId: (selectedWorkoutId) => set({ selectedWorkoutId }),
  setPresetParam: (presetId, key, value) =>
    set((s) => ({
      presetParamsById: {
        ...s.presetParamsById,
        [presetId]: {
          ...(s.presetParamsById[presetId] ?? {}),
          [key]: value,
        },
      },
    })),
  setWindowNativeState: (state) =>
    set({
      isFullScreen: state.isFullScreen,
      isAlwaysOnTop: state.isAlwaysOnTop,
    }),

  hydrate: async () => {
    set({ loading: true, error: null });
    try {
      const [dbInfo, settings, gearProfiles, mappings, workouts, sessions, ftpHistory] =
        await Promise.all([
          window.dbApi.getInfo(),
          window.dbApi.settings.getAll(),
          window.dbApi.gearProfiles.list(),
          window.dbApi.mappings.list(),
          window.dbApi.workouts.list(),
          window.dbApi.sessions.list(),
          window.dbApi.ftp.list(),
        ]);

      set({
        dbInfo,
        settings,
        gearProfiles,
        mappings,
        workouts,
        sessions,
        ftpHistory,
        loading: false,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message, loading: false });
    }
  },

  updateSettings: async (partial) => {
    try {
      const updated = await window.dbApi.settings.update(partial);
      set({ settings: updated, error: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message });
      throw err;
    }
  },

  replaceActionMappings: async (context, action, inputIds) => {
    try {
      await window.dbApi.mappings.replaceAction(context, action, inputIds);
      const allMappings = await window.dbApi.mappings.list();
      set({ mappings: allMappings, error: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message });
      throw err;
    }
  },

  resetMappings: async (context) => {
    try {
      await window.dbApi.mappings.reset(context);
      const allMappings = await window.dbApi.mappings.list();
      set({ mappings: allMappings, error: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message });
      throw err;
    }
  },

  upsertGearProfile: async (profile) => {
    try {
      await window.dbApi.gearProfiles.upsert(profile);
      const gearProfiles = await window.dbApi.gearProfiles.list();
      set({ gearProfiles, error: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message });
      throw err;
    }
  },

  upsertWorkout: async (input) => {
    try {
      const saved = await window.dbApi.workouts.upsert(input);
      const workouts = await window.dbApi.workouts.list();
      set({ workouts, error: null });
      return saved;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message });
      throw err;
    }
  },

  deleteWorkout: async (id) => {
    try {
      await window.dbApi.workouts.remove(id);
      const workouts = await window.dbApi.workouts.list();
      set({ workouts, error: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message });
      throw err;
    }
  },

  deleteSession: async (id) => {
    try {
      await window.dbApi.sessions.remove(id);
      const sessions = await window.dbApi.sessions.list();
      set((s) => ({
        sessions,
        selectedHistorySessionId:
          s.selectedHistorySessionId === id ? null : s.selectedHistorySessionId,
        error: null,
      }));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message });
      throw err;
    }
  },

  refreshSessions: async () => {
    try {
      const sessions = await window.dbApi.sessions.list();
      set({ sessions, error: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message });
    }
  },

  refreshWorkouts: async () => {
    try {
      const workouts = await window.dbApi.workouts.list();
      set({ workouts, error: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message });
    }
  },

  addFtpEntry: async (ftpWatts, source, sessionId = null) => {
    try {
      await window.dbApi.ftp.add({
        ftpWatts,
        source,
        sessionId,
        updateSettings: true,
      });
      const [ftpHistory, settings] = await Promise.all([
        window.dbApi.ftp.list(),
        window.dbApi.settings.getAll(),
      ]);
      set({ ftpHistory, settings, error: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message });
      throw err;
    }
  },
}));
