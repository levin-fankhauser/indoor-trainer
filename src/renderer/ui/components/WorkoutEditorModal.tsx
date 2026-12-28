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
import { StatusDot } from "./Keycap";
import { Modal } from "./Modal";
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
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const initialSnapshot = useMemo(
    () =>
      JSON.stringify({
        name: initialDraft.name,
        category: initialDraft.category,
        description: initialDraft.definition.description ?? "",
        blocks: initialDraft.definition.blocks,
      }),
    [initialDraft],
  );

  const isDirty = useMemo(
    () =>
      JSON.stringify({
        name,
        category,
        description,
        blocks,
      }) !== initialSnapshot,
    [name, category, description, blocks, initialSnapshot],
  );

  const handleRequestClose = () => {
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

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
          cueText: "All-Out",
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
              ...(genWorkIsSprint ? { isSprint: true, cueText: "All-Out" } : {}),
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
      setError("Bitte gib einen Namen für das Workout ein");
      return;
    }
    if (blocks.length === 0) {
      setError("Füge mindestens einen Trainingsblock hinzu");
      return;
    }
    const invalidIdx = blocks.findIndex(
      (b) => !Number.isFinite(b.durationSec) || b.durationSec <= 0,
    );
    if (invalidIdx >= 0) {
      setError(`Block ${invalidIdx + 1} braucht eine Dauer > 0 Sekunden`);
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
    <Modal
      open
      onClose={handleRequestClose}
      labelledBy="workout-editor-title"
      maxWidthClass="max-w-4xl"
      zIndexClass="z-50"
    >
      <div className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-[#ededed]/[0.12] bg-[#19191b]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ededed]/[0.08] px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="workout-editor-title"
                className="text-lg font-medium text-[#ededed]"
              >
                {initialDraft.isNew ? "Neues Workout" : "Workout bearbeiten"}
              </h2>
              {isDirty ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-[#eab308]">
                  <StatusDot tone="accent" />
                  <span>Ungespeichert</span>
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 font-mono text-xs tabular-nums text-[#a1a1a6]">
              {blocks.length} Blöcke · {formatDuration(totalSec)}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRequestClose}
            className="rounded-lg p-1.5 text-[#a1a1a6] transition-colors duration-150 ease-(--ease-ui) hover:bg-[#232325] hover:text-[#ededed]"
            aria-label="Schliessen"
          >
            <X strokeWidth={1.5} className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {confirmDiscard ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5484d]/35 bg-[#e5484d]/10 px-4 py-3 text-xs text-[#f3a3a6]"
            >
              <span>Ungespeicherte Änderungen verwerfen?</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(false)}
                  className="h-7 rounded-[6px] border border-[#ededed]/[0.14] bg-[#232325] px-3 font-medium text-[#ededed] hover:bg-[#2c2c2f]"
                >
                  Weiter bearbeiten
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-7 rounded-[6px] bg-[#c62a2f] px-3 font-medium text-white hover:opacity-90"
                >
                  Verwerfen
                </button>
              </div>
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="rounded-xl border border-[#e5484d]/30 bg-[#e5484d]/10 px-4 py-3 text-xs text-[#f3a3a6]"
            >
              {error}
            </div>
          ) : null}

          {/* Metadata */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <label className="sm:col-span-6">
              <div className="mb-1.5 text-xs text-[#a1a1a6]">Name</div>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="z. B. Meine Antritts-Einheit"
                className="h-9 w-full rounded-lg border border-[#ededed]/35 bg-[#141415] px-3 text-sm text-[#ededed] placeholder:text-[#85858b]"
              />
            </label>
            <label className="sm:col-span-3">
              <div className="mb-1.5 text-xs text-[#a1a1a6]">Kategorie</div>
              <div className="relative">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as WorkoutCategory)}
                  className="h-9 w-full appearance-none rounded-lg border border-[#ededed]/35 bg-[#141415] pr-8 pl-3 text-sm text-[#ededed]"
                >
                  <option value="custom" className="bg-[#19191b] text-[#ededed]">
                    Eigene
                  </option>
                  <option value="radball" className="bg-[#19191b] text-[#ededed]">
                    Radball
                  </option>
                  <option
                    value="endurance"
                    className="bg-[#19191b] text-[#ededed]"
                  >
                    Ausdauer
                  </option>
                  <option
                    value="diagnostic"
                    className="bg-[#19191b] text-[#ededed]"
                  >
                    Diagnostik
                  </option>
                </select>
                <ChevronDown
                  strokeWidth={1.5}
                  className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-[#85858b]"
                />
              </div>
            </label>
            <div className="sm:col-span-3">
              <div className="mb-1.5 text-xs text-[#a1a1a6]">Gesamtdauer</div>
              <div className="flex h-9 items-center rounded-lg border border-[#ededed]/[0.08] bg-[#141415] px-3 font-mono text-sm font-medium tabular-nums text-[#eab308]">
                {formatDuration(totalSec)}
              </div>
            </div>
            <label className="sm:col-span-12">
              <div className="mb-1.5 text-xs text-[#a1a1a6]">
                Beschreibung (optional)
              </div>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Kurze Notiz zum Ziel der Einheit"
                className="h-9 w-full rounded-lg border border-[#ededed]/35 bg-[#141415] px-3 text-xs text-[#ededed] placeholder:text-[#85858b]"
              />
            </label>
          </div>

          {/* Live profile chart preview */}
          <div>
            {blocks.length > 0 ? (
              <WorkoutProfileChart
                definition={previewDefinition}
                ftpWatts={ftpWatts}
                height={100}
              />
            ) : (
              <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-[#ededed]/[0.1] bg-[#0f0f10] text-xs text-[#85858b]">
                Füge Blöcke hinzu, um die Vorschau zu sehen
              </div>
            )}
          </div>

          {/* Quick Add + Series Generator */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => addQuickBlock("erg")}
                  className="inline-flex h-8 items-center gap-2 rounded-lg border border-[#ededed]/[0.08] bg-[#232325] px-3 text-xs font-medium text-[#ededed] transition-[border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.18]"
                >
                  <StatusDot tone="info" />
                  <Plus strokeWidth={1.5} className="h-4 w-4 text-[#a1a1a6]" />
                  <span>ERG-Block</span>
                </button>
                <button
                  type="button"
                  onClick={() => addQuickBlock("sprint")}
                  className="inline-flex h-8 items-center gap-2 rounded-lg border border-[#ededed]/[0.08] bg-[#232325] px-3 text-xs font-medium text-[#ededed] transition-[border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.18]"
                >
                  <StatusDot tone="accent" />
                  <Plus strokeWidth={1.5} className="h-4 w-4 text-[#a1a1a6]" />
                  <span>Sprint-Block</span>
                </button>
                <button
                  type="button"
                  onClick={() => addQuickBlock("rest")}
                  className="inline-flex h-8 items-center gap-2 rounded-lg border border-[#ededed]/[0.08] bg-[#232325] px-3 text-xs font-medium text-[#ededed] transition-[border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.18]"
                >
                  <StatusDot tone="neutral" />
                  <Plus strokeWidth={1.5} className="h-4 w-4 text-[#a1a1a6]" />
                  <span>Pause</span>
                </button>
              </div>

              <button
                type="button"
                aria-expanded={genOpen}
                onClick={() => setGenOpen((v) => !v)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.1] bg-[#141415] px-3 text-xs font-medium text-[#a1a1a6] transition-[border-color,color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2] hover:text-[#ededed]"
              >
                <Repeat strokeWidth={1.5} className="h-4 w-4 text-[#a1a1a6]" />
                <span>Serien-Generator</span>
                {genOpen ? (
                  <ChevronUp strokeWidth={1.5} className="h-4 w-4" />
                ) : (
                  <ChevronDown strokeWidth={1.5} className="h-4 w-4" />
                )}
              </button>
            </div>

            {genOpen ? (
              <div className="space-y-3 rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-4 text-xs">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label>
                    <div className="mb-1 text-xs text-[#a1a1a6]">
                      Wiederholungen
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={genReps}
                      onChange={(e) => setGenReps(Number(e.target.value) || 1)}
                      className="h-8 w-full rounded-[6px] border border-[#ededed]/35 bg-[#0f0f10] px-2.5 font-mono tabular-nums text-[#ededed]"
                    />
                  </label>
                  <label>
                    <div className="mb-1 text-xs text-[#a1a1a6]">
                      Belastung (s)
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={3600}
                      value={genWorkSec}
                      onChange={(e) => setGenWorkSec(Number(e.target.value) || 1)}
                      className="h-8 w-full rounded-[6px] border border-[#ededed]/35 bg-[#0f0f10] px-2.5 font-mono tabular-nums text-[#ededed]"
                    />
                  </label>
                  <label>
                    <div className="mb-1 text-xs text-[#a1a1a6]">Pause (s)</div>
                    <input
                      type="number"
                      min={0}
                      max={1800}
                      value={genRestSec}
                      onChange={(e) => setGenRestSec(Number(e.target.value) || 0)}
                      className="h-8 w-full rounded-[6px] border border-[#ededed]/35 bg-[#0f0f10] px-2.5 font-mono tabular-nums text-[#ededed]"
                    />
                  </label>
                  <label>
                    <div className="mb-1 text-xs text-[#a1a1a6]">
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
                      className="h-8 w-full rounded-[6px] border border-[#ededed]/35 bg-[#0f0f10] px-2.5 font-mono tabular-nums text-[#ededed]"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <label>
                    <div className="mb-1 text-xs text-[#a1a1a6]">Modus</div>
                    <div className="relative">
                      <select
                        value={genWorkMode}
                        onChange={(e) =>
                          setGenWorkMode(e.target.value as "slope" | "erg")
                        }
                        className="h-8 appearance-none rounded-[6px] border border-[#ededed]/35 bg-[#0f0f10] pr-7 pl-2.5 text-[#ededed]"
                      >
                        <option
                          value="slope"
                          className="bg-[#19191b] text-[#ededed]"
                        >
                          Slope (Sprint / Steigung)
                        </option>
                        <option
                          value="erg"
                          className="bg-[#19191b] text-[#ededed]"
                        >
                          ERG (% FTP)
                        </option>
                      </select>
                      <ChevronDown
                        strokeWidth={1.5}
                        className="pointer-events-none absolute top-1/2 right-2 h-4 w-4 -translate-y-1/2 text-[#85858b]"
                      />
                    </div>
                  </label>

                  {genWorkMode === "slope" ? (
                    <>
                      <label className="flex h-8 items-center gap-2 text-[#a1a1a6]">
                        <input
                          type="checkbox"
                          checked={genWorkUseSprintGear}
                          onChange={(e) =>
                            setGenWorkUseSprintGear(e.target.checked)
                          }
                          className="accent-[#eab308]"
                        />
                        <span>
                          Sprintgang (+{sprintGearGrade.toFixed(1)} %)
                        </span>
                      </label>
                      {!genWorkUseSprintGear ? (
                        <label>
                          <div className="mb-1 text-xs text-[#a1a1a6]">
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
                            className="h-8 w-20 rounded-[6px] border border-[#ededed]/[0.1] bg-[#0f0f10] px-2 font-mono tabular-nums text-[#ededed]"
                          />
                        </label>
                      ) : null}
                    </>
                  ) : (
                    <label>
                      <div className="mb-1 text-xs text-[#a1a1a6]">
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
                        className="h-8 w-20 rounded-[6px] border border-[#ededed]/[0.1] bg-[#0f0f10] px-2 font-mono tabular-nums text-[#ededed]"
                      />
                    </label>
                  )}

                  <label>
                    <div className="mb-1 text-xs text-[#a1a1a6]">
                      Serienpause (s)
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={1800}
                      value={genSeriesBreakSec}
                      onChange={(e) =>
                        setGenSeriesBreakSec(Number(e.target.value) || 0)
                      }
                      className="h-8 w-24 rounded-[6px] border border-[#ededed]/[0.1] bg-[#0f0f10] px-2 font-mono tabular-nums text-[#ededed]"
                    />
                  </label>

                  <label className="flex h-8 items-center gap-2 text-[#a1a1a6]">
                    <input
                      type="checkbox"
                      checked={genWorkIsSprint}
                      onChange={(e) => setGenWorkIsSprint(e.target.checked)}
                      className="accent-[#eab308]"
                    />
                    <span>Als Sprint werten</span>
                  </label>

                  <button
                    type="button"
                    onClick={handleAppendSeries}
                    className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#ededed] px-3 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white active:scale-[0.98]"
                  >
                    <Plus strokeWidth={1.5} className="h-4 w-4" />
                    <span>Serie hinzufügen</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Editable block list */}
          <div className="space-y-2">
            {blocks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#ededed]/[0.1] py-8 text-center text-xs text-[#85858b]">
                Keine Blöcke vorhanden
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
                    className="space-y-2 rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-6 font-mono tabular-nums text-[#85858b]">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        aria-label={`Block ${idx + 1} Bezeichnung`}
                        value={block.label}
                        onChange={(e) =>
                          updateBlock(idx, { label: e.target.value })
                        }
                        placeholder="Bezeichnung"
                        className="h-8 min-w-[140px] flex-1 rounded-[6px] border border-[#ededed]/35 bg-[#0f0f10] px-2.5 text-[#ededed] placeholder:text-[#85858b]"
                      />

                      {/* Duration */}
                      <div className="flex h-8 items-center gap-1 rounded-[6px] border border-[#ededed]/35 bg-[#0f0f10] px-2 font-mono tabular-nums">
                        <input
                          type="number"
                          min={0}
                          max={240}
                          value={mins}
                          onChange={(e) =>
                            setBlockDurationPart(idx, "min", e.target.value)
                          }
                          className="w-9 bg-transparent text-right text-[#ededed]"
                          aria-label={`Block ${idx + 1} Minuten`}
                        />
                        <span className="text-[#85858b]">m</span>
                        <input
                          type="number"
                          min={0}
                          max={59}
                          value={secs}
                          onChange={(e) =>
                            setBlockDurationPart(idx, "sec", e.target.value)
                          }
                          className="w-9 bg-transparent text-right text-[#ededed]"
                          aria-label={`Block ${idx + 1} Sekunden`}
                        />
                        <span className="text-[#85858b]">s</span>
                      </div>

                      {/* Mode */}
                      <div className="relative">
                        <select
                          aria-label={`Block ${idx + 1} Modus`}
                          value={isSlope ? "slope" : "erg"}
                          onChange={(e) =>
                            handleModeChange(idx, e.target.value as WorkoutMode)
                          }
                          className={`h-8 appearance-none rounded-[6px] border pr-7 pl-2.5 font-medium ${
                            isSlope
                              ? "border-[#eab308]/55 bg-[#eab308]/10 text-[#eab308]"
                              : "border-[#ededed]/35 bg-[#232325] text-[#ededed]"
                          }`}
                        >
                          <option
                            value="erg"
                            className="bg-[#19191b] text-[#ededed]"
                          >
                            ERG
                          </option>
                          <option
                            value="slope"
                            className="bg-[#19191b] text-[#ededed]"
                          >
                            Slope
                          </option>
                        </select>
                        <ChevronDown
                          strokeWidth={1.5}
                          className={`pointer-events-none absolute top-1/2 right-2 h-4 w-4 -translate-y-1/2 ${
                            isSlope ? "text-[#eab308]" : "text-[#85858b]"
                          }`}
                        />
                      </div>

                      {/* Target */}
                      {isSlope ? (
                        <div className="flex items-center gap-1.5">
                          <div className="relative">
                            <select
                              aria-label={`Block ${idx + 1} Slope-Quelle`}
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
                              className="h-8 appearance-none rounded-[6px] border border-[#ededed]/35 bg-[#0f0f10] pr-7 pl-2.5 text-[#ededed]"
                            >
                              <option
                                value="gear"
                                className="bg-[#19191b] text-[#ededed]"
                              >
                                Sprintgang (+{sprintGearGrade.toFixed(1)} %)
                              </option>
                              <option
                                value="grade"
                                className="bg-[#19191b] text-[#ededed]"
                              >
                                Steigung %
                              </option>
                            </select>
                            <ChevronDown
                              strokeWidth={1.5}
                              className="pointer-events-none absolute top-1/2 right-2 h-4 w-4 -translate-y-1/2 text-[#85858b]"
                            />
                          </div>
                          {!usesSprintGear ? (
                            <label className="flex h-8 items-center gap-1 rounded-[6px] border border-[#ededed]/35 bg-[#0f0f10] px-2 font-mono tabular-nums">
                              <input
                                type="number"
                                min={-2}
                                max={20}
                                step={0.5}
                                aria-label={`Block ${idx + 1} Steigung in Prozent`}
                                value={block.targetGradePct ?? 0}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  if (!Number.isFinite(val)) return;
                                  updateBlock(idx, {
                                    targetGradePct: val,
                                    preSwitchGradePct: val,
                                  });
                                }}
                                className="w-12 bg-transparent text-right text-[#eab308]"
                              />
                              <span className="text-[#85858b]">%</span>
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
                            className="h-8 rounded-[6px] border border-[#ededed]/[0.1] bg-[#232325] px-2 font-mono text-xs text-[#a1a1a6] transition-colors duration-150 ease-(--ease-ui) hover:text-[#ededed]"
                            title="Zwischen % FTP und festen Watt umschalten"
                          >
                            {usesFixedWatts ? "W" : "% FTP"}
                          </button>
                          <label className="flex h-8 items-center gap-1 rounded-[6px] border border-[#ededed]/35 bg-[#0f0f10] px-2 font-mono tabular-nums">
                            <input
                              type="number"
                              min={usesFixedWatts ? 30 : 20}
                              max={usesFixedWatts ? 1500 : 300}
                              aria-label={
                                usesFixedWatts
                                  ? `Block ${idx + 1} Ziel in Watt`
                                  : `Block ${idx + 1} Ziel in Prozent FTP`
                              }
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
                                    targetWatts: Math.round(val),
                                  });
                                } else {
                                  updateBlock(idx, {
                                    targetFtpPct: Math.round(val),
                                  });
                                }
                              }}
                              onBlur={() => {
                                if (usesFixedWatts) {
                                  const raw = block.targetWatts ?? 150;
                                  updateBlock(idx, {
                                    targetWatts: Math.max(
                                      30,
                                      Math.min(1500, Math.round(raw)),
                                    ),
                                  });
                                } else {
                                  const raw = block.targetFtpPct ?? 60;
                                  updateBlock(idx, {
                                    targetFtpPct: Math.max(
                                      20,
                                      Math.min(300, Math.round(raw)),
                                    ),
                                  });
                                }
                              }}
                              className="w-12 bg-transparent text-right text-[#ededed]"
                            />
                            <span className="text-[#85858b]">
                              {usesFixedWatts ? "W" : "%"}
                            </span>
                          </label>
                          {!usesFixedWatts ? (
                            <span className="font-mono text-xs tabular-nums text-[#85858b]">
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
                          aria-label={`Block ${idx + 1} nach oben`}
                          onClick={() => moveBlock(idx, -1)}
                          className="rounded p-1.5 text-[#a1a1a6] transition-colors duration-150 ease-(--ease-ui) hover:bg-[#232325] hover:text-[#ededed] disabled:opacity-30"
                          title="Nach oben"
                        >
                          <ArrowUp strokeWidth={1.5} className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === blocks.length - 1}
                          aria-label={`Block ${idx + 1} nach unten`}
                          onClick={() => moveBlock(idx, 1)}
                          className="rounded p-1.5 text-[#a1a1a6] transition-colors duration-150 ease-(--ease-ui) hover:bg-[#232325] hover:text-[#ededed] disabled:opacity-30"
                          title="Nach unten"
                        >
                          <ArrowDown strokeWidth={1.5} className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Block ${idx + 1} duplizieren`}
                          onClick={() => duplicateBlock(idx)}
                          className="rounded p-1.5 text-[#a1a1a6] transition-colors duration-150 ease-(--ease-ui) hover:bg-[#232325] hover:text-[#ededed]"
                          title="Block duplizieren"
                        >
                          <Copy strokeWidth={1.5} className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Block ${idx + 1} löschen`}
                          onClick={() => removeBlock(idx)}
                          className="rounded p-1.5 text-[#a1a1a6] transition-colors duration-150 ease-(--ease-ui) hover:bg-[#e5484d]/15 hover:text-[#f07579]"
                          title="Block löschen"
                        >
                          <Trash2 strokeWidth={1.5} className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Optional details row */}
                    <div className="flex flex-wrap items-center gap-4 pl-8 text-xs text-[#85858b]">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={Boolean(block.isSprint)}
                          onChange={(e) =>
                            updateBlock(idx, {
                              isSprint: e.target.checked || undefined,
                            })
                          }
                          className="accent-[#eab308]"
                        />
                        <span>Sprint</span>
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span>Ziel-RPM</span>
                        <input
                          type="number"
                          min={20}
                          max={160}
                          placeholder="—"
                          value={block.cadenceTargetRpm ?? ""}
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            if (raw === "") {
                              updateBlock(idx, { cadenceTargetRpm: undefined });
                              return;
                            }
                            const parsed = Number(raw);
                            if (!Number.isFinite(parsed)) return;
                            updateBlock(idx, {
                              cadenceTargetRpm: Math.round(parsed),
                            });
                          }}
                          className="h-7 w-14 rounded-[6px] border border-[#ededed]/35 bg-[#0f0f10] px-2 font-mono tabular-nums text-[#ededed] placeholder:text-[#85858b]"
                        />
                      </label>
                      <label className="flex min-w-[180px] flex-1 items-center gap-1.5">
                        <span>Cue</span>
                        <input
                          type="text"
                          placeholder="Optionaler Hinweis beim Blockstart"
                          value={block.cueText ?? ""}
                          onChange={(e) =>
                            updateBlock(idx, {
                              cueText: e.target.value || undefined,
                            })
                          }
                          className="h-7 w-full rounded-[6px] border border-[#ededed]/35 bg-[#0f0f10] px-2 text-[#ededed] placeholder:text-[#85858b]"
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
        <div className="flex items-center justify-end gap-2 border-t border-[#ededed]/[0.08] px-6 py-4">
          <button
            type="button"
            data-nav-cancel="true"
            onClick={handleRequestClose}
            className="h-9 rounded-lg border border-[#ededed]/[0.1] bg-[#141415] px-4 text-xs font-medium text-[#ededed] transition-[border-color,background-color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2] hover:bg-[#232325]"
          >
            Abbrechen
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#ededed] px-4 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-(--ease-ui) hover:bg-white active:scale-[0.98] disabled:opacity-50"
          >
            <Save strokeWidth={1.5} className="h-4 w-4" />
            <span>{saving ? "Speichert" : "Workout speichern"}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
