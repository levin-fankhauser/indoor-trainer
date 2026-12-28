import type {
  WorkoutBlock,
  WorkoutCategory,
  WorkoutDefinition,
  WorkoutMode,
  WorkoutSource,
} from "./types";

export interface ImportedWorkoutDraft {
  name: string;
  category: WorkoutCategory;
  source: Exclude<WorkoutSource, "builtin">;
  definition: WorkoutDefinition;
  warnings: string[];
}

export interface SerializedWorkoutPayload {
  schemaVersion: 1;
  name: string;
  category: WorkoutCategory;
  definition: WorkoutDefinition;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function stripExtension(fileName?: string): string {
  if (!fileName) return "Importiertes Workout";
  return fileName.replace(/\.(zwo|mrc|erg|json)$/i, "").trim() || "Importiertes Workout";
}

function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /([A-Za-z_][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(attrString)) !== null) {
    attrs[match[1]] = decodeXmlEntities(match[2] ?? match[3] ?? "");
  }
  return attrs;
}

function extractTagContent(xml: string, tagName: string): string | undefined {
  const regex = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = regex.exec(xml);
  if (!match) return undefined;
  const cleaned = match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
  return decodeXmlEntities(cleaned) || undefined;
}

function toFtpPercent(raw: number | undefined, fallback = 60): number {
  if (raw === undefined || !Number.isFinite(raw) || raw < 0) return fallback;
  // Standard .zwo uses fractional FTP (0.75 = 75 %), guard against already-percentage values
  const pct = raw > 4 ? raw : raw * 100;
  return Math.max(20, Math.min(300, Math.round(pct)));
}

function subdivideRampBlocks(
  idPrefix: string,
  label: string,
  durationSec: number,
  startVal: number,
  endVal: number,
  isWatts: boolean,
  cadenceTargetRpm?: number,
  cueText?: string,
  minSteps = 3,
  maxSteps = 10,
  targetStepSec = 50,
): WorkoutBlock[] {
  const safeDuration = Math.max(10, Math.round(durationSec));
  const rawSteps = Math.round(safeDuration / targetStepSec);
  const steps = Math.max(minSteps, Math.min(maxSteps, rawSteps));
  const baseSec = Math.floor(safeDuration / steps);
  const remainder = safeDuration - baseSec * steps;

  const blocks: WorkoutBlock[] = [];
  for (let i = 0; i < steps; i++) {
    const stepDuration = baseSec + (i < remainder ? 1 : 0);
    if (stepDuration <= 0) continue;
    const t = steps === 1 ? 0.5 : i / (steps - 1);
    const interpolated = startVal + (endVal - startVal) * t;

    blocks.push({
      id: `${idPrefix}-${i + 1}`,
      label: `${label} (${i + 1}/${steps})`,
      durationSec: stepDuration,
      mode: "erg",
      ...(isWatts
        ? { targetWatts: Math.max(30, Math.round(interpolated)) }
        : { targetFtpPct: Math.max(20, Math.min(300, Math.round(interpolated))) }),
      ...(cadenceTargetRpm ? { cadenceTargetRpm } : {}),
      ...(i === 0 && cueText ? { cueText } : {}),
    });
  }
  return blocks;
}

function inferCategory(name: string, blocks: WorkoutBlock[]): WorkoutCategory {
  if (blocks.some((b) => b.isSprint)) return "radball";
  const lower = name.toLowerCase();
  if (
    lower.includes("radball") ||
    lower.includes("sprint") ||
    lower.includes("antritt") ||
    lower.includes("match")
  ) {
    return "radball";
  }
  if (lower.includes("ftp") || lower.includes("ramp test") || lower.includes("test")) {
    return "diagnostic";
  }
  return "endurance";
}

function readNumAttr(attrs: Record<string, string>, keys: string[]): number | undefined {
  for (const key of keys) {
    const exact = attrs[key];
    if (exact !== undefined && exact !== "") {
      const n = Number(exact);
      if (Number.isFinite(n)) return n;
    }
    const foundKey = Object.keys(attrs).find(
      (k) => k.toLowerCase() === key.toLowerCase(),
    );
    if (foundKey) {
      const n = Number(attrs[foundKey]);
      if (Number.isFinite(n)) return n;
    }
  }
  return undefined;
}

