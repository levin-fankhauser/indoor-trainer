import type {
  GearProfile,
  UpsertWorkoutInput,
  WorkoutBlock,
  WorkoutCategory,
  WorkoutDefinition,
} from "./types";

export interface PresetParamOption<T extends string | number = string | number> {
  label: string;
  value: T;
}

export interface PresetParamDef {
  key: string;
  label: string;
  defaultValue: string | number;
  options: PresetParamOption[];
  customNumber?: {
    min: number;
    max: number;
    step: number;
    unit: string;
    placeholder?: string;
  };
}

export type PresetParams = Record<string, string | number>;

export interface BuiltInPresetTemplate {
  id: string;
  name: string;
  shortDescription: string;
  category: Exclude<WorkoutCategory, "custom">;
  params: PresetParamDef[];
  build: (params: PresetParams) => { title: string; definition: WorkoutDefinition };
}

function numParam(params: PresetParams, key: string, fallback: number): number {
  const raw = params[key];
  const parsed = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function strParam(params: PresetParams, key: string, fallback: string): string {
  const raw = params[key];
  return typeof raw === "string" && raw.length > 0 ? raw : fallback;
}

function resolveGradeOverride(params: PresetParams): number | undefined {
  const raw = params.sprintGradeOverride;
  if (raw === undefined || raw === "profile") return undefined;
  const parsed = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

const SPRINT_GRADE_PARAM: PresetParamDef = {
  key: "sprintGradeOverride",
  label: "Sprint-Steigung",
  defaultValue: "profile",
  options: [
    { label: "Gangprofil", value: "profile" },
    { label: "+5 %", value: 5 },
    { label: "+6 %", value: 6 },
    { label: "+7 %", value: 7 },
    { label: "+8 %", value: 8 },
    { label: "+10 %", value: 10 },
    { label: "+11.5 %", value: 11.5 },
  ],
  customNumber: {
    min: 0,
    max: 20,
    step: 0.5,
    unit: "%",
    placeholder: "Eigene",
  },
};

function makeSprintBlock(
  id: string,
  label: string,
  durationSec: number,
  gradeOverride: number | undefined,
  extra?: Partial<WorkoutBlock>,
): WorkoutBlock {
  return {
    id,
    label,
    durationSec,
    mode: "slope",
    isSprint: true,
    useSprintGear: true,
    ...(gradeOverride !== undefined
      ? { targetGradePct: gradeOverride, preSwitchGradePct: gradeOverride }
      : {}),
    ...extra,
  };
}

function makeFixedHalfBlocks(
  prefix: string,
  halfLabel: string,
  gradeOverride: number | undefined,
  seriesIndex: number,
): WorkoutBlock[] {
  const blocks: WorkoutBlock[] = [];
  // 14 × (15 s All-Out + 15 s Rollen) = exactly 420 s = 7:00
  for (let i = 1; i <= 14; i++) {
    blocks.push(
      makeSprintBlock(
        `${prefix}-s-${i}`,
        `${halfLabel} · Sprint ${i}/14`,
        15,
        gradeOverride,
        {
          seriesIndex,
          ...(i === 1 ? { whistle: "kickoff" as const } : {}),
          cueText: "All-Out (> 150 % FTP)",
        },
      ),
    );
    blocks.push({
      id: `${prefix}-r-${i}`,
      label: `${halfLabel} · Rollen ${i}/14`,
      durationSec: 15,
      mode: "erg",
      targetFtpPct: 50,
      seriesIndex,
      cueText: "Locker rollen",
    });
  }
  return blocks;
}

export const BUILTIN_PRESET_TEMPLATES: readonly BuiltInPresetTemplate[] = [
  {
    id: "builtin-antritt",
    name: "Antrittstraining (Drehmoment)",
    shortDescription:
      "All-Out-Sprints aus ~30 RPM mit automatischem ERG→Slope Pre-Switch",
    category: "radball",
    params: [
      {
        key: "seriesCount",
        label: "Serien",
        defaultValue: 2,
        options: [
          { label: "1 Serie", value: 1 },
          { label: "2 Serien", value: 2 },
          { label: "3 Serien", value: 3 },
        ],
      },
      {
        key: "sprintsPerSeries",
        label: "Sprints / Serie",
        defaultValue: 5,
        options: [
          { label: "4 Sprints", value: 4 },
          { label: "5 Sprints", value: 5 },
          { label: "6 Sprints", value: 6 },
        ],
      },
      {
        key: "sprintDurationSec",
        label: "Sprintdauer",
        defaultValue: 7,
        options: [
          { label: "6 s", value: 6 },
          { label: "7 s", value: 7 },
          { label: "8 s", value: 8 },
        ],
      },
      SPRINT_GRADE_PARAM,
    ],
    build: (params) => {
      const seriesCount = numParam(params, "seriesCount", 2);
      const sprintsPerSeries = numParam(params, "sprintsPerSeries", 5);
      const sprintDurationSec = numParam(params, "sprintDurationSec", 7);
      const gradeOverride = resolveGradeOverride(params);

      const blocks: WorkoutBlock[] = [
        {
          id: "wu-1",
          label: "Warm-up locker",
          durationSec: 240,
          mode: "erg",
          targetFtpPct: 55,
          cueText: "Locker einfahren",
        },
        {
          id: "wu-2",
          label: "Warm-up Aktivierung",
          durationSec: 240,
          mode: "erg",
          targetFtpPct: 65,
          cueText: "Kreislauf aktivieren",
        },
      ];

      for (let s = 1; s <= seriesCount; s++) {
        for (let r = 1; r <= sprintsPerSeries; r++) {
          blocks.push({
            id: `s${s}-r${r}-prep`,
            label: `Serie ${s} · Vorbereitung ${r}/${sprintsPerSeries}`,
            durationSec: 10,
            mode: "erg",
            targetFtpPct: 50,
            cadenceTargetRpm: 30,
            seriesIndex: s,
            cueText: "Trittfrequenz auf ~30 RPM senken",
          });
          blocks.push(
            makeSprintBlock(
              `s${s}-r${r}-sprint`,
              `Serie ${s} · Antritt ${r}/${sprintsPerSeries}`,
              sprintDurationSec,
              gradeOverride,
              {
                cadenceTargetRpm: 30,
                seriesIndex: s,
                cueText: "Maximaler Antritt",
              },
            ),
          );
          if (r < sprintsPerSeries) {
            blocks.push({
              id: `s${s}-r${r}-rest`,
              label: `Serie ${s} · Satzpause ${r}`,
              durationSec: 170,
              mode: "erg",
              targetFtpPct: 50,
              seriesIndex: s,
              cueText: "Erholung · locker kurbeln",
            });
          }
        }

        if (s < seriesCount) {
          blocks.push({
            id: `s${s}-series-rest`,
            label: `Serienpause (${s} → ${s + 1})`,
            durationSec: 360,
            mode: "erg",
            targetFtpPct: 50,
            cueText: "6 Min. Serienpause",
          });
        }
      }

      blocks.push({
        id: "cd",
        label: "Cool-down",
        durationSec: 300,
        mode: "erg",
        targetFtpPct: 45,
        cueText: "Locker ausfahren",
      });

      return {
        title: `Antrittstraining (${seriesCount}×${sprintsPerSeries}×${sprintDurationSec} s)`,
        definition: {
          description:
            "Drehmoment-Antritte aus ~30 RPM. Vor jedem Sprint schaltet der Trainer automatisch auf Slope um.",
          blocks,
        },
      };
    },
  },
  {
    id: "builtin-match-fix",
    name: "Radball-Match-Simulator (Fix 15/15)",
    shortDescription:
      "Exakt 2 × 7 Min. mit 2 Min. Halbzeitpause · 15 s All-Out / 15 s Rollen",
    category: "radball",
    params: [
      {
        key: "warmupMin",
        label: "Warm-up",
        defaultValue: 5,
        options: [
          { label: "3 Min.", value: 3 },
          { label: "5 Min.", value: 5 },
          { label: "10 Min.", value: 10 },
        ],
      },
      SPRINT_GRADE_PARAM,
    ],
    build: (params) => {
      const warmupMin = numParam(params, "warmupMin", 5);
      const gradeOverride = resolveGradeOverride(params);

      const blocks: WorkoutBlock[] = [
        {
          id: "wu",
          label: "Warm-up",
          durationSec: warmupMin * 60,
          mode: "erg",
          targetFtpPct: 60,
          cueText: "Auf Spielbetrieb vorbereiten",
        },
        ...makeFixedHalfBlocks("h1", "1. Halbzeit", gradeOverride, 1),
        {
          id: "ht",
          label: "Halbzeitpause",
          durationSec: 120,
          mode: "erg",
          targetFtpPct: 45,
          whistle: "halftime",
          cueText: "Exakt 2 Minuten Halbzeit",
        },
        ...makeFixedHalfBlocks("h2", "2. Halbzeit", gradeOverride, 2),
        {
          id: "cd",
          label: "Cool-down",
          durationSec: 300,
          mode: "erg",
          targetFtpPct: 45,
          whistle: "fulltime",
          cueText: "Locker ausfahren",
        },
      ];

      return {
        title: "Radball-Match-Simulator (Fix 15/15)",
        definition: {
          description:
            "2 × 7 Minuten Spielzeit mit 2 Minuten Halbzeitpause im festen 15 s All-Out / 15 s Rollen-Rhythmus.",
          blocks,
        },
      };
    },
  },
  {
    id: "builtin-match-reactive",
    name: "Radball-Match-Simulator (Reaktiv)",
    shortDescription:
      "2 × 7 Min. mit zufälligen Kommandos („Konter“, „Zweikampf“) alle 20–45 s",
    category: "radball",
    params: [
      {
        key: "warmupMin",
        label: "Warm-up",
        defaultValue: 5,
        options: [
          { label: "3 Min.", value: 3 },
          { label: "5 Min.", value: 5 },
          { label: "10 Min.", value: 10 },
        ],
      },
      {
        key: "minIntervalSec",
        label: "Min. Pause",
        defaultValue: 20,
        options: [
          { label: "15 s", value: 15 },
          { label: "20 s", value: 20 },
          { label: "25 s", value: 25 },
        ],
      },
      {
        key: "maxIntervalSec",
        label: "Max. Pause",
        defaultValue: 45,
        options: [
          { label: "35 s", value: 35 },
          { label: "45 s", value: 45 },
          { label: "55 s", value: 55 },
        ],
      },
      SPRINT_GRADE_PARAM,
    ],
    build: (params) => {
      const warmupMin = numParam(params, "warmupMin", 5);
      const minIntervalSec = numParam(params, "minIntervalSec", 20);
      const maxIntervalSec = Math.max(
        minIntervalSec + 5,
        numParam(params, "maxIntervalSec", 45),
      );
      const gradeOverride = resolveGradeOverride(params);

      return {
        title: "Radball-Match-Simulator (Reaktiv)",
        definition: {
          description:
            "2 × 7 Minuten Spielzeit mit 2 Minuten Halbzeitpause und unvorhersehbaren visuellen & akustischen Spielkommandos.",
          reactive: {
            enabled: true,
            minIntervalSec,
            maxIntervalSec,
            commands: [
              {
                id: "konter",
                label: "Konter",
                durationSec: 6,
                useSprintGear: true,
                ...(gradeOverride !== undefined ? { gradePct: gradeOverride } : {}),
                cueText: "6 s All-Out Sprint",
              },
              {
                id: "zweikampf",
                label: "Zweikampf",
                durationSec: 15,
                useSprintGear: true,
                ...(gradeOverride !== undefined
                  ? { gradePct: gradeOverride + 1.5 }
                  : {}),
                cadenceTargetRpm: 55,
                cueText: "15 s hohes Drehmoment im Sitzen",
              },
            ],
          },
          blocks: [
            {
              id: "wu",
              label: "Warm-up",
              durationSec: warmupMin * 60,
              mode: "erg",
              targetFtpPct: 60,
              cueText: "Auf Spielbetrieb vorbereiten",
            },
            {
              id: "h1",
              label: "1. Halbzeit (Reaktiv)",
              durationSec: 420,
              mode: "erg",
              targetFtpPct: 65,
              reactiveAllowed: true,
              whistle: "kickoff",
              seriesIndex: 1,
              cueText: "Auf Spielkommandos achten",
            },
            {
              id: "ht",
              label: "Halbzeitpause",
              durationSec: 120,
              mode: "erg",
              targetFtpPct: 45,
              whistle: "halftime",
              cueText: "Exakt 2 Minuten Halbzeit",
            },
            {
              id: "h2",
              label: "2. Halbzeit (Reaktiv)",
              durationSec: 420,
              mode: "erg",
              targetFtpPct: 65,
              reactiveAllowed: true,
              whistle: "kickoff",
              seriesIndex: 2,
              cueText: "2. Halbzeit — volle Konzentration",
            },
            {
              id: "cd",
              label: "Cool-down",
              durationSec: 300,
              mode: "erg",
              targetFtpPct: 45,
              whistle: "fulltime",
              cueText: "Locker ausfahren",
            },
          ],
        },
      };
    },
  },
  {
    id: "builtin-turnier",
    name: "Turnier-Simulation",
    shortDescription:
      "3–4 aufeinanderfolgende Radball-Matches (je 2 × 7 Min.) mit Spielpausen",
    category: "radball",
    params: [
      {
        key: "matchCount",
        label: "Matches",
        defaultValue: 3,
        options: [
          { label: "3 Spiele", value: 3 },
          { label: "4 Spiele", value: 4 },
        ],
      },
      {
        key: "breakMin",
        label: "Spielpause",
        defaultValue: 12,
        options: [
          { label: "10 Min.", value: 10 },
          { label: "12 Min.", value: 12 },
          { label: "15 Min.", value: 15 },
        ],
      },
      {
        key: "matchMode",
        label: "Modus",
        defaultValue: "reactive",
        options: [
          { label: "Reaktiv", value: "reactive" },
          { label: "Fix 15/15", value: "fix" },
        ],
      },
      SPRINT_GRADE_PARAM,
    ],
    build: (params) => {
      const matchCount = numParam(params, "matchCount", 3);
      const breakMin = numParam(params, "breakMin", 12);
      const matchMode = strParam(params, "matchMode", "reactive");
      const gradeOverride = resolveGradeOverride(params);

      const blocks: WorkoutBlock[] = [
        {
          id: "wu",
          label: "Turnier Warm-up",
          durationSec: 300,
          mode: "erg",
          targetFtpPct: 60,
          cueText: "Aufwärmen für Turnierblock",
        },
      ];

      for (let m = 1; m <= matchCount; m++) {
        if (matchMode === "fix") {
          blocks.push(
            ...makeFixedHalfBlocks(
              `m${m}-h1`,
              `Spiel ${m} · 1. HZ`,
              gradeOverride,
              m,
            ),
          );
          blocks.push({
            id: `m${m}-ht`,
            label: `Spiel ${m} · Halbzeitpause`,
            durationSec: 120,
            mode: "erg",
            targetFtpPct: 45,
            whistle: "halftime",
            cueText: "2 Min. Halbzeit",
          });
          blocks.push(
            ...makeFixedHalfBlocks(
              `m${m}-h2`,
              `Spiel ${m} · 2. HZ`,
              gradeOverride,
              m,
            ),
          );
        } else {
          blocks.push({
            id: `m${m}-h1`,
            label: `Spiel ${m} · 1. Halbzeit (Reaktiv)`,
            durationSec: 420,
            mode: "erg",
            targetFtpPct: 65,
            reactiveAllowed: true,
            whistle: "kickoff",
            seriesIndex: m,
            cueText: `Spiel ${m}/${matchCount} — Anpfiff`,
          });
          blocks.push({
            id: `m${m}-ht`,
            label: `Spiel ${m} · Halbzeitpause`,
            durationSec: 120,
            mode: "erg",
            targetFtpPct: 45,
            whistle: "halftime",
            cueText: "2 Min. Halbzeit",
          });
          blocks.push({
            id: `m${m}-h2`,
            label: `Spiel ${m} · 2. Halbzeit (Reaktiv)`,
            durationSec: 420,
            mode: "erg",
            targetFtpPct: 65,
            reactiveAllowed: true,
            whistle: "kickoff",
            seriesIndex: m,
            cueText: `Spiel ${m}/${matchCount} — 2. Halbzeit`,
          });
        }

        if (m < matchCount) {
          blocks.push({
            id: `m${m}-break`,
            label: `Turnierpause (${m} → ${m + 1})`,
            durationSec: breakMin * 60,
            mode: "erg",
            targetFtpPct: 45,
            whistle: "fulltime",
            cueText: `${breakMin} Min. Spielpause — locker bleiben`,
          });
        }
      }

      blocks.push({
        id: "cd",
        label: "Cool-down",
        durationSec: 300,
        mode: "erg",
        targetFtpPct: 45,
        whistle: "fulltime",
        cueText: "Turnier-Cool-down",
      });

      const isReactive = matchMode === "reactive";
      return {
        title: `Turnier-Simulation (${matchCount} Spiele · ${isReactive ? "Reaktiv" : "Fix 15/15"})`,
        definition: {
          description: `${matchCount} komplette Radball-Spiele à 2 × 7 Min. (+ 2 Min. HZ) mit ${breakMin} Min. Pause dazwischen.`,
          ...(isReactive
            ? {
                reactive: {
                  enabled: true,
                  minIntervalSec: 20,
                  maxIntervalSec: 45,
                  commands: [
                    {
                      id: "konter",
                      label: "Konter",
                      durationSec: 6,
                      useSprintGear: true,
                      ...(gradeOverride !== undefined
                        ? { gradePct: gradeOverride }
                        : {}),
                      cueText: "6 s All-Out Sprint",
                    },
                    {
                      id: "zweikampf",
                      label: "Zweikampf",
                      durationSec: 15,
                      useSprintGear: true,
                      ...(gradeOverride !== undefined
                        ? { gradePct: gradeOverride + 1.5 }
                        : {}),
                      cadenceTargetRpm: 55,
                      cueText: "15 s hohes Drehmoment im Sitzen",
                    },
                  ],
                },
              }
            : {}),
          blocks,
        },
      };
    },
  },
  {
    id: "builtin-zone2",
    name: "Zone 2 (Grundlagenausdauer)",
    shortDescription:
      "Konstante aerobe Basis (60–75 % FTP) im ERG-Modus für schnelle Erholung",
    category: "endurance",
    params: [
      {
        key: "durationMin",
        label: "Dauer",
        defaultValue: 60,
        options: [
          { label: "45 Min.", value: 45 },
          { label: "60 Min.", value: 60 },
          { label: "75 Min.", value: 75 },
          { label: "90 Min.", value: 90 },
        ],
      },
      {
        key: "intensityPct",
        label: "Intensität",
        defaultValue: 68,
        options: [
          { label: "60 %", value: 60 },
          { label: "65 %", value: 65 },
          { label: "68 %", value: 68 },
          { label: "72 %", value: 72 },
          { label: "75 %", value: 75 },
        ],
      },
    ],
    build: (params) => {
      const durationMin = numParam(params, "durationMin", 60);
      const intensityPct = numParam(params, "intensityPct", 68);
      const mainMin = Math.max(10, durationMin - 10);

      return {
        title: `Zone 2 (${durationMin} Min. · ${intensityPct} % FTP)`,
        definition: {
          description:
            "Gleichmässige Grundlagenausdauer im ERG-Modus zur Förderung der Regeneration zwischen Sprints und Turnierspielen.",
          blocks: [
            {
              id: "wu",
              label: "Warm-up",
              durationSec: 300,
              mode: "erg",
              targetFtpPct: 55,
              cueText: "Locker einrollen",
            },
            {
              id: "z2-main",
              label: `Zone 2 (${intensityPct} % FTP)`,
              durationSec: mainMin * 60,
              mode: "erg",
              targetFtpPct: intensityPct,
              cadenceTargetRpm: 85,
              cueText: "Konstante, ruhige Trittfrequenz",
            },
            {
              id: "cd",
              label: "Cool-down",
              durationSec: 300,
              mode: "erg",
              targetFtpPct: 50,
              cueText: "Ausrollen",
            },
          ],
        },
      };
    },
  },
  {
    id: "builtin-sweetspot",
    name: "Sweetspot",
    shortDescription:
      "2 × 15 Min. oder 3 × 10 Min. bei 88–94 % FTP (5 Min. Pause dazwischen)",
    category: "endurance",
    params: [
      {
        key: "variant",
        label: "Struktur",
        defaultValue: "2x15",
        options: [
          { label: "2 × 15 Min.", value: "2x15" },
          { label: "3 × 10 Min.", value: "3x10" },
        ],
      },
      {
        key: "intensityPct",
        label: "Intensität",
        defaultValue: 91,
        options: [
          { label: "88 %", value: 88 },
          { label: "90 %", value: 90 },
          { label: "91 %", value: 91 },
          { label: "93 %", value: 93 },
          { label: "94 %", value: 94 },
        ],
      },
    ],
    build: (params) => {
      const variant = strParam(params, "variant", "2x15");
      const intensityPct = numParam(params, "intensityPct", 91);
      const count = variant === "3x10" ? 3 : 2;
      const blockSec = variant === "3x10" ? 600 : 900;

      const blocks: WorkoutBlock[] = [
        {
          id: "wu-1",
          label: "Warm-up locker",
          durationSec: 300,
          mode: "erg",
          targetFtpPct: 55,
        },
        {
          id: "wu-2",
          label: "Warm-up Aufbau",
          durationSec: 300,
          mode: "erg",
          targetFtpPct: 70,
        },
      ];

      for (let i = 1; i <= count; i++) {
        blocks.push({
          id: `ss-${i}`,
          label: `Sweetspot ${i}/${count} (${intensityPct} %)`,
          durationSec: blockSec,
          mode: "erg",
          targetFtpPct: intensityPct,
          cadenceTargetRpm: 88,
          cueText: "Gleichmässig drücken",
        });
        if (i < count) {
          blocks.push({
            id: `ss-rest-${i}`,
            label: `Pause ${i}`,
            durationSec: 300,
            mode: "erg",
            targetFtpPct: 55,
            cueText: "5 Min. Erholung",
          });
        }
      }

      blocks.push({
        id: "cd",
        label: "Cool-down",
        durationSec: 300,
        mode: "erg",
        targetFtpPct: 50,
      });

      return {
        title: `Sweetspot (${variant === "3x10" ? "3×10" : "2×15"} Min. · ${intensityPct} %)`,
        definition: {
          description:
            "Effektiver Ausdauer- und Schwellenreiz knapp unterhalb der FTP im ERG-Modus.",
          blocks,
        },
      };
    },
  },
  {
    id: "builtin-over-under",
    name: "Over-Under",
    shortDescription:
      "Wechsel zwischen 2 Min. Under (92 % FTP) und 1 Min. Over (108 % FTP)",
    category: "endurance",
    params: [
      {
        key: "blockCount",
        label: "Blöcke",
        defaultValue: 2,
        options: [
          { label: "2 Blöcke", value: 2 },
          { label: "3 Blöcke", value: 3 },
        ],
      },
      {
        key: "cyclesPerBlock",
        label: "Blockdauer",
        defaultValue: 3,
        options: [
          { label: "9 Min. (3×)", value: 3 },
          { label: "12 Min. (4×)", value: 4 },
        ],
      },
    ],
    build: (params) => {
      const blockCount = numParam(params, "blockCount", 2);
      const cyclesPerBlock = numParam(params, "cyclesPerBlock", 3);
      const blockMin = cyclesPerBlock * 3;

      const blocks: WorkoutBlock[] = [
        {
          id: "wu",
          label: "Warm-up",
          durationSec: 600,
          mode: "erg",
          targetFtpPct: 60,
        },
      ];

      for (let b = 1; b <= blockCount; b++) {
        for (let c = 1; c <= cyclesPerBlock; c++) {
          blocks.push({
            id: `b${b}-c${c}-under`,
            label: `Block ${b} · Under ${c}/${cyclesPerBlock}`,
            durationSec: 120,
            mode: "erg",
            targetFtpPct: 92,
            seriesIndex: b,
            cueText: "Laktat abbauen (92 % FTP)",
          });
          blocks.push({
            id: `b${b}-c${c}-over`,
            label: `Block ${b} · Over ${c}/${cyclesPerBlock}`,
            durationSec: 60,
            mode: "erg",
            targetFtpPct: 108,
            seriesIndex: b,
            cueText: "Über Schwelle (108 % FTP)",
          });
        }
        if (b < blockCount) {
          blocks.push({
            id: `b${b}-rest`,
            label: `Blockpause (${b} → ${b + 1})`,
            durationSec: 300,
            mode: "erg",
            targetFtpPct: 55,
            cueText: "5 Min. Blockpause",
          });
        }
      }

      blocks.push({
        id: "cd",
        label: "Cool-down",
        durationSec: 300,
        mode: "erg",
        targetFtpPct: 50,
      });

      return {
        title: `Over-Under (${blockCount}×${blockMin} Min.)`,
        definition: {
          description:
            "Trainiert Laktattoleranz und Laktatabbau unter Belastung durch nahtlose Wechsel um die Schwelle.",
          blocks,
        },
      };
    },
  },
  {
    id: "builtin-ftp-20min",
    name: "FTP-Test (20 Minuten)",
    shortDescription:
      "Klassischer 20-Min.-Test inkl. 5-Min.-Vorbelastung (FTP = Ø 20 min × 0,95)",
    category: "diagnostic",
    params: [
      {
        key: "testGradePct",
        label: "Test-Steigung",
        defaultValue: 2,
        options: [
          { label: "+1 %", value: 1 },
          { label: "+2 %", value: 2 },
          { label: "+3 %", value: 3 },
          { label: "+4 %", value: 4 },
        ],
      },
    ],
    build: (params) => {
      const testGradePct = numParam(params, "testGradePct", 2);

      return {
        title: "FTP-Test (20 Minuten)",
        definition: {
          ftpTestType: "20min",
          description:
            "20 Min. Warm-up → 5 Min. All-Out Vorbelastung → 10 Min. locker → 20 Min. All-Out Test → Cool-down. FTP = Ø Watt × 0,95.",
          blocks: [
            {
              id: "wu-1",
              label: "Warm-up locker",
              durationSec: 600,
              mode: "erg",
              targetFtpPct: 55,
            },
            {
              id: "wu-2",
              label: "Warm-up Aufbau",
              durationSec: 300,
              mode: "erg",
              targetFtpPct: 65,
            },
            {
              id: "wu-3",
              label: "Warm-up Tempo",
              durationSec: 300,
              mode: "erg",
              targetFtpPct: 75,
            },
            {
              id: "pre-load",
              label: "5 Min. All-Out Vorbelastung",
              durationSec: 300,
              mode: "slope",
              targetGradePct: 3,
              preSwitchGradePct: 3,
              cueText: "Gleichmässig hart fahren (Slope)",
            },
            {
              id: "rec",
              label: "Erholung vor Test",
              durationSec: 600,
              mode: "erg",
              targetFtpPct: 55,
              cueText: "Gut erholen & trinken",
            },
            {
              id: "ftp-20",
              label: "20 Min. All-Out Test",
              durationSec: 1200,
              mode: "slope",
              targetGradePct: testGradePct,
              preSwitchGradePct: testGradePct,
              isFtpTestBlock: true,
              cueText: "Maximale gleichmässige Leistung über 20 Min.",
            },
            {
              id: "cd",
              label: "Cool-down",
              durationSec: 600,
              mode: "erg",
              targetFtpPct: 45,
            },
          ],
        },
      };
    },
  },
  {
    id: "builtin-ftp-ramp",
    name: "FTP-Test (Ramp-Test)",
    shortDescription:
      "Stufenweise Steigerung bis Abbruch (FTP ≈ 75 % der letzten vollen 60-s-Stufe)",
    category: "diagnostic",
    params: [
      {
        key: "startWatts",
        label: "Startleistung",
        defaultValue: 100,
        options: [
          { label: "80 W", value: 80 },
          { label: "100 W", value: 100 },
          { label: "120 W", value: 120 },
        ],
      },
      {
        key: "stepWatts",
        label: "Steigerung / Min.",
        defaultValue: 20,
        options: [
          { label: "+15 W", value: 15 },
          { label: "+20 W", value: 20 },
        ],
      },
    ],
    build: (params) => {
      const startWatts = numParam(params, "startWatts", 100);
      const stepWatts = numParam(params, "stepWatts", 20);
      const stepCount = 25;

      const blocks: WorkoutBlock[] = [
        {
          id: "wu",
          label: "Warm-up",
          durationSec: 300,
          mode: "erg",
          targetWatts: Math.max(70, startWatts - 20),
          cueText: "Locker einfahren vor der Rampe",
        },
      ];

      for (let i = 0; i < stepCount; i++) {
        const watts = startWatts + i * stepWatts;
        blocks.push({
          id: `ramp-${i + 1}`,
          label: `Stufe ${i + 1} (${watts} W)`,
          durationSec: 60,
          mode: "erg",
          targetWatts: watts,
          rampStepWatts: watts,
          isFtpTestBlock: true,
          cueText: `${watts} W halten — bei Abbruch Button drücken`,
        });
      }

      blocks.push({
        id: "cd",
        label: "Cool-down",
        durationSec: 300,
        mode: "erg",
        targetFtpPct: 45,
        cueText: "Geschafft — locker ausfahren",
      });

      return {
        title: `FTP-Test (Ramp ${startWatts} W +${stepWatts} W/min)`,
        definition: {
          ftpTestType: "ramp",
          description:
            "Startet bei niedriger Last und steigert sich jede Minute bis zum Abbruch. FTP ≈ 75 % der letzten vollständig gehaltenen 60-s-Stufe.",
          blocks,
        },
      };
    },
  },
];

export function getDefaultParamsForPreset(
  template: BuiltInPresetTemplate,
): PresetParams {
  const params: PresetParams = {};
  for (const def of template.params) {
    params[def.key] = def.defaultValue;
  }
  return params;
}

export function buildPresetWorkout(
  presetId: string,
  params?: PresetParams,
): { title: string; definition: WorkoutDefinition } | null {
  const template = BUILTIN_PRESET_TEMPLATES.find((p) => p.id === presetId);
  if (!template) return null;
  const merged: PresetParams = {
    ...getDefaultParamsForPreset(template),
    ...(params ?? {}),
  };
  return template.build(merged);
}

export function getDefaultBuiltinWorkouts(): UpsertWorkoutInput[] {
  return BUILTIN_PRESET_TEMPLATES.map((template) => {
    const built = template.build(getDefaultParamsForPreset(template));
    return {
      id: template.id,
      name: template.name,
      category: template.category,
      source: "builtin",
      definition: built.definition,
    };
  });
}

export function getTotalDurationSec(definition: WorkoutDefinition): number {
  return definition.blocks.reduce(
    (sum, block) => sum + Math.max(0, block.durationSec),
    0,
  );
}

export function resolveBlockTargetWatts(
  block: WorkoutBlock,
  ftpWatts: number,
): number {
  if (typeof block.targetWatts === "number" && Number.isFinite(block.targetWatts)) {
    return Math.max(50, Math.round(block.targetWatts));
  }
  const pct = block.targetFtpPct ?? 60;
  return Math.max(50, Math.round((Math.max(50, ftpWatts) * pct) / 100));
}

export function resolveBlockSlopeGrade(
  block: WorkoutBlock,
  gearProfile: GearProfile,
  fallbackGrade?: number,
): number {
  if (
    typeof block.preSwitchGradePct === "number" &&
    Number.isFinite(block.preSwitchGradePct)
  ) {
    return block.preSwitchGradePct;
  }
  if (
    typeof block.targetGradePct === "number" &&
    Number.isFinite(block.targetGradePct)
  ) {
    return block.targetGradePct;
  }
  if (typeof fallbackGrade === "number" && Number.isFinite(fallbackGrade)) {
    return fallbackGrade;
  }
  const sprintIdx = Math.max(
    0,
    Math.min(gearProfile.grades.length - 1, gearProfile.sprintGearIndex),
  );
  return gearProfile.grades[sprintIdx] ?? 10;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
