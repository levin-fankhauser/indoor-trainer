import { describe, expect, it } from "vitest";
import { DEFAULT_CONTROLLER_MAPPINGS } from "@shared/default-mappings";
import type { ControllerMappingRecord } from "@shared/types";
import { InputMapper, type MappedActionEvent } from "../input-mapper";

function buildDefaultRecords(): ControllerMappingRecord[] {
  return DEFAULT_CONTROLLER_MAPPINGS.map((m, i) => ({ id: i + 1, ...m }));
}

describe("InputMapper", () => {
  it("fires mapped actions on digital rising edge according to active context", () => {
    const events: MappedActionEvent[] = [];
    const mapper = new InputMapper({ onAction: (e) => events.push(e) });
    mapper.setMappings(buildDefaultRecords());

    mapper.setContext("ride");
    mapper.processRideState({ pressedIds: ["SHFT_UP_L"], analogButtons: [] });
    // Holding button must NOT re-fire
    mapper.processRideState({ pressedIds: ["SHFT_UP_L"], analogButtons: [] });
    expect(events).toEqual([
      { action: "GEAR_UP", inputId: "SHFT_UP_L", context: "ride" },
    ]);

    // Switching context while held must not re-fire
    mapper.setContext("menu");
    mapper.processRideState({ pressedIds: ["SHFT_UP_L"], analogButtons: [] });
    mapper.processRideState({ pressedIds: [], analogButtons: [] });
    mapper.processRideState({ pressedIds: ["A"], analogButtons: [] });
    expect(events[1]).toEqual({
      action: "MENU_SELECT",
      inputId: "A",
      context: "menu",
    });
  });

  it("triggers PAUSE_RESUME only on short press (< 800 ms) for ONOFF_L / ONOFF_R", () => {
    let clock = 1000;
    const events: MappedActionEvent[] = [];
    const mapper = new InputMapper({
      now: () => clock,
      onAction: (e) => events.push(e),
    });
    mapper.setMappings(buildDefaultRecords());
    mapper.setContext("ride");

    // Long press (900 ms) => ignored
    mapper.processRideState({ pressedIds: ["ONOFF_L"], analogButtons: [] });
    clock += 900;
    mapper.processRideState({ pressedIds: [], analogButtons: [] });
    expect(events).toHaveLength(0);

    // Short press (300 ms) => triggers on release
    mapper.processRideState({ pressedIds: ["ONOFF_R"], analogButtons: [] });
    clock += 300;
    expect(events).toHaveLength(0);
    mapper.processRideState({ pressedIds: [], analogButtons: [] });
    expect(events).toEqual([
      { action: "PAUSE_RESUME", inputId: "ONOFF_R", context: "ride" },
    ]);
  });

  it("applies analog hysteresis (±40 activate, ±20 release) and handles direct polarity flip", () => {
    const events: MappedActionEvent[] = [];
    const mapper = new InputMapper({ onAction: (e) => events.push(e) });
    mapper.setMappings(buildDefaultRecords());
    mapper.setContext("ride");

    // Below activate threshold
    mapper.processRideState({
      pressedIds: [],
      analogButtons: [{ location: 0, analogValue: 35 }],
    });
    expect(events).toHaveLength(0);

    // Cross +40 => fires once
    mapper.processRideState({
      pressedIds: [],
      analogButtons: [{ location: 0, analogValue: 45 }],
    });
    // Still above release threshold (20) => no re-trigger
    mapper.processRideState({
      pressedIds: [],
      analogButtons: [{ location: 0, analogValue: 25 }],
    });
    mapper.processRideState({
      pressedIds: [],
      analogButtons: [{ location: 0, analogValue: 80 }],
    });
    expect(events).toHaveLength(1);
    expect(events[0].inputId).toBe("LEVER_L_POS");

    // Direct flip to -45 => fires LEVER_L_NEG
    mapper.processRideState({
      pressedIds: [],
      analogButtons: [{ location: 0, analogValue: -45 }],
    });
    expect(events).toHaveLength(2);
    expect(events[1].inputId).toBe("LEVER_L_NEG");

    // Return to neutral (<= 20 magnitude) then press again
    mapper.processRideState({
      pressedIds: [],
      analogButtons: [{ location: 0, analogValue: -10 }],
    });
    mapper.processRideState({
      pressedIds: [],
      analogButtons: [{ location: 0, analogValue: -50 }],
    });
    expect(events).toHaveLength(3);
  });

  it("captures input in Learn mode and suppresses ONOFF release action", () => {
    let clock = 0;
    const events: MappedActionEvent[] = [];
    const learned: string[] = [];
    const mapper = new InputMapper({
      now: () => clock,
      onAction: (e) => events.push(e),
    });
    mapper.setMappings(buildDefaultRecords());
    mapper.setContext("ride");

    mapper.startLearn((inputId) => learned.push(inputId));
    mapper.processRideState({ pressedIds: ["ONOFF_L"], analogButtons: [] });
    clock += 100;
    mapper.processRideState({ pressedIds: [], analogButtons: [] });

    expect(learned).toEqual(["ONOFF_L"]);
    expect(events).toHaveLength(0);
    expect(mapper.isLearning()).toBe(false);
  });
});