export function parseZwoWorkout(
  xml: string,
  fallbackName?: string,
): ImportedWorkoutDraft {
  const warnings: string[] = [];
  const trimmed = xml.trim();
  if (!trimmed.includes("<")) {
    throw new Error("Die Datei enthält kein gültiges XML (.zwo).");
  }

  const name = extractTagContent(trimmed, "name") ?? stripExtension(fallbackName);
  const description = extractTagContent(trimmed, "description");
  const workoutBodyMatch = /<workout\b[^>]*>([\s\S]*?)<\/workout>/i.exec(trimmed);
  if (!workoutBodyMatch) {
    throw new Error("Kein <workout>-Abschnitt in der .zwo-Datei gefunden.");
  }

  const body = workoutBodyMatch[1].replace(/<!--[\s\S]*?-->/g, "");
  const elementRegex =
    /<(Warmup|Cooldown|SteadyState|IntervalsT|Ramp|FreeRide|MaxEffort)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi;

  const blocks: WorkoutBlock[] = [];
  let blockCounter = 0;
  let match: RegExpExecArray | null;

  while ((match = elementRegex.exec(body)) !== null) {
    const tag = match[1].toLowerCase();
    const attrs = parseAttributes(match[2] ?? "");
    const inner = match[3] ?? "";

    // Extract first <textevent message="..."/> if present
    const textEventMatch = /<textevent\b([^>]*?)\/?>/i.exec(inner);
    const cueText = textEventMatch
      ? parseAttributes(textEventMatch[1]).message ||
        parseAttributes(textEventMatch[1]).Message ||
        undefined
      : undefined;

    const cadence = readNumAttr(attrs, ["Cadence"]);
    const cadenceTarget =
      cadence !== undefined && cadence > 0 ? Math.round(cadence) : undefined;

    blockCounter++;
    const prefix = `zwo-${blockCounter}`;

    if (tag === "steadystate") {
      const duration = Math.round(readNumAttr(attrs, ["Duration"]) ?? 0);
      if (duration <= 0) continue;
      const rawPower = readNumAttr(attrs, ["Power", "PowerLow"]);
      blocks.push({
        id: prefix,
        label: "Steady State",
        durationSec: duration,
        mode: "erg",
        targetFtpPct: toFtpPercent(rawPower, 65),
        ...(cadenceTarget ? { cadenceTargetRpm: cadenceTarget } : {}),
        ...(cueText ? { cueText } : {}),
      });
    } else if (tag === "warmup" || tag === "cooldown" || tag === "ramp") {
      const duration = Math.round(readNumAttr(attrs, ["Duration"]) ?? 0);
      if (duration <= 0) continue;
      const low = toFtpPercent(readNumAttr(attrs, ["PowerLow", "Power"]), 45);
      const high = toFtpPercent(readNumAttr(attrs, ["PowerHigh", "Power"]), 75);
      const label =
        tag === "warmup"
          ? "Warm-up"
          : tag === "cooldown"
            ? "Cool-down"
            : "Rampe";

      if (Math.abs(high - low) <= 2) {
        blocks.push({
          id: prefix,
          label,
          durationSec: duration,
          mode: "erg",
          targetFtpPct: Math.round((low + high) / 2),
          ...(cadenceTarget ? { cadenceTargetRpm: cadenceTarget } : {}),
          ...(cueText ? { cueText } : {}),
        });
      } else {
        blocks.push(
          ...subdivideRampBlocks(
            prefix,
            label,
            duration,
            low,
            high,
            false,
            cadenceTarget,
            cueText,
            3,
            10,
            50,
          ),
        );
      }
    } else if (tag === "intervalst") {
      const repeat = Math.max(1, Math.round(readNumAttr(attrs, ["Repeat"]) ?? 1));
      const onDuration = Math.round(readNumAttr(attrs, ["OnDuration"]) ?? 0);
      const offDuration = Math.round(readNumAttr(attrs, ["OffDuration"]) ?? 0);
      const onPower = toFtpPercent(readNumAttr(attrs, ["OnPower"]), 105);
      const offPower = toFtpPercent(readNumAttr(attrs, ["OffPower"]), 55);
      const restCadence = readNumAttr(attrs, ["CadenceResting"]);
      const restCadenceTarget =
        restCadence !== undefined && restCadence > 0
          ? Math.round(restCadence)
          : undefined;

      for (let i = 1; i <= repeat; i++) {
        if (onDuration > 0) {
          blocks.push({
            id: `${prefix}-on-${i}`,
            label: `Intervall ${i}/${repeat}`,
            durationSec: onDuration,
            mode: "erg",
            targetFtpPct: onPower,
            ...(cadenceTarget ? { cadenceTargetRpm: cadenceTarget } : {}),
            ...(i === 1 && cueText ? { cueText } : {}),
          });
        }
        if (offDuration > 0) {
          blocks.push({
            id: `${prefix}-off-${i}`,
            label: `Pause ${i}/${repeat}`,
            durationSec: offDuration,
            mode: "erg",
            targetFtpPct: offPower,
            ...(restCadenceTarget ? { cadenceTargetRpm: restCadenceTarget } : {}),
          });
        }
      }
    } else if (tag === "freeride") {
      const duration = Math.round(readNumAttr(attrs, ["Duration"]) ?? 0);
      if (duration <= 0) continue;
      blocks.push({
        id: prefix,
        label: "Freies Fahren",
        durationSec: duration,
        mode: "slope",
        targetGradePct: 0,
        ...(cadenceTarget ? { cadenceTargetRpm: cadenceTarget } : {}),
        ...(cueText ? { cueText } : {}),
      });
    } else if (tag === "maxeffort") {
      const duration = Math.round(readNumAttr(attrs, ["Duration"]) ?? 0);
      if (duration <= 0) continue;
      blocks.push({
        id: prefix,
        label: "Maximalantritt",
        durationSec: duration,
        mode: "slope",
        isSprint: true,
        useSprintGear: true,
        cueText: cueText ?? "All-Out Sprint!",
      });
    }
  }

  if (blocks.length === 0) {
    throw new Error("Keine gültigen Trainingsblöcke in der .zwo-Datei gefunden.");
  }

  const lowerOther = /<(Solid|Chase|RestDay|SteadyState)\b/i;
  if (!lowerOther.test(body) && warnings.length === 0 && /<textevent/i.test(body)) {
    // No warning needed — textevents attached
  }

  return {
    name,
    category: inferCategory(name, blocks),
    source: "zwo",
    definition: {
      ...(description ? { description } : {}),
      blocks,
    },
    warnings,
  };
}

