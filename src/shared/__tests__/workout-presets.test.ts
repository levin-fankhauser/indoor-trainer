import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR_PROFILE } from "@shared/default-mappings";
import { computeTrainingZones, getZoneForPower } from "@shared/training-zones";
import {
  BUILTIN_PRESET_TEMPLATES,
  buildPresetWorkout,
  getDefaultBuiltinWorkouts,
  getTotalDurationSec,
  resolveBlockSlopeGrade,
} from "@shared/workout-presets";

describe("workout-presets", () => {
  it("exposes all 9 built-in presets with unique IDs", () => {
    const defaults = getDefaultBuiltinWorkouts();
    expect(defaults).toHaveLength(9);
    const ids = new Set(defaults.map((w) => w.id));
    expect(ids.size).toBe(9);
    expect(BUILTIN_PRESET_TEMPLATES.map((p) => p.id)).toEqual(
      defaults.map((w) => w.id),
    );
  });

  it("builds Radball-Match Fix with exact 2x7 min halves and 2 min halftime", () => {
    const built = buildPresetWorkout("builtin-match-fix", { warmupMin: 5 });
    expect(built).not.toBeNull();
    const blocks = built!.definition.blocks;
    const htIdx = blocks.findIndex((b) => b.id === "ht");
    expect(htIdx).toBeGreaterThan(0);
    expect(blocks[htIdx].durationSec).toBe(120);

    const h1Sec = blocks
      .slice(1, htIdx)
      .reduce((sum, b) => sum + b.durationSec, 0);
    const h2Sec = blocks
      .slice(htIdx + 1, blocks.length - 1)
      .reduce((sum, b) => sum + b.durationSec, 0);
    expect(h1Sec).toBe(420);
    expect(h2Sec).toBe(420);
  });

  it("builds Radball-Match Reactive with exact 2x7 min halves and commands", () => {
    const built = buildPresetWorkout("builtin-match-reactive", {
      sprintGradeOverride: 10,
    });
    expect(built).not.toBeNull();
    expect(built!.definition.reactive?.enabled).toBe(true);
    const commands = built!.definition.reactive!.commands;
    expect(commands.find((c) => c.id === "konter")?.gradePct).toBe(10);
    expect(commands.find((c) => c.id === "zweikampf")?.gradePct).toBe(11.5);

    const halves = built!.definition.blocks.filter((b) => b.reactiveAllowed);
    expect(halves).toHaveLength(2);
    expect(halves[0].durationSec).toBe(420);
    expect(halves[1].durationSec).toBe(420);
  });

  it("supports variable parameters for Zone 2, Sweetspot, Over-Under and Turnier", () => {
    const z2 = buildPresetWorkout("builtin-zone2", {
      durationMin: 90,
      intensityPct: 72,
    });
    expect(getTotalDurationSec(z2!.definition)).toBe(90 * 60);

    const ss = buildPresetWorkout("builtin-sweetspot", {
      variant: "3x10",
      intensityPct: 93,
    });
    const workBlocks = ss!.definition.blocks.filter((b) =>
      b.id.startsWith("ss-"),
    );
    expect(workBlocks.filter((b) => !b.id.includes("rest"))).toHaveLength(3);

    const ou = buildPresetWorkout("builtin-over-under", {
      blockCount: 3,
      cyclesPerBlock: 4,
    });
    const overBlocks = ou!.definition.blocks.filter((b) =>
      b.id.includes("-over"),
    );
    expect(overBlocks).toHaveLength(12);

    const turnier = buildPresetWorkout("builtin-turnier", {
      matchCount: 4,
      breakMin: 15,
      matchMode: "fix",
    });
    const breaks = turnier!.definition.blocks.filter((b) =>
      b.id.endsWith("-break"),
    );
    expect(breaks).toHaveLength(3);
    expect(breaks[0].durationSec).toBe(900);
  });

  it("resolves sprint gear grade from profile by default and allows block override", () => {
    const profileGrade = resolveBlockSlopeGrade(
      { id: "s1", label: "Sprint", durationSec: 7, mode: "slope", useSprintGear: true },
      DEFAULT_GEAR_PROFILE,
    );
    expect(profileGrade).toBe(
      DEFAULT_GEAR_PROFILE.grades[DEFAULT_GEAR_PROFILE.sprintGearIndex],
    );

    const overrideGrade = resolveBlockSlopeGrade(
      {
        id: "s2",
        label: "Sprint",
        durationSec: 7,
        mode: "slope",
        targetGradePct: 14,
      },
      DEFAULT_GEAR_PROFILE,
    );
    expect(overrideGrade).toBe(14);
  });

  it("tags only Match and Turnier presets with whistle markers", () => {
    const matchFix = buildPresetWorkout("builtin-match-fix", {})!.definition.blocks;
    expect(matchFix.filter((b) => b.whistle === "kickoff")).toHaveLength(2);
    expect(matchFix.filter((b) => b.whistle === "halftime")).toHaveLength(1);
    expect(matchFix.filter((b) => b.whistle === "fulltime")).toHaveLength(1);

    const matchReactive = buildPresetWorkout("builtin-match-reactive", {})!.definition.blocks;
    expect(matchReactive.filter((b) => b.whistle === "kickoff")).toHaveLength(2);
    expect(matchReactive.filter((b) => b.whistle === "halftime")).toHaveLength(1);
    expect(matchReactive.filter((b) => b.whistle === "fulltime")).toHaveLength(1);

    const turnierReactive = buildPresetWorkout("builtin-turnier", {
      matchCount: 3,
      matchMode: "reactive",
    })!.definition.blocks;
    expect(turnierReactive.filter((b) => b.whistle === "kickoff")).toHaveLength(6);
    expect(turnierReactive.filter((b) => b.whistle === "halftime")).toHaveLength(3);
    expect(turnierReactive.filter((b) => b.whistle === "fulltime")).toHaveLength(3);

    const turnierFix = buildPresetWorkout("builtin-turnier", {
      matchCount: 3,
      matchMode: "fix",
    })!.definition.blocks;
    expect(turnierFix.filter((b) => b.whistle === "kickoff")).toHaveLength(6);
    expect(turnierFix.filter((b) => b.whistle === "halftime")).toHaveLength(3);
    expect(turnierFix.filter((b) => b.whistle === "fulltime")).toHaveLength(3);

    for (const id of [
      "builtin-antritt",
      "builtin-zone2",
      "builtin-sweetspot",
      "builtin-over-under",
      "builtin-ftp-20min",
      "builtin-ftp-ramp",
    ]) {
      const blocks = buildPresetWorkout(id, {})!.definition.blocks;
      expect(blocks.some((b) => b.whistle !== undefined)).toBe(false);
    }
  });
});

describe("training-zones", () => {
  it("computes 7 training zones and maps power to correct zone", () => {
    const zones = computeTrainingZones(300);
    expect(zones).toHaveLength(7);
    expect(zones[0].maxWatts).toBe(165);
    expect(zones[3].minWatts).toBe(273);
    expect(zones[3].maxWatts).toBe(315);
    expect(getZoneForPower(150, 300).zone).toBe(1);
    expect(getZoneForPower(200, 300).zone).toBe(2);
    expect(getZoneForPower(300, 300).zone).toBe(4);
    expect(getZoneForPower(500, 300).zone).toBe(7);
  });
});
