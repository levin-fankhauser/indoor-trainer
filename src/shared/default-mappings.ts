import type {
  AppAction,
  AppSettings,
  GearProfile,
  MappingContext,
  RideInputId,
} from "./types";

export const DEFAULT_GEAR_PROFILE: GearProfile = {
  id: "radball-default",
  name: "Radball Standard (14 Gänge)",
  grades: [-2.0, -1.0, 0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 11.5],
  recoveryGearIndex: 2,
  sprintGearIndex: 9,
};

export const DEFAULT_SETTINGS: AppSettings = {
  ftpWatts: 250,
  weightKg: 78,
  audioEnabled: true,
  speechEnabled: true,
  audioVolume: 80,
  preSwitchSec: 2.5,
  activeGearProfileId: DEFAULT_GEAR_PROFILE.id,
  ble: {
    trainer: { deviceId: null, deviceName: null },
    zwiftRide: { masterId: null, slaveId: null },
    hr: { deviceId: null, deviceName: null },
  },
};

export interface DefaultControllerMappingEntry {
  context: MappingContext;
  action: AppAction;
  inputId: RideInputId;
  enabled: boolean;
}

/**
 * Default mappings per HANDOFF.md Section 7.
 * Note: POWERUP_L and POWERUP_R remain intentionally unmapped by default.
 */
export const DEFAULT_CONTROLLER_MAPPINGS: readonly DefaultControllerMappingEntry[] = [
  // ride context
  { context: "ride", action: "GEAR_UP", inputId: "SHFT_UP_L", enabled: true },
  { context: "ride", action: "GEAR_UP", inputId: "SHFT_UP_R", enabled: true },
  { context: "ride", action: "GEAR_DOWN", inputId: "SHFT_DN_L", enabled: true },
  { context: "ride", action: "GEAR_DOWN", inputId: "SHFT_DN_R", enabled: true },
  { context: "ride", action: "SPRINT_MACRO_TOGGLE", inputId: "LEVER_L_NEG", enabled: true },
  { context: "ride", action: "SPRINT_MACRO_TOGGLE", inputId: "LEVER_L_POS", enabled: true },
  { context: "ride", action: "SPRINT_MACRO_TOGGLE", inputId: "LEVER_R_NEG", enabled: true },
  { context: "ride", action: "SPRINT_MACRO_TOGGLE", inputId: "LEVER_R_POS", enabled: true },
  { context: "ride", action: "ERG_OFFSET_UP", inputId: "UP", enabled: true },
  { context: "ride", action: "ERG_OFFSET_DOWN", inputId: "DOWN", enabled: true },
  { context: "ride", action: "SKIP_INTERVAL", inputId: "RIGHT", enabled: true },
  { context: "ride", action: "PREV_INTERVAL", inputId: "LEFT", enabled: true },
  { context: "ride", action: "PAUSE_RESUME", inputId: "ONOFF_L", enabled: true },
  { context: "ride", action: "PAUSE_RESUME", inputId: "ONOFF_R", enabled: true },
  { context: "ride", action: "TOGGLE_HUD_MODE", inputId: "A", enabled: true },
  { context: "ride", action: "TOGGLE_ERG_SLOPE", inputId: "B", enabled: true },
  { context: "ride", action: "TOGGLE_MUTE", inputId: "Y", enabled: true },
  { context: "ride", action: "MARK_LAP", inputId: "Z", enabled: true },

  // menu context
  { context: "menu", action: "MENU_UP", inputId: "UP", enabled: true },
  { context: "menu", action: "MENU_DOWN", inputId: "DOWN", enabled: true },
  { context: "menu", action: "MENU_LEFT", inputId: "LEFT", enabled: true },
  { context: "menu", action: "MENU_RIGHT", inputId: "RIGHT", enabled: true },
  { context: "menu", action: "MENU_SELECT", inputId: "A", enabled: true },
  { context: "menu", action: "MENU_BACK", inputId: "B", enabled: true },
  { context: "menu", action: "PAUSE_RESUME", inputId: "ONOFF_L", enabled: true },
  { context: "menu", action: "PAUSE_RESUME", inputId: "ONOFF_R", enabled: true },
  { context: "menu", action: "MENU_SCROLL_UP", inputId: "SHFT_UP_L", enabled: true },
  { context: "menu", action: "MENU_SCROLL_UP", inputId: "SHFT_UP_R", enabled: true },
  { context: "menu", action: "MENU_SCROLL_DOWN", inputId: "SHFT_DN_L", enabled: true },
  { context: "menu", action: "MENU_SCROLL_DOWN", inputId: "SHFT_DN_R", enabled: true },
] as const;

export const ACTION_LABELS: Record<AppAction, string> = {
  GEAR_UP: "Gang hoch (+1)",
  GEAR_DOWN: "Gang runter (−1)",
  SPRINT_MACRO_TOGGLE: "Sprint-Makro (Antritt ↔ Rollen)",
  ERG_OFFSET_UP: "ERG-Ziel +5 W",
  ERG_OFFSET_DOWN: "ERG-Ziel −5 W",
  SKIP_INTERVAL: "Intervall überspringen",
  PREV_INTERVAL: "Vorheriges Intervall",
  PAUSE_RESUME: "Pause / Fortsetzen (< 800 ms)",
  TOGGLE_HUD_MODE: "HUD-Modus wechseln",
  TOGGLE_ERG_SLOPE: "ERG ↔ Slope umschalten",
  TOGGLE_MUTE: "Audio stumm / an",
  MARK_LAP: "Runde / Sprint markieren",
  MENU_UP: "Fokus hoch",
  MENU_DOWN: "Fokus runter",
  MENU_LEFT: "Fokus links / Tab zurück",
  MENU_RIGHT: "Fokus rechts / Tab vor",
  MENU_SELECT: "Auswählen / Starten",
  MENU_BACK: "Zurück / Schliessen",
  MENU_SCROLL_UP: "Schnell hoch / Tab zurück",
  MENU_SCROLL_DOWN: "Schnell runter / Tab vor",
};

export const INPUT_LABELS: Record<RideInputId, string> = {
  LEFT: "Steuerkreuz ◀",
  UP: "Steuerkreuz ▲",
  RIGHT: "Steuerkreuz ▶",
  DOWN: "Steuerkreuz ▼",
  A: "Taste A",
  B: "Taste B",
  Y: "Taste Y",
  Z: "Taste Z",
  SHFT_UP_L: "Wippe ▲ (L)",
  SHFT_DN_L: "Wippe ▼ (L)",
  POWERUP_L: "PowerUp (L)",
  ONOFF_L: "Ein/Aus (L)",
  SHFT_UP_R: "Wippe ▲ (R)",
  SHFT_DN_R: "Wippe ▼ (R)",
  POWERUP_R: "PowerUp (R)",
  ONOFF_R: "Ein/Aus (R)",
  LEVER_L_NEG: "Hebel L (−)",
  LEVER_L_POS: "Hebel L (+)",
  LEVER_R_NEG: "Hebel R (−)",
  LEVER_R_POS: "Hebel R (+)",
};