export function parseMrcErgWorkout(
  text: string,
  format: "mrc" | "erg",
  fallbackName?: string,
): ImportedWorkoutDraft {
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/);

  let section = "";
  let fileName: string | undefined;
  let description: string | undefined;
  let isWatts = format === "erg";
  const points: Array<{ minutes: number; value: number }> = [];
  const textCues: Array<{ minutes: number; text: string }> = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith("[") && line.endsWith("]")) {
      section = line.toUpperCase();
      continue;
    }

    if (section === "[COURSE HEADER]") {
      const upper = line.toUpperCase();
      if (upper.startsWith("FILE NAME")) {
        const eqIdx = line.indexOf("=");
        if (eqIdx >= 0) fileName = line.slice(eqIdx + 1).trim() || undefined;
      } else if (upper.startsWith("DESCRIPTION")) {
        const eqIdx = line.indexOf("=");
        if (eqIdx >= 0) description = line.slice(eqIdx + 1).trim() || undefined;
      } else if (upper.includes("WATTS")) {
        isWatts = true;
      } else if (upper.includes("PERCENT")) {
        isWatts = false;
      }
    } else if (section === "[COURSE DATA]") {
      const parts = line.split(/\s+/);
      if (parts.length >= 2) {
        const minutes = Number(parts[0].replace(",", "."));
        const value = Number(parts[1].replace(",", "."));
        if (Number.isFinite(minutes) && Number.isFinite(value)) {
          points.push({ minutes, value });
        }
      }
    } else if (section === "[COURSE TEXT]") {
      const parts = line.split(/\t+|\s{2,}/);
      if (parts.length >= 2) {
        const minutes = Number(parts[0].replace(",", "."));
        const cue = parts.slice(1).join(" ").trim();
        if (Number.isFinite(minutes) && cue) {
          textCues.push({ minutes, text: cue });
        }
      }
    }
  }

  if (points.length < 2) {
    throw new Error(
      `Zu wenige Datenpunkte in der .${format}-Datei gefunden ([COURSE DATA]).`,
    );
  }

  if (format === "mrc" && isWatts) {
    warnings.push(
      "Die .mrc-Datei deklariert feste Watt statt % FTP — Werte wurden als Watt importiert.",
    );
  } else if (format === "erg" && !isWatts) {
    warnings.push(
      "Die .erg-Datei deklariert % FTP statt fester Watt — Werte wurden als % FTP importiert.",
    );
  }

  const blocks: WorkoutBlock[] = [];
  let counter = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const dtSec = Math.round((p1.minutes - p0.minutes) * 60);
    if (dtSec <= 0) continue; // Vertical step transition

    counter++;
    const cue = textCues.find(
      (c) => c.minutes >= p0.minutes - 0.01 && c.minutes < p1.minutes - 0.01,
    )?.text;

    const delta = Math.abs(p1.value - p0.value);
    if (delta <= 1) {
      const val = Math.round((p0.value + p1.value) / 2);
      blocks.push({
        id: `${format}-${counter}`,
        label: `Block ${counter}`,
        durationSec: dtSec,
        mode: "erg",
        ...(isWatts
          ? { targetWatts: Math.max(30, val) }
          : { targetFtpPct: Math.max(20, Math.min(300, val)) }),
        ...(cue ? { cueText: cue } : {}),
      });
    } else {
      const label = p1.value > p0.value ? "Rampe hoch" : "Rampe runter";
      blocks.push(
        ...subdivideRampBlocks(
          `${format}-${counter}`,
          label,
          dtSec,
          p0.value,
          p1.value,
          isWatts,
          undefined,
          cue,
          3,
          8,
          60,
        ),
      );
    }
  }

  if (blocks.length === 0) {
    throw new Error(`Keine gültigen Zeitabschnitte in der .${format}-Datei gefunden.`);
  }

  const name = fileName ?? stripExtension(fallbackName);
  return {
    name,
    category: inferCategory(name, blocks),
    source: format,
    definition: {
      ...(description ? { description } : {}),
      blocks,
    },
    warnings,
  };
}

