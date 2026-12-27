import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Copy,
  Plus,
  Repeat,
  Save,
  Trash2,
  X,
} from "lucide-react";
import type {
  GearProfile,
  UpsertWorkoutInput,
  WorkoutBlock,
  WorkoutCategory,
  WorkoutDefinition,
  WorkoutMode,
  WorkoutSource,
} from "@shared/types";
import { formatDuration, getTotalDurationSec } from "@shared/workout-presets";
import { WorkoutProfileChart } from "./WorkoutProfileChart";

export interface WorkoutEditorInitialDraft {
  id?: string;
  name: string;
  category: WorkoutCategory;
  source: Exclude<WorkoutSource, "builtin">;
  definition: WorkoutDefinition;
  isNew: boolean;
}

interface WorkoutEditorModalProps {
  initialDraft: WorkoutEditorInitialDraft;
  ftpWatts: number;
  gearProfile: GearProfile;
  onSave: (input: UpsertWorkoutInput) => Promise<void>;
  onClose: () => void;
}

function makeBlockId(): string {
  return `blk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function makeWorkoutId(): string {
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function WorkoutEditorModal({
  initialDraft,
  ftpWatts,
  gearProfile,
  onSave,
  onClose,
}: WorkoutEditorModalProps) {
  const [name, setName] = useState(initialDraft.name);
  const [category, setCategory] = useState<WorkoutCategory>(initialDraft.category);
  const [description, setDescription] = useState(
    initialDraft.definition.description ?? "",
  );
  const [blocks, setBlocks] = useState<WorkoutBlock[]>(() =>
    initialDraft.definition.blocks.map((b) => ({ ...b })),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Collapsible interval/series generator
  const [genOpen, setGenOpen] = useState(false);
  const [genReps, setGenReps] = useState(5);
  const [genWorkSec, setGenWorkSec] = useState(8);
  const [genWorkMode, setGenWorkMode] = useState<"slope" | "erg">("slope");
  const [genWorkUseSprintGear, setGenWorkUseSprintGear] = useState(true);
  const [genWorkGrade, setGenWorkGrade] = useState(7.0);
  const [genWorkFtpPct, setGenWorkFtpPct] = useState(120);
  const [genWorkIsSprint, setGenWorkIsSprint] = useState(true);
  const [genRestSec, setGenRestSec] = useState(180);
  const [genRestFtpPct, setGenRestFtpPct] = useState(50);
  const [genSeriesBreakSec, setGenSeriesBreakSec] = useState(0);

  const sprintGearGrade =
    gearProfile.grades[
      Math.max(0, Math.min(gearProfile.grades.length - 1, gearProfile.sprintGearIndex))
    ] ?? 7;

  const previewDefinition: WorkoutDefinition = useMemo(
    () => ({
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(initialDraft.definition.ftpTestType
        ? { ftpTestType: initialDraft.definition.ftpTestType }
        : {}),
      blocks,
    }),
    [blocks, description, initialDraft.definition.ftpTestType],
  );

  const totalSec = getTotalDurationSec(previewDefinition);

  const updateBlock = (index: number, patch: Partial<WorkoutBlock>) => {
    setBlocks((prev) =>
      prev.map((b, i) => (i === index ? { ...b, ...patch } : b)),
    );
  };

  const setBlockDurationPart = (
    index: number,
    part: "min" | "sec",
    raw: string,
  ) => {
    const num = Math.max(0, Math.floor(Number(raw) || 0));
    const current = blocks[index]?.durationSec ?? 0;
    const mins = Math.floor(current / 60);
    const secs = current % 60;
    const nextSec =
      part === "min" ? num * 60 + secs : mins * 60 + Math.min(59, num);
    updateBlock(index, { durationSec: Math.max(1, nextSec) });
  };

  const moveBlock = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= blocks.length) return;
    setBlocks((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const duplicateBlock = (index: number) => {
    setBlocks((prev) => {
      const next = [...prev];
      const copy: WorkoutBlock = { ...prev[index], id: makeBlockId() };
      next.splice(index + 1, 0, copy);
      return next;
    });
  };

  const removeBlock = (index: number) => {
    setBlocks((prev) => prev.filter((_, i) => i !== index));
  };

  const addQuickBlock = (kind: "erg" | "sprint" | "rest") => {
    if (kind === "sprint") {
      setBlocks((prev) => [
        ...prev,
        {
          id: makeBlockId(),
          label: "Sprint",
          durationSec: 10,
          mode: "slope",
          isSprint: true,
          useSprintGear: true,
          cueText: "All-Out!",
        },
      ]);
    } else if (kind === "rest") {
      setBlocks((prev) => [
        ...prev,
        {
          id: makeBlockId(),
          label: "Pause",
          durationSec: 120,
          mode: "erg",
          targetFtpPct: 50,
        },
      ]);
    } else {
      setBlocks((prev) => [
        ...prev,
        {
          id: makeBlockId(),
          label: "Belastung",
          durationSec: 180,
          mode: "erg",
          targetFtpPct: 90,
        },
      ]);
    }
  };

  const handleAppendSeries = () => {
    const reps = Math.max(1, Math.min(40, Math.round(genReps)));
    const workDur = Math.max(1, Math.round(genWorkSec));
    const restDur = Math.max(0, Math.round(genRestSec));
    const breakDur = Math.max(0, Math.round(genSeriesBreakSec));

    const generated: WorkoutBlock[] = [];
    for (let i = 1; i <= reps; i++) {
      const workBlock: WorkoutBlock =
        genWorkMode === "slope"
          ? {
              id: makeBlockId(),
              label: `${genWorkIsSprint ? "Sprint" : "Steigung"} ${i}/${reps}`,
              durationSec: workDur,
              mode: "slope",
              ...(genWorkUseSprintGear
                ? { useSprintGear: true }
                : { targetGradePct: genWorkGrade, preSwitchGradePct: genWorkGrade }),
              ...(genWorkIsSprint ? { isSprint: true, cueText: "All-Out!" } : {}),
            }
          : {
              id: makeBlockId(),
              label: `Intervall ${i}/${reps}`,
              durationSec: workDur,
              mode: "erg",
              targetFtpPct: Math.max(20, Math.min(300, Math.round(genWorkFtpPct))),
              ...(genWorkIsSprint ? { isSprint: true } : {}),
            };
      generated.push(workBlock);

      if (restDur > 0 && (i < reps || breakDur === 0)) {
        generated.push({
          id: makeBlockId(),
          label: `Pause ${i}/${reps}`,
          durationSec: restDur,
          mode: "erg",
          targetFtpPct: Math.max(20, Math.min(120, Math.round(genRestFtpPct))),
        });
      }
    }

    if (breakDur > 0) {
      generated.push({
        id: makeBlockId(),
        label: "Serienpause",
        durationSec: breakDur,
        mode: "erg",
        targetFtpPct: 50,
      });
    }

    setBlocks((prev) => [...prev, ...generated]);
  };

  const handleModeChange = (index: number, nextMode: WorkoutMode) => {
    if (nextMode === "slope") {
      updateBlock(index, {
        mode: "slope",
        targetFtpPct: undefined,
        targetWatts: undefined,
        useSprintGear: true,
        targetGradePct: undefined,
      });
    } else {
      updateBlock(index, {
        mode: "erg",
        targetFtpPct: 65,
        targetWatts: undefined,
        useSprintGear: undefined,
        targetGradePct: undefined,
        preSwitchGradePct: undefined,
        isSprint: undefined,
      });
    }
  };

  const handleSave = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Bitte gib einen Namen für das Workout ein.");
      return;
    }
    if (blocks.length === 0) {
      setError("Füge mindestens einen Trainingsblock hinzu.");
      return;
    }
    const invalidIdx = blocks.findIndex(
      (b) => !Number.isFinite(b.durationSec) || b.durationSec <= 0,
    );
    if (invalidIdx >= 0) {
      setError(`Block ${invalidIdx + 1} braucht eine Dauer > 0 Sekunden.`);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        id: initialDraft.id ?? makeWorkoutId(),
        name: trimmedName,
        category,
        source: initialDraft.source,
        definition: previewDefinition,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-3.5">
          <div>
            <h2 className="text-lg font-semibold text-white">
              {initialDraft.isNew ? "Neues Workout erstellen" : "Workout bearbeiten"}
            </h2>
            <p className="text-xs text-zinc-400">
              Strukturelle Blöcke (ERG / Slope) · {blocks.length} Blöcke ·{" "}
              <span className="tabular-nums text-zinc-200">
                {formatDuration(totalSec)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Schliessen"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
          {error ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          ) : null}

          {/* Metadata */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <label className="sm:col-span-6">
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Name
              </div>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="z. B. Meine Antritts-Einheit"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
              />
            </label>
            <label className="sm:col-span-3">
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Kategorie
              </div>
              <div className="relative">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as WorkoutCategory)}
                  className="w-full appearance-none rounded-lg border border-zinc-700 bg-zinc-950 pl-3 pr-9 py-2 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
                >
                  <option value="custom" className="bg-zinc-900 text-zinc-100">
                    Eigene
                  </option>
                  <option value="radball" className="bg-zinc-900 text-zinc-100">
                    Radball
                  </option>
                  <option value="endurance" className="bg-zinc-900 text-zinc-100">
                    Ausdauer
                  </option>
                  <option value="diagnostic" className="bg-zinc-900 text-zinc-100">
                    Diagnostik
                  </option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              </div>
            </label>
            <div className="sm:col-span-3">
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Gesamtdauer
              </div>
              <div className="tabular-nums rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-sm font-bold text-amber-300">
                {formatDuration(totalSec)}
              </div>
            </div>
            <label className="sm:col-span-12">
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Beschreibung (optional)
              </div>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Kurze Notiz zum Ziel der Einheit…"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
              />
            </label>
          </div>

          {/* Live profile chart preview */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
            {blocks.length > 0 ? (
              <WorkoutProfileChart
                definition={previewDefinition}
                ftpWatts={ftpWatts}
                height={96}
              />
            ) : (
              <div className="flex h-24 items-center justify-center text-xs text-zinc-500">
                Füge Blöcke hinzu, um die Vorschau zu sehen.
              </div>
            )}
          </div>

          {/* Quick Add + Series Generator */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => addQuickBlock("erg")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25"
                >
                  <Plus className="h-3.5 w-3.5" />
                  ERG-Block
                </button>
                <button
                  type="button"
                  onClick={() => addQuickBlock("sprint")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Sprint-Block
                </button>
                <button
                  type="button"
                  onClick={() => addQuickBlock("rest")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Pause
                </button>
              </div>

              <button
                type="button"
                onClick={() => setGenOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-amber-500/50 hover:text-amber-200"
              >
                <Repeat className="h-3.5 w-3.5 text-amber-400" />
                <span>Serien-/Intervall-Generator</span>
                {genOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {genOpen ? (
              <div className="space-y-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label>
                    <div className="mb-1 text-[10px] uppercase text-zinc-400">
                      Wiederholungen
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={genReps}
                      onChange={(e) => setGenReps(Number(e.target.value) || 1)}
                      className="tabular-nums w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100"
                    />
                  </label>
                  <label>
                    <div className="mb-1 text-[10px] uppercase text-zinc-400">
                      Belastung (Sek.)
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={3600}
                      value={genWorkSec}
                      onChange={(e) => setGenWorkSec(Number(e.target.value) || 1)}
                      className="tabular-nums w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100"
                    />
                  </label>
                  <label>
                    <div className="mb-1 text-[10px] uppercase text-zinc-400">
                      Pause (Sek.)
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={1800}
                      value={genRestSec}
                      onChange={(e) => setGenRestSec(Number(e.target.value) || 0)}
                      className="tabular-nums w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100"
                    />
                  </label>
                  <label>
                    <div className="mb-1 text-[10px] uppercase text-zinc-400">
                      Pause (% FTP)
                    </div>
                    <input
                      type="number"
                      min={20}
                      max={100}
                      value={genRestFtpPct}
                      onChange={(e) =>
                        setGenRestFtpPct(Number(e.target.value) || 50)
                      }
                      className="tabular-nums w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <label>
                    <div className="mb-1 text-[10px] uppercase text-zinc-400">
                      Belastungs-Modus
                    </div>
                    <div className="relative">
                      <select
                        value={genWorkMode}
                        onChange={(e) =>
                          setGenWorkMode(e.target.value as "slope" | "erg")
                        }
                        className="appearance-none rounded border border-zinc-700 bg-zinc-950 pl-2.5 pr-7 py-1 text-zinc-100 focus:border-amber-500 focus:outline-none"
                      >
                        <option value="slope" className="bg-zinc-900 text-zinc-100">
                          Slope (Sprint / Steigung)
                        </option>
                        <option value="erg" className="bg-zinc-900 text-zinc-100">
                          ERG (% FTP)
                        </option>
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                    </div>
                  </label>

                  {genWorkMode === "slope" ? (
                    <>
                      <label className="flex items-center gap-1.5 pb-1 text-zinc-300">
                        <input
                          type="checkbox"
                          checked={genWorkUseSprintGear}
                          onChange={(e) =>
                            setGenWorkUseSprintGear(e.target.checked)
                          }
                          className="accent-amber-500"
                        />
                        <span>
                          Sprintgang (+{sprintGearGrade.toFixed(1)} %)
                        </span>
                      </label>
                      {!genWorkUseSprintGear ? (
                        <label>
                          <div className="mb-1 text-[10px] uppercase text-zinc-400">
                            Steigung (%)
                          </div>
                          <input
                            type="number"
                            min={-2}
                            max={20}
                            step={0.5}
                            value={genWorkGrade}
                            onChange={(e) =>
                              setGenWorkGrade(Number(e.target.value) || 0)
                            }
                            className="tabular-nums w-20 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100"
                          />
                        </label>
                      ) : null}
                    </>
                  ) : (
                    <label>
                      <div className="mb-1 text-[10px] uppercase text-zinc-400">
                        Ziel (% FTP)
                      </div>
                      <input
                        type="number"
                        min={20}
                        max={300}
                        value={genWorkFtpPct}
                        onChange={(e) =>
                          setGenWorkFtpPct(Number(e.target.value) || 100)
                        }
                        className="tabular-nums w-20 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100"
                      />
                    </label>
                  )}

                  <label>
                    <div className="mb-1 text-[10px] uppercase text-zinc-400">
                      Serienpause (Sek.)
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={1800}
                      value={genSeriesBreakSec}
                      onChange={(e) =>
                        setGenSeriesBreakSec(Number(e.target.value) || 0)
                      }
                      className="tabular-nums w-24 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100"
                    />
                  </label>

                  <label className="flex items-center gap-1.5 pb-1 text-zinc-300">
                    <input
                      type="checkbox"
                      checked={genWorkIsSprint}
                      onChange={(e) => setGenWorkIsSprint(e.target.checked)}
                      className="accent-amber-500"
                    />
                    <span>Als Sprint werten</span>
                  </label>

                  <button
                    type="button"
                    onClick={handleAppendSeries}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-zinc-950 transition hover:bg-amber-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Serie hinzufügen
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Editable block list */}
          <div className="space-y-2">
            {blocks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 py-8 text-center text-xs text-zinc-500">
                Keine Blöcke vorhanden. Nutze die Buttons oben oder den
                Serien-Generator.
              </div>
            ) : (
              blocks.map((block, idx) => {
                const mins = Math.floor(block.durationSec / 60);
                const secs = block.durationSec % 60;
                const isSlope = block.mode === "slope";
                const usesFixedWatts =
                  !isSlope && typeof block.targetWatts === "number";
                const usesSprintGear = isSlope && Boolean(block.useSprintGear);
                const approxWatts = usesFixedWatts
                  ? Math.round(block.targetWatts ?? 0)
                  : Math.round((ftpWatts * (block.targetFtpPct ?? 60)) / 100);

                return (
                  <div
                    key={block.id}
                    className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular-nums w-6 text-zinc-500">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        value={block.label}
                        onChange={(e) =>
                          updateBlock(idx, { label: e.target.value })
                        }
                        placeholder="Bezeichnung"
                        className="min-w-[140px] flex-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-zinc-100 focus:border-amber-500 focus:outline-none"
                      />

                      {/* Duration */}
                      <div className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 tabular-nums">
                        <input
                          type="number"
                          min={0}
                          max={240}
                          value={mins}
                          onChange={(e) =>
                            setBlockDurationPart(idx, "min", e.target.value)
                          }
                          className="w-10 bg-transparent text-right text-zinc-100 focus:outline-none"
                          aria-label="Minuten"
                        />
                        <span className="text-zinc-500">m</span>
                        <input
                          type="number"
                          min={0}
                          max={59}
                          value={secs}
                          onChange={(e) =>
                            setBlockDurationPart(idx, "sec", e.target.value)
                          }
                          className="w-10 bg-transparent text-right text-zinc-100 focus:outline-none"
                          aria-label="Sekunden"
                        />
                        <span className="text-zinc-500">s</span>
                      </div>

                      {/* Mode */}
                      <div className="relative">
                        <select
                          value={isSlope ? "slope" : "erg"}
                          onChange={(e) =>
                            handleModeChange(idx, e.target.value as WorkoutMode)
                          }
                          className={`appearance-none rounded border pl-2.5 pr-7 py-1 font-medium focus:outline-none ${
                            isSlope
                              ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                              : "border-sky-500/40 bg-sky-500/15 text-sky-200"
                          }`}
                        >
                          <option value="erg" className="bg-zinc-900 text-zinc-100">
                            ERG
                          </option>
                          <option value="slope" className="bg-zinc-900 text-zinc-100">
                            Slope
                          </option>
                        </select>
                        <ChevronDown
                          className={`pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                            isSlope ? "text-amber-300" : "text-sky-300"
                          }`}
                        />
                      </div>

                      {/* Target */}
                      {isSlope ? (
                        <div className="flex items-center gap-1.5">
                          <div className="relative">
                            <select
                              value={usesSprintGear ? "gear" : "grade"}
                              onChange={(e) => {
                                if (e.target.value === "gear") {
                                  updateBlock(idx, {
                                    useSprintGear: true,
                                    targetGradePct: undefined,
                                    preSwitchGradePct: undefined,
                                  });
                                } else {
                                  updateBlock(idx, {
                                    useSprintGear: false,
                                    targetGradePct: sprintGearGrade,
                                    preSwitchGradePct: sprintGearGrade,
                                  });
                                }
                              }}
                              className="appearance-none rounded border border-zinc-800 bg-zinc-900 pl-2.5 pr-7 py-1 text-zinc-200 focus:border-amber-500 focus:outline-none"
                            >
                              <option value="gear" className="bg-zinc-900 text-zinc-100">
                                Sprintgang (+{sprintGearGrade.toFixed(1)} %)
                              </option>
                              <option value="grade" className="bg-zinc-900 text-zinc-100">
                                Steigung %
                              </option>
                            </select>
                            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                          </div>
                          {!usesSprintGear ? (
                            <label className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 tabular-nums">
                              <input
                                type="number"
                                min={-2}
                                max={20}
                                step={0.5}
                                value={block.targetGradePct ?? 0}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  if (!Number.isFinite(val)) return;
                                  updateBlock(idx, {
                                    targetGradePct: val,
                                    preSwitchGradePct: val,
                                  });
                                }}
                                className="w-12 bg-transparent text-right text-amber-200 focus:outline-none"
                              />
                              <span className="text-zinc-500">%</span>
                            </label>
                          ) : null}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (usesFixedWatts) {
                                const pct = Math.max(
                                  20,
                                  Math.min(
                                    300,
                                    Math.round(
                                      ((block.targetWatts ?? 150) /
                                        Math.max(50, ftpWatts)) *
                                        100,
                                    ),
                                  ),
                                );
                                updateBlock(idx, {
                                  targetWatts: undefined,
                                  targetFtpPct: pct,
                                });
                              } else {
                                updateBlock(idx, {
                                  targetWatts: approxWatts,
                                  targetFtpPct: undefined,
                                });
                              }
                            }}
                            className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-300 hover:border-zinc-600"
                            title="Zwischen % FTP und festen Watt umschalten"
                          >
                            {usesFixedWatts ? "W" : "% FTP"}
                          </button>
                          <label className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 tabular-nums">
                            <input
                              type="number"
                              min={usesFixedWatts ? 30 : 20}
                              max={usesFixedWatts ? 1500 : 300}
                              value={
                                usesFixedWatts
                                  ? Math.round(block.targetWatts ?? 150)
                                  : Math.round(block.targetFtpPct ?? 60)
                              }
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (!Number.isFinite(val)) return;
                                if (usesFixedWatts) {
                                  updateBlock(idx, {
                                    targetWatts: Math.max(30, Math.round(val)),
                                  });
                                } else {
                                  updateBlock(idx, {
                                    targetFtpPct: Math.max(
                                      20,
                                      Math.min(300, Math.round(val)),
                                    ),
                                  });
                                }
                              }}
                              className="w-12 bg-transparent text-right text-sky-200 focus:outline-none"
                            />
                            <span className="text-zinc-500">
                              {usesFixedWatts ? "W" : "%"}
                            </span>
                          </label>
                          {!usesFixedWatts ? (
                            <span className="tabular-nums text-[10px] text-zinc-500">
                              ({approxWatts} W)
                            </span>
                          ) : null}
                        </div>
                      )}

                      {/* Row actions */}
                      <div className="ml-auto flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveBlock(idx, -1)}
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
                          title="Nach oben"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === blocks.length - 1}
                          onClick={() => moveBlock(idx, 1)}
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
                          title="Nach unten"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateBlock(idx)}
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                          title="Block duplizieren"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeBlock(idx)}
                          className="rounded p-1 text-zinc-500 hover:bg-rose-950/60 hover:text-rose-300"
                          title="Block löschen"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Optional details row */}
                    <div className="flex flex-wrap items-center gap-3 pl-8 text-[11px] text-zinc-400">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={Boolean(block.isSprint)}
                          onChange={(e) =>
                            updateBlock(idx, {
                              isSprint: e.target.checked || undefined,
                            })
                          }
                          className="accent-amber-500"
                        />
                        <span>Sprint</span>
                      </label>
                      <label className="flex items-center gap-1">
                        <span>Ziel-RPM:</span>
                        <input
                          type="number"
                          min={20}
                          max={160}
                          placeholder="—"
                          value={block.cadenceTargetRpm ?? ""}
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            updateBlock(idx, {
                              cadenceTargetRpm:
                                raw === "" ? undefined : Math.round(Number(raw)),
                            });
                          }}
                          className="tabular-nums w-12 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-zinc-200 placeholder:text-zinc-600"
                        />
                      </label>
                      <label className="flex min-w-[180px] flex-1 items-center gap-1.5">
                        <span>Cue:</span>
                        <input
                          type="text"
                          placeholder="Optionaler Hinweis beim Blockstart…"
                          value={block.cueText ?? ""}
                          onChange={(e) =>
                            updateBlock(idx, {
                              cueText: e.target.value || undefined,
                            })
                          }
                          className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-zinc-200 placeholder:text-zinc-600"
                        />
                      </label>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-zinc-800 px-6 py-3.5">
          <button
            type="button"
            data-nav-cancel="true"
            onClick={onClose}
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
          >
            Abbrechen
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? "Speichert…" : "Workout speichern"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
