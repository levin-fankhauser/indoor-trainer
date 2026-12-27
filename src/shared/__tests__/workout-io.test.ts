import { describe, expect, it } from "vitest";
import {
  parseJsonWorkout,
  parseMrcErgWorkout,
  parseWorkoutFile,
  parseZwoWorkout,
  serializeWorkoutToJson,
  serializeWorkoutToZwo,
} from "../workout-io";

describe("workout-io", () => {
  it("parses a Zwift .zwo workout with warmup, steady state, intervals, free ride, cooldown, and textevents", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<workout_file>
  <name>Radball &amp; Sweetspot</name>
  <description>Test &quot;ZWO&quot; import</description>
  <workout>
    <Warmup Duration="300" PowerLow="0.45" PowerHigh="0.75">
      <textevent timeoffset="10" message="Locker einrollen &amp; atmen"/>
    </Warmup>
    <SteadyState Duration="180" Power="0.90" Cadence="85"/>
    <IntervalsT Repeat="2" OnDuration="30" OffDuration="60" OnPower="1.25" OffPower="0.50" Cadence="95" CadenceResting="70"/>
    <FreeRide Duration="120"/>
    <MaxEffort Duration="8"/>
    <Cooldown Duration="180" PowerLow="0.65" PowerHigh="0.40"/>
  </workout>
</workout_file>`;

    const result = parseZwoWorkout(xml, "fallback.zwo");
    expect(result.name).toBe("Radball & Sweetspot");
    expect(result.definition.description).toBe('Test "ZWO" import');
    expect(result.source).toBe("zwo");
    expect(result.category).toBe("radball");

    const blocks = result.definition.blocks;
    // Warmup (~6 steps) + Steady (1) + 2x2 Intervals (4) + FreeRide (1) + MaxEffort (1) + Cooldown (~4 steps)
    expect(blocks[0].label).toContain("Warm-up");
    expect(blocks[0].cueText).toBe("Locker einrollen & atmen");
    expect(blocks[0].targetFtpPct).toBe(45);

    const steady = blocks.find((b) => b.label === "Steady State");
    expect(steady?.targetFtpPct).toBe(90);
    expect(steady?.cadenceTargetRpm).toBe(85);

    const intervalOn = blocks.find((b) => b.label === "Intervall 1/2");
    expect(intervalOn?.durationSec).toBe(30);
    expect(intervalOn?.targetFtpPct).toBe(125);
    expect(intervalOn?.cadenceTargetRpm).toBe(95);

    const freeRide = blocks.find((b) => b.label === "Freies Fahren");
    expect(freeRide?.mode).toBe("slope");
    expect(freeRide?.targetGradePct).toBe(0);

    const maxEffort = blocks.find((b) => b.label === "Maximalantritt");
    expect(maxEffort?.isSprint).toBe(true);
    expect(maxEffort?.useSprintGear).toBe(true);

    const totalSec = blocks.reduce((sum, b) => sum + b.durationSec, 0);
    expect(totalSec).toBe(300 + 180 + 180 + 120 + 8 + 180);
  });

  it("parses .mrc files with percent values, vertical transitions, and ramps", () => {
    const mrc = `[COURSE HEADER]
VERSION = 2
UNITS = ENGLISH
DESCRIPTION = Over-Under Block
FILE NAME = Test MRC
MINUTES PERCENT
[END COURSE HEADER]
[COURSE DATA]
0.00 50
5.00 80
5.00 95
7.00 95
7.00 110
8.00 110
[END COURSE DATA]`;

    const result = parseMrcErgWorkout(mrc, "mrc", "fallback.mrc");
    expect(result.name).toBe("Test MRC");
    expect(result.source).toBe("mrc");
    expect(result.definition.description).toBe("Over-Under Block");
    expect(result.warnings).toHaveLength(0);

    const totalSec = result.definition.blocks.reduce((s, b) => s + b.durationSec, 0);
    expect(totalSec).toBe(8 * 60);
    expect(result.definition.blocks[0].targetFtpPct).toBe(50);
    expect(result.definition.blocks.at(-1)?.targetFtpPct).toBe(110);
  });

  it("parses .erg files with absolute watts", () => {
    const erg = `[COURSE HEADER]
VERSION = 2
DESCRIPTION = Watt-Block
FILE NAME = Test ERG
MINUTES WATTS
[END COURSE HEADER]
[COURSE DATA]
0.00 150
3.00 150
3.00 280
5.00 280
[END COURSE DATA]`;

    const result = parseMrcErgWorkout(erg, "erg", "fallback.erg");
    expect(result.source).toBe("erg");
    expect(result.definition.blocks).toHaveLength(2);
    expect(result.definition.blocks[0].targetWatts).toBe(150);
    expect(result.definition.blocks[0].targetFtpPct).toBeUndefined();
    expect(result.definition.blocks[1].targetWatts).toBe(280);
  });

  it("serializes and re-parses JSON workouts cleanly", () => {
    const json = serializeWorkoutToJson({
      name: "Mein Antritt",
      category: "radball",
      definition: {
        description: "Kurze Beschreibung",
        blocks: [
          {
            id: "b1",
            label: "Warm-up",
            durationSec: 300,
            mode: "erg",
            targetFtpPct: 55,
          },
          {
            id: "b2",
            label: "Sprint",
            durationSec: 10,
            mode: "slope",
            isSprint: true,
            useSprintGear: true,
            cueText: "Vollgas!",
          },
        ],
      },
    });

    const parsed = parseJsonWorkout(json, "test.json");
    expect(parsed.name).toBe("Mein Antritt");
    expect(parsed.category).toBe("radball");
    expect(parsed.definition.blocks).toHaveLength(2);
    expect(parsed.definition.blocks[1].isSprint).toBe(true);
    expect(parsed.definition.blocks[1].cueText).toBe("Vollgas!");
  });

  it("serializes and re-parses .zwo workouts with escaping, fixed watts, cadence, cues, and slope blocks", () => {
    const zwo = serializeWorkoutToZwo(
      {
        name: 'Sweetspot & "Sprint" <Test>',
        category: "radball",
        definition: {
          description: "A & B 'Check'",
          blocks: [
            {
              id: "e1",
              label: "ERG %",
              durationSec: 300,
              mode: "erg",
              targetFtpPct: 90,
              cadenceTargetRpm: 88,
              cueText: "Konstant & ruhig",
            },
            {
              id: "e2",
              label: "ERG W",
              durationSec: 120,
              mode: "erg",
              targetWatts: 250,
            },
            {
              id: "s1",
              label: "All-Out",
              durationSec: 10,
              mode: "slope",
              isSprint: true,
              cueText: "Vollgas!",
            },
            {
              id: "s2",
              label: "Locker",
              durationSec: 60,
              mode: "slope",
              targetGradePct: 0,
            },
          ],
        },
      },
      200,
    );

    expect(zwo).toContain("<author>Radball Indoor Trainer</author>");
    expect(zwo).toContain('Power="1.25"'); // 250 W / 200 W FTP
    expect(zwo).toContain('FlatRoad="1"');

    const parsed = parseZwoWorkout(zwo, "roundtrip.zwo");
    expect(parsed.name).toBe('Sweetspot & "Sprint" <Test>');
    expect(parsed.definition.description).toBe("A & B 'Check'");
    expect(parsed.definition.blocks).toHaveLength(4);
    expect(parsed.definition.blocks[0].targetFtpPct).toBe(90);
    expect(parsed.definition.blocks[0].cadenceTargetRpm).toBe(88);
    expect(parsed.definition.blocks[0].cueText).toBe("Konstant & ruhig");
    expect(parsed.definition.blocks[1].targetFtpPct).toBe(125);
    expect(parsed.definition.blocks[2].isSprint).toBe(true);
    expect(parsed.definition.blocks[2].cueText).toBe("Vollgas!");
    expect(parsed.definition.blocks[3].mode).toBe("slope");
    expect(parsed.definition.blocks[3].isSprint).toBeUndefined();
  });

  it("throws clear German errors for invalid files and unsupported extensions", () => {
    expect(() => parseWorkoutFile("plan.fit", "binary")).toThrow(/Nicht unterstütztes/);
    expect(() => parseZwoWorkout("not xml")).toThrow(/XML/);
    expect(() => parseJsonWorkout("{bad")).toThrow(/JSON/);
    expect(() => parseJsonWorkout(JSON.stringify({ name: "Empty", blocks: [] }))).toThrow(
      /keine Blöcke/,
    );
  });
});