const VALID_MODES = new Set<WorkoutMode>(["erg", "slope", "resistance"]);
const VALID_CATEGORIES = new Set<WorkoutCategory>([
  "radball",
  "endurance",
  "diagnostic",
  "custom",
]);

function normalizeBlock(raw: unknown, index: number): WorkoutBlock {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`Block ${index + 1} ist ungültig (kein Objekt).`);
  }
  const obj = raw as Record<string, unknown>;
  const durationSec = Math.round(Number(obj.durationSec));
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    throw new Error(`Block ${index + 1}: durationSec muss > 0 sein.`);
  }

  const mode = obj.mode as WorkoutMode;
  if (!VALID_MODES.has(mode)) {
    throw new Error(`Block ${index + 1}: ungültiger Modus "${String(obj.mode)}".`);
  }

  const block: WorkoutBlock = {
    id:
      typeof obj.id === "string" && obj.id.trim().length > 0
        ? obj.id.trim()
        : `json-${index + 1}`,
    label:
      typeof obj.label === "string" && obj.label.trim().length > 0
        ? obj.label.trim()
        : `Block ${index + 1}`,
    durationSec,
    mode,
  };

  if (typeof obj.targetFtpPct === "number" && Number.isFinite(obj.targetFtpPct)) {
    block.targetFtpPct = obj.targetFtpPct;
  }
  if (typeof obj.targetWatts === "number" && Number.isFinite(obj.targetWatts)) {
    block.targetWatts = obj.targetWatts;
  }
  if (typeof obj.targetGradePct === "number" && Number.isFinite(obj.targetGradePct)) {
    block.targetGradePct = obj.targetGradePct;
  }
  if (
    typeof obj.preSwitchGradePct === "number" &&
    Number.isFinite(obj.preSwitchGradePct)
  ) {
    block.preSwitchGradePct = obj.preSwitchGradePct;
  }
  if (
    typeof obj.targetResistance === "number" &&
    Number.isFinite(obj.targetResistance)
  ) {
    block.targetResistance = obj.targetResistance;
  }
  if (
    typeof obj.cadenceTargetRpm === "number" &&
    Number.isFinite(obj.cadenceTargetRpm) &&
    obj.cadenceTargetRpm > 0
  ) {
    block.cadenceTargetRpm = Math.round(obj.cadenceTargetRpm);
  }
  if (typeof obj.cueText === "string" && obj.cueText.trim().length > 0) {
    block.cueText = obj.cueText.trim();
  }
  if (obj.isSprint === true) block.isSprint = true;
  if (obj.useSprintGear === true) block.useSprintGear = true;
  if (obj.reactiveAllowed === true) block.reactiveAllowed = true;
  if (
    obj.whistle === "kickoff" ||
    obj.whistle === "halftime" ||
    obj.whistle === "fulltime"
  ) {
    block.whistle = obj.whistle;
  }
  if (obj.isFtpTestBlock === true) block.isFtpTestBlock = true;
  if (typeof obj.rampStepWatts === "number" && Number.isFinite(obj.rampStepWatts)) {
    block.rampStepWatts = obj.rampStepWatts;
  }
  if (typeof obj.seriesIndex === "number" && Number.isFinite(obj.seriesIndex)) {
    block.seriesIndex = obj.seriesIndex;
  }

  return block;
}

