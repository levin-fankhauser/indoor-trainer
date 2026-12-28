import { create } from "zustand";
import { DEFAULT_GEAR_PROFILE } from "@shared/default-mappings";
import type {
  AppAction,
  BleDeviceInfo,
  DigitalButtonId,
  MappingContext,
} from "@shared/types";
import type {
  BleConnectionState,
  BleLogLevel,
  FtmsCapabilities,
} from "../ble/ftms-client";
import type { ZwiftRideRole } from "../ble/zwift-ride-client";
import type { VirtualShifterState } from "../engine/virtual-shifter";

export type BlePickerTarget = "trainer" | "ride" | "hr";

export interface BleDeviceSlotState {
  status: BleConnectionState;
  deviceId: string | null;
  deviceName: string | null;
  error: string | null;
}

export interface BleLogEntry {
  id: number;
  ts: string;
  level: BleLogLevel;
  message: string;
}

export interface BlePickerState {
  active: boolean;
  visible: boolean;
  target: BlePickerTarget | null;
  title: string;
  hint: string;
  devices: BleDeviceInfo[];
  autoConnecting: boolean;
}

export interface ActionFeedback {
  label: string;
  inputLabel: string;
  timestamp: number;
}

const MAX_LOG_ENTRIES = 150;
let nextLogId = 1;

const INITIAL_SLOT: BleDeviceSlotState = {
  status: "disconnected",
  deviceId: null,
  deviceName: null,
  error: null,
};

const INITIAL_PICKER: BlePickerState = {
  active: false,
  visible: false,
  target: null,
  title: "",
  hint: "",
  devices: [],
  autoConnecting: false,
};

const INITIAL_SHIFTER: VirtualShifterState = {
  profile: DEFAULT_GEAR_PROFILE,
  mode: "slope",
  gearIndex: DEFAULT_GEAR_PROFILE.recoveryGearIndex,
  gradePercent:
    DEFAULT_GEAR_PROFILE.grades[DEFAULT_GEAR_PROFILE.recoveryGearIndex] ?? 0,
  sprintMacroActive: false,
  ergTargetWatts: 163,
};

interface BleState {
  trainer: BleDeviceSlotState;
  ride: BleDeviceSlotState;
  hr: BleDeviceSlotState;

  capabilities: FtmsCapabilities;

  powerWatts: number | null;
  cadenceRpm: number | null;
  torqueNm: number | null;
  speedKmh: number | null;
  resistanceLevel: number | null;
  ftmsHrBpm: number | null;

  hrBpm: number | null;
  hrSource: "hrs" | "ftms" | null;
  hrBatteryPct: number | null;

  rideRole: ZwiftRideRole | null;
  rideHandshake: boolean;
  rideBatteryPct: number | null;
  rideIdleCount: number;
  rideFirmwareLocked: boolean;
  ridePressedIds: DigitalButtonId[];
  rideAnalogLeft: number;
  rideAnalogRight: number;
  slaveBanner: {
    visible: boolean;
    switchCandidateId: string | null;
  };

  picker: BlePickerState;
  shifter: VirtualShifterState;
  lastActionFeedback: ActionFeedback | null;
  hudCompact: boolean;
  pauseOverlayOpen: boolean;
  pauseOverlayIntent: "pause" | "finish";
  lapCount: number;
  learnTarget: { context: MappingContext; action: AppAction } | null;
  learnMessage: string | null;
  logs: BleLogEntry[];

  setTrainerSlot: (partial: Partial<BleDeviceSlotState>) => void;
  setRideSlot: (partial: Partial<BleDeviceSlotState>) => void;
  setHrSlot: (partial: Partial<BleDeviceSlotState>) => void;
  setCapabilities: (capabilities: FtmsCapabilities) => void;
  setTrainerMetrics: (metrics: {
    powerWatts: number | null;
    cadenceRpm: number | null;
    torqueNm: number;
    speedKmh: number | null;
    resistanceLevel: number | null;
    heartRateBpm: number | null;
  }) => void;
  resetTrainerMetrics: () => void;
  setHrsMeasurement: (bpm: number) => void;
  setHrBattery: (pct: number | null) => void;
  resetHrMetrics: () => void;
  setRideStateSnapshot: (snapshot: {
    pressedIds: DigitalButtonId[];
    analogLeft: number;
    analogRight: number;
  }) => void;
  setRideMeta: (
    partial: Partial<
      Pick<
        BleState,
        | "rideRole"
        | "rideHandshake"
        | "rideBatteryPct"
        | "rideIdleCount"
        | "rideFirmwareLocked"
        | "slaveBanner"
      >
    >,
  ) => void;
  resetRideState: () => void;
  setPicker: (partial: Partial<BlePickerState>) => void;
  resetPicker: () => void;
  setShifter: (shifter: VirtualShifterState) => void;
  setLastActionFeedback: (feedback: ActionFeedback | null) => void;
  toggleHudCompact: () => void;
  setHudCompact: (compact: boolean) => void;
  setPauseOverlayOpen: (open: boolean, intent?: "pause" | "finish") => void;
  setPauseOverlayIntent: (intent: "pause" | "finish") => void;
  incrementLapCount: () => void;
  setLearnTarget: (target: { context: MappingContext; action: AppAction } | null) => void;
  setLearnMessage: (message: string | null) => void;
  appendLog: (level: BleLogLevel, message: string) => void;
  clearLogs: () => void;
}

