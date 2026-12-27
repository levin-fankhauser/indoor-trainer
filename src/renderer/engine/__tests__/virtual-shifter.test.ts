import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR_PROFILE } from "@shared/default-mappings";
import { VirtualShifter } from "../virtual-shifter";

describe("VirtualShifter", () => {
  it("initializes at recovery gear in slope mode", () => {
    const shifter = new VirtualShifter(DEFAULT_GEAR_PROFILE, 260);
    const state = shifter.getState();
    expect(state.mode).toBe("slope");
    expect(state.gearIndex).toBe(DEFAULT_GEAR_PROFILE.recoveryGearIndex);
    expect(state.sprintMacroActive).toBe(false);
    expect(state.ergTargetWatts).toBe(169);
  });

  it("clamps shiftUp and shiftDown within profile bounds", () => {
    const shifter = new VirtualShifter(DEFAULT_GEAR_PROFILE, 250);
    for (let i = 0; i < 30; i += 1) shifter.shiftDown();
    expect(shifter.getState().gearIndex).toBe(0);

    for (let i = 0; i < 30; i += 1) shifter.shiftUp();
    expect(shifter.getState().gearIndex).toBe(
      DEFAULT_GEAR_PROFILE.grades.length - 1,
    );
  });

  it("toggles sprint macro between sprintGearIndex and recoveryGearIndex", () => {
    const shifter = new VirtualShifter(DEFAULT_GEAR_PROFILE, 250);
    shifter.setMode("erg");

    const sprint = shifter.toggleSprintMacro();
    expect(sprint.mode).toBe("slope");
    expect(sprint.sprintMacroActive).toBe(true);
    expect(sprint.gearIndex).toBe(DEFAULT_GEAR_PROFILE.sprintGearIndex);

    const recovery = shifter.toggleSprintMacro();
    expect(recovery.sprintMacroActive).toBe(false);
    expect(recovery.gearIndex).toBe(DEFAULT_GEAR_PROFILE.recoveryGearIndex);
  });

  it("clamps ERG watts and toggles modes", () => {
    const shifter = new VirtualShifter(DEFAULT_GEAR_PROFILE, 250);
    expect(shifter.toggleMode().mode).toBe("erg");

    shifter.setErgWatts(20);
    expect(shifter.getState().ergTargetWatts).toBe(50);

    shifter.adjustErgWatts(5);
    expect(shifter.getState().ergTargetWatts).toBe(55);

    shifter.setErgWatts(3000);
    expect(shifter.getState().ergTargetWatts).toBe(1500);
  });

  it("updates profile safely when gear count shrinks", () => {
    const shifter = new VirtualShifter(DEFAULT_GEAR_PROFILE, 250);
    shifter.setGearIndex(13);
    const updated = shifter.setProfile({
      id: "compact",
      name: "Compact",
      grades: [0, 5, 10],
      recoveryGearIndex: 0,
      sprintGearIndex: 2,
    });
    expect(updated.gearIndex).toBe(2);
    expect(updated.gradePercent).toBe(10);
    expect(updated.sprintMacroActive).toBe(true);
  });

  it("sets custom slope grade and snaps back to gear profile on shift", () => {
    const shifter = new VirtualShifter(DEFAULT_GEAR_PROFILE, 250);
    shifter.setMode("erg");

    const sprintGrade =
      DEFAULT_GEAR_PROFILE.grades[DEFAULT_GEAR_PROFILE.sprintGearIndex];
    const exact = shifter.setSlopeGrade(sprintGrade);
    expect(exact.mode).toBe("slope");
    expect(exact.gearIndex).toBe(DEFAULT_GEAR_PROFILE.sprintGearIndex);
    expect(exact.gradePercent).toBe(sprintGrade);
    expect(exact.sprintMacroActive).toBe(true);

    const custom = shifter.setSlopeGrade(6.5, false);
    expect(custom.mode).toBe("slope");
    expect(custom.gradePercent).toBe(6.5);
    expect(custom.sprintMacroActive).toBe(false);

    const shifted = shifter.shiftUp();
    expect(shifted.gradePercent).toBe(
      DEFAULT_GEAR_PROFILE.grades[DEFAULT_GEAR_PROFILE.sprintGearIndex + 1],
    );
  });
});