export function parseJsonWorkout(
  text: string,
  fallbackName?: string,
): ImportedWorkoutDraft {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Die Datei enthält kein gültiges JSON.");
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Ungültige JSON-Struktur (Objekt erwartet).");
  }

  const obj = parsed as Record<string, unknown>;
  const rawDef =
    typeof obj.definition === "object" &&
    obj.definition !== null &&
    !Array.isArray(obj.definition)
      ? (obj.definition as Record<string, unknown>)
      : obj;

  if (!Array.isArray(rawDef.blocks) || rawDef.blocks.length === 0) {
    throw new Error("Das JSON-Workout enthält keine Blöcke (blocks[]).");
  }

  const blocks = rawDef.blocks.map((b, i) => normalizeBlock(b, i));
  const name =
    typeof obj.name === "string" && obj.name.trim().length > 0
      ? obj.name.trim()
      : stripExtension(fallbackName);

  const rawCategory = obj.category as WorkoutCategory;
  const category = VALID_CATEGORIES.has(rawCategory)
    ? rawCategory
    : inferCategory(name, blocks);

  const definition: WorkoutDefinition = {
    ...(typeof rawDef.description === "string" && rawDef.description.trim().length > 0
      ? { description: rawDef.description.trim() }
      : {}),
    ...(rawDef.ftpTestType === "20min" || rawDef.ftpTestType === "ramp"
      ? { ftpTestType: rawDef.ftpTestType }
      : {}),
    blocks,
  };

  return {
    name,
    category,
    source: "json",
    definition,
    warnings: [],
  };
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function serializeWorkoutToZwo(
  workout: {
    name: string;
    category: WorkoutCategory;
    definition: WorkoutDefinition;
  },
  ftpWatts: number,
): string {
  const safeFtp = Math.max(50, ftpWatts || 250);
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<workout_file>",
    "  <author>Radball Indoor Trainer</author>",
    `  <name>${escapeXml(workout.name)}</name>`,
  ];

  if (workout.definition.description?.trim()) {
    lines.push(
      `  <description>${escapeXml(workout.definition.description.trim())}</description>`,
    );
  }

  lines.push("  <sportType>bike</sportType>");
  lines.push("  <workout>");

  for (const block of workout.definition.blocks) {
    const duration = Math.max(1, Math.round(block.durationSec));
    const cadenceAttr =
      typeof block.cadenceTargetRpm === "number" && block.cadenceTargetRpm > 0
        ? ` Cadence="${Math.round(block.cadenceTargetRpm)}"`
        : "";
    const cue = block.cueText?.trim();

    let tagName: string;
    let attrs: string;

    if (block.mode === "slope" && block.isSprint) {
      tagName = "MaxEffort";
      attrs = `Duration="${duration}"${cadenceAttr}`;
    } else if (block.mode === "slope") {
      tagName = "FreeRide";
      attrs = `Duration="${duration}" FlatRoad="1"${cadenceAttr}`;
    } else {
      const powerFraction =
        typeof block.targetWatts === "number" && Number.isFinite(block.targetWatts)
          ? block.targetWatts / safeFtp
          : (block.targetFtpPct ?? 60) / 100;
      const clampedPower = Math.max(0.2, Math.min(3.0, powerFraction));
      tagName = "SteadyState";
      attrs = `Duration="${duration}" Power="${clampedPower.toFixed(2)}"${cadenceAttr}`;
    }

    if (cue) {
      lines.push(`    <${tagName} ${attrs}>`);
      lines.push(`      <textevent timeoffset="0" message="${escapeXml(cue)}"/>`);
      lines.push(`    </${tagName}>`);
    } else {
      lines.push(`    <${tagName} ${attrs}/>`);
    }
  }

  lines.push("  </workout>");
  lines.push("</workout_file>");
  return lines.join("\n");
}

export function serializeWorkoutToJson(workout: {
  name: string;
  category: WorkoutCategory;
  definition: WorkoutDefinition;
}): string {
  const payload: SerializedWorkoutPayload = {
    schemaVersion: 1,
    name: workout.name,
    category: workout.category,
    definition: workout.definition,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseWorkoutFile(
  fileName: string,
  content: string,
): ImportedWorkoutDraft {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  switch (ext) {
    case "zwo":
      return parseZwoWorkout(content, fileName);
    case "mrc":
      return parseMrcErgWorkout(content, "mrc", fileName);
    case "erg":
      return parseMrcErgWorkout(content, "erg", fileName);
    case "json":
      return parseJsonWorkout(content, fileName);
    default:
      throw new Error(
        `Nicht unterstütztes Dateiformat (.${ext || "?"}). Erlaubt: .zwo, .mrc, .erg, .json.`,
      );
  }
}