export const useBleStore = create<BleState>((set) => ({
  trainer: { ...INITIAL_SLOT },
  ride: { ...INITIAL_SLOT },
  hr: { ...INITIAL_SLOT },

  capabilities: { resistanceRange: null, powerRange: null },

  powerWatts: null,
  cadenceRpm: null,
  torqueNm: null,
  speedKmh: null,
  resistanceLevel: null,
  ftmsHrBpm: null,

  hrBpm: null,
  hrSource: null,
  hrBatteryPct: null,

  rideRole: null,
  rideHandshake: false,
  rideBatteryPct: null,
  rideIdleCount: 0,
  rideFirmwareLocked: false,
  ridePressedIds: [],
  rideAnalogLeft: 0,
  rideAnalogRight: 0,
  slaveBanner: { visible: false, switchCandidateId: null },

  picker: { ...INITIAL_PICKER },
  shifter: { ...INITIAL_SHIFTER },
  lastActionFeedback: null,
  hudCompact: false,
  pauseOverlayOpen: false,
  pauseOverlayIntent: "pause",
  lapCount: 0,
  learnTarget: null,
  learnMessage: null,
  logs: [],

  setTrainerSlot: (partial) =>
    set((s) => ({ trainer: { ...s.trainer, ...partial } })),
  setRideSlot: (partial) => set((s) => ({ ride: { ...s.ride, ...partial } })),
  setHrSlot: (partial) => set((s) => ({ hr: { ...s.hr, ...partial } })),

  setCapabilities: (capabilities) => set({ capabilities }),

  setTrainerMetrics: (metrics) =>
    set((s) => {
      const hasDedicatedHrs = s.hr.status === "connected";
      const nextHr =
        !hasDedicatedHrs &&
        metrics.heartRateBpm !== null &&
        metrics.heartRateBpm > 0
          ? { hrBpm: metrics.heartRateBpm, hrSource: "ftms" as const }
          : !hasDedicatedHrs && s.hrSource === "ftms" && metrics.heartRateBpm === 0
            ? { hrBpm: null, hrSource: null }
            : {};

      return {
        powerWatts: metrics.powerWatts,
        cadenceRpm: metrics.cadenceRpm,
        torqueNm:
          metrics.powerWatts !== null && metrics.cadenceRpm !== null
            ? metrics.torqueNm
            : null,
        speedKmh: metrics.speedKmh,
        resistanceLevel: metrics.resistanceLevel,
        ftmsHrBpm: metrics.heartRateBpm,
        ...nextHr,
      };
    }),

  resetTrainerMetrics: () =>
    set((s) => ({
      powerWatts: null,
      cadenceRpm: null,
      torqueNm: null,
      speedKmh: null,
      resistanceLevel: null,
      ftmsHrBpm: null,
      hrBpm: s.hrSource === "ftms" ? null : s.hrBpm,
      hrSource: s.hrSource === "ftms" ? null : s.hrSource,
    })),

  setHrsMeasurement: (bpm) => set({ hrBpm: bpm, hrSource: "hrs" }),
  setHrBattery: (pct) => set({ hrBatteryPct: pct }),

  resetHrMetrics: () =>
    set((s) => {
      if (s.ftmsHrBpm !== null && s.ftmsHrBpm > 0) {
        return {
          hrBpm: s.ftmsHrBpm,
          hrSource: "ftms",
          hrBatteryPct: null,
        };
      }
      return { hrBpm: null, hrSource: null, hrBatteryPct: null };
    }),

  setRideStateSnapshot: (snapshot) =>
    set({
      ridePressedIds: snapshot.pressedIds,
      rideAnalogLeft: snapshot.analogLeft,
      rideAnalogRight: snapshot.analogRight,
    }),

  setRideMeta: (partial) => set(partial),

  resetRideState: () =>
    set({
      rideRole: null,
      rideHandshake: false,
      rideBatteryPct: null,
      rideIdleCount: 0,
      rideFirmwareLocked: false,
      ridePressedIds: [],
      rideAnalogLeft: 0,
      rideAnalogRight: 0,
      slaveBanner: { visible: false, switchCandidateId: null },
    }),

  setPicker: (partial) =>
    set((s) => ({ picker: { ...s.picker, ...partial } })),

  resetPicker: () => set({ picker: { ...INITIAL_PICKER } }),

  setShifter: (shifter) => set({ shifter }),
  setLastActionFeedback: (feedback) => set({ lastActionFeedback: feedback }),
  toggleHudCompact: () => set((s) => ({ hudCompact: !s.hudCompact })),
  setHudCompact: (compact) => set({ hudCompact: compact }),
  setPauseOverlayOpen: (open, intent) =>
    set({
      pauseOverlayOpen: open,
      pauseOverlayIntent: open ? (intent ?? "pause") : "pause",
    }),
  setPauseOverlayIntent: (pauseOverlayIntent) => set({ pauseOverlayIntent }),
  incrementLapCount: () => set((s) => ({ lapCount: s.lapCount + 1 })),
  setLearnTarget: (target) => set({ learnTarget: target }),
  setLearnMessage: (message) => set({ learnMessage: message }),

  appendLog: (level, message) =>
    set((s) => {
      const entry: BleLogEntry = {
        id: nextLogId++,
        ts: new Date().toTimeString().slice(0, 8),
        level,
        message,
      };
      const next = [...s.logs, entry];
      return {
        logs: next.length > MAX_LOG_ENTRIES ? next.slice(-MAX_LOG_ENTRIES) : next,
      };
    }),

  clearLogs: () => set({ logs: [] }),
}));
