import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONTROLLER_MAPPINGS,
  DEFAULT_GEAR_PROFILE,
  DEFAULT_SETTINGS,
} from "@shared/default-mappings";
import {
  ANALOG_LEVER_HYSTERESIS,
  SHORT_PRESS_MAX_MS,
  ZWIFT_RIDE_ALL_KNOWN_MASK,
  ZWIFT_RIDE_BUTTONS,
} from "@shared/protocol-constants";

describe("Zwift Ride protocol constants", () => {
  it("defines 16 unique single-bit button masks", () => {
    expect(ZWIFT_RIDE_BUTTONS).toHaveLength(16);

    const ids = new Set(ZWIFT_RIDE_BUTTONS.map((b) => b.id));
    expect(ids.size).toBe(16);

    let combined = 0;
    for (const btn of ZWIFT_RIDE_BUTTONS) {
      // Single bit check (power of two)
      expect(btn.mask > 0 && (btn.mask & (btn.mask - 1)) === 0).toBe(true);
      // Non-overlapping with previous masks
      expect(combined & btn.mask).toBe(0);
      combined |= btn.mask;
    }

    expect(combined).toBe(0xffff);
    expect(ZWIFT_RIDE_ALL_KNOWN_MASK).toBe(0xffff);
  });

  it("matches verified button bit positions for key buttons", () => {
    const byId = new Map(ZWIFT_RIDE_BUTTONS.map((b) => [b.id, b.mask]));
    expect(byId.get("LEFT")).toBe(0x00001);
    expect(byId.get("UP")).toBe(0x00002);
    expect(byId.get("RIGHT")).toBe(0x00004);
    expect(byId.get("DOWN")).toBe(0x00008);
    expect(byId.get("A")).toBe(0x00010);
    expect(byId.get("B")).toBe(0x00020);
    expect(byId.get("Y")).toBe(0x00040);
    expect(byId.get("Z")).toBe(0x00080);
    expect(byId.get("SHFT_UP_L")).toBe(0x00100);
    expect(byId.get("SHFT_DN_L")).toBe(0x00200);
    expect(byId.get("POWERUP_L")).toBe(0x00400);
    expect(byId.get("ONOFF_L")).toBe(0x00800);
    expect(byId.get("SHFT_UP_R")).toBe(0x01000);
    expect(byId.get("SHFT_DN_R")).toBe(0x02000);
    expect(byId.get("POWERUP_R")).toBe(0x04000);
    expect(byId.get("ONOFF_R")).toBe(0x08000);
  });

  it("uses expected hysteresis and short-press thresholds", () => {
    expect(ANALOG_LEVER_HYSTERESIS.ACTIVATE).toBe(40);
    expect(ANALOG_LEVER_HYSTERESIS.RELEASE).toBe(20);
    expect(SHORT_PRESS_MAX_MS).toBe(800);
  });
});

describe("Default controller mappings", () => {
  it("keeps POWERUP_L and POWERUP_R unmapped by default in both contexts", () => {
    const powerUpMappings = DEFAULT_CONTROLLER_MAPPINGS.filter(
      (m) => m.inputId === "POWERUP_L" || m.inputId === "POWERUP_R",
    );
    expect(powerUpMappings).toHaveLength(0);
  });

  it("has no duplicate (context, action, inputId) entries", () => {
    const keys = new Set(
      DEFAULT_CONTROLLER_MAPPINGS.map((m) => `${m.context}:${m.action}:${m.inputId}`),
    );
    expect(keys.size).toBe(DEFAULT_CONTROLLER_MAPPINGS.length);
  });

  it("maps core ride and menu actions per HANDOFF Section 7", () => {
    const ride = DEFAULT_CONTROLLER_MAPPINGS.filter((m) => m.context === "ride");
    const menu = DEFAULT_CONTROLLER_MAPPINGS.filter((m) => m.context === "menu");

    const rideActions = new Set(ride.map((m) => m.action));
    expect(rideActions).toEqual(
      new Set([
        "GEAR_UP",
        "GEAR_DOWN",
        "SPRINT_MACRO_TOGGLE",
        "ERG_OFFSET_UP",
        "ERG_OFFSET_DOWN",
        "SKIP_INTERVAL",
        "PREV_INTERVAL",
        "PAUSE_RESUME",
        "TOGGLE_HUD_MODE",
        "TOGGLE_ERG_SLOPE",
        "TOGGLE_MUTE",
        "MARK_LAP",
      ]),
    );

    const menuActions = new Set(menu.map((m) => m.action));
    expect(menuActions).toEqual(
      new Set([
        "MENU_UP",
        "MENU_DOWN",
        "MENU_LEFT",
        "MENU_RIGHT",
        "MENU_SELECT",
        "MENU_BACK",
        "PAUSE_RESUME",
        "MENU_SCROLL_UP",
        "MENU_SCROLL_DOWN",
      ]),
    );
  });
});

describe("Default gear profile and settings", () => {
  it("has strictly increasing grades and in-bounds recovery/sprint indices", () => {
    const { grades, recoveryGearIndex, sprintGearIndex } = DEFAULT_GEAR_PROFILE;
    expect(grades.length).toBeGreaterThanOrEqual(12);
    for (let i = 1; i < grades.length; i++) {
      expect(grades[i]).toBeGreaterThan(grades[i - 1]);
    }
    expect(recoveryGearIndex).toBeGreaterThanOrEqual(0);
    expect(recoveryGearIndex).toBeLessThan(grades.length);
    expect(sprintGearIndex).toBeGreaterThanOrEqual(0);
    expect(sprintGearIndex).toBeLessThan(grades.length);
    expect(sprintGearIndex).toBeGreaterThan(recoveryGearIndex);
    expect(DEFAULT_SETTINGS.activeGearProfileId).toBe(DEFAULT_GEAR_PROFILE.id);
    expect(DEFAULT_SETTINGS.preSwitchSec).toBe(2.5);
  });
});
