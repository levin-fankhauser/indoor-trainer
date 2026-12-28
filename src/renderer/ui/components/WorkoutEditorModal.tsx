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
      <div className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-ink-primary/12 bg-surface-card">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-ink-primary/8 px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="workout-editor-title"
                className="text-lg font-medium text-ink-primary"
              >
                {initialDraft.isNew ? "Neues Workout" : "Workout bearbeiten"}
              </h2>
              {isDirty ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-accent">
                  <StatusDot tone="accent" />
                  <span>Ungespeichert</span>
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-secondary">
              {blocks.length} Blöcke · {formatDuration(totalSec)}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRequestClose}
            className="rounded-lg p-1.5 text-ink-secondary transition-colors duration-150 ease-ui hover:bg-surface-elevated hover:text-ink-primary"
            aria-label="Schliessen"
          >
            <X strokeWidth={1.5} className="size-4" />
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
                  className="h-7 rounded-md border border-ink-primary/[0.14] bg-surface-elevated px-3 font-medium text-ink-primary hover:bg-[#2c2c2f]"
                >
                  Weiter bearbeiten
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-7 rounded-md bg-danger px-3 font-medium text-white hover:opacity-90"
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
              <div className="mb-1.5 text-xs text-ink-secondary">Name</div>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="z. B. Meine Antritts-Einheit"
                className="h-9 w-full rounded-lg border border-ink-primary/35 bg-surface-canvas px-3 text-sm text-ink-primary placeholder:text-ink-muted"
              />
            </label>
            <label className="sm:col-span-3">
              <div className="mb-1.5 text-xs text-ink-secondary">Kategorie</div>
              <div className="relative">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as WorkoutCategory)}
                  className="h-9 w-full appearance-none rounded-lg border border-ink-primary/35 bg-surface-canvas pr-8 pl-3 text-sm text-ink-primary"
                >
                  <option value="custom" className="bg-surface-card text-ink-primary">
                    Eigene
                  </option>
                  <option value="radball" className="bg-surface-card text-ink-primary">
                    Radball
                  </option>
                  <option
                    value="endurance"
                    className="bg-surface-card text-ink-primary"
                  >
                    Ausdauer
                  </option>
                  <option
                    value="diagnostic"
                    className="bg-surface-card text-ink-primary"
                  >
                    Diagnostik
                  </option>
                </select>
                <ChevronDown
                  strokeWidth={1.5}
                  className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-ink-muted"
                />
              </div>
            </label>
            <div className="sm:col-span-3">
              <div className="mb-1.5 text-xs text-ink-secondary">Gesamtdauer</div>
              <div className="flex h-9 items-center rounded-lg border border-ink-primary/8 bg-surface-canvas px-3 font-mono text-sm font-medium tabular-nums text-accent">
                {formatDuration(totalSec)}
              </div>
            </div>
            <label className="sm:col-span-12">
              <div className="mb-1.5 text-xs text-ink-secondary">
                Beschreibung (optional)
              </div>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Kurze Notiz zum Ziel der Einheit"
                className="h-9 w-full rounded-lg border border-ink-primary/35 bg-surface-canvas px-3 text-xs text-ink-primary placeholder:text-ink-muted"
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
              <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-ink-primary/10 bg-surface-sunken text-xs text-ink-muted">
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
                  className="inline-flex h-8 items-center gap-2 rounded-lg border border-ink-primary/8 bg-surface-elevated px-3 text-xs font-medium text-ink-primary transition-[border-color] duration-150 ease-ui hover:border-ink-primary/18"
                >
                  <StatusDot tone="info" />
                  <Plus strokeWidth={1.5} className="size-4 text-ink-secondary" />
                  <span>ERG-Block</span>
                </button>
                <button
                  type="button"
                  onClick={() => addQuickBlock("sprint")}
                  className="inline-flex h-8 items-center gap-2 rounded-lg border border-ink-primary/8 bg-surface-elevated px-3 text-xs font-medium text-ink-primary transition-[border-color] duration-150 ease-ui hover:border-ink-primary/18"
                >
                  <StatusDot tone="accent" />
                  <Plus strokeWidth={1.5} className="size-4 text-ink-secondary" />
                  <span>Sprint-Block</span>
                </button>
                <button
                  type="button"
                  onClick={() => addQuickBlock("rest")}
                  className="inline-flex h-8 items-center gap-2 rounded-lg border border-ink-primary/8 bg-surface-elevated px-3 text-xs font-medium text-ink-primary transition-[border-color] duration-150 ease-ui hover:border-ink-primary/18"
                >
                  <StatusDot tone="neutral" />
                  <Plus strokeWidth={1.5} className="size-4 text-ink-secondary" />
                  <span>Pause</span>
                </button>
              </div>

              <button
                type="button"
                aria-expanded={genOpen}
                onClick={() => setGenOpen((v) => !v)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink-primary/10 bg-surface-canvas px-3 text-xs font-medium text-ink-secondary transition-[border-color,color] duration-150 ease-ui hover:border-ink-primary/20 hover:text-ink-primary"
              >
                <Repeat strokeWidth={1.5} className="size-4 text-ink-secondary" />
                <span>Serien-Generator</span>
                {genOpen ? (
                  <ChevronUp strokeWidth={1.5} className="size-4" />
                ) : (
                  <ChevronDown strokeWidth={1.5} className="size-4" />
                )}
              </button>
            </div>

            {genOpen ? (
              <div className="space-y-3 rounded-xl border border-ink-primary/8 bg-surface-canvas p-4 text-xs">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label>
                    <div className="mb-1 text-xs text-ink-secondary">
                      Wiederholungen
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={genReps}
                      onChange={(e) => setGenReps(Number(e.target.value) || 1)}
                      className="h-8 w-full rounded-md border border-ink-primary/35 bg-surface-sunken px-2.5 font-mono tabular-nums text-ink-primary"
                    />
                  </label>
                  <label>
                    <div className="mb-1 text-xs text-ink-secondary">
                      Belastung (s)
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={3600}
                      value={genWorkSec}
                      onChange={(e) => setGenWorkSec(Number(e.target.value) || 1)}
                      className="h-8 w-full rounded-md border border-ink-primary/35 bg-surface-sunken px-2.5 font-mono tabular-nums text-ink-primary"
                    />
                  </label>
                  <label>
                    <div className="mb-1 text-xs text-ink-secondary">Pause (s)</div>
                    <input
                      type="number"
                      min={0}
                      max={1800}
                      value={genRestSec}
                      onChange={(e) => setGenRestSec(Number(e.target.value) || 0)}
                      className="h-8 w-full rounded-md border border-ink-primary/35 bg-surface-sunken px-2.5 font-mono tabular-nums text-ink-primary"
                    />
                  </label>
                  <label>
                    <div className="mb-1 text-xs text-ink-secondary">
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
                      className="h-8 w-full rounded-md border border-ink-primary/35 bg-surface-sunken px-2.5 font-mono tabular-nums text-ink-primary"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <label>
                    <div className="mb-1 text-xs text-ink-secondary">Modus</div>
                    <div className="relative">
                      <select
                        value={genWorkMode}
                        onChange={(e) =>
                          setGenWorkMode(e.target.value as "slope" | "erg")
                        }
                        className="h-8 appearance-none rounded-md border border-ink-primary/35 bg-surface-sunken pr-7 pl-2.5 text-ink-primary"
                      >
                        <option
                          value="slope"
                          className="bg-surface-card text-ink-primary"
                        >
                          Slope (Sprint / Steigung)
                        </option>
                        <option
                          value="erg"
                          className="bg-surface-card text-ink-primary"
                        >
                          ERG (% FTP)
                        </option>
                      </select>
                      <ChevronDown
                        strokeWidth={1.5}
                        className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-ink-muted"
                      />
                    </div>
                  </label>

                  {genWorkMode === "slope" ? (
                    <>
                      <label className="flex h-8 items-center gap-2 text-ink-secondary">
                        <input
                          type="checkbox"
                          checked={genWorkUseSprintGear}
                          onChange={(e) =>
                            setGenWorkUseSprintGear(e.target.checked)
                          }
                          className="accent-accent"
                        />
                        <span>
                          Sprintgang (+{sprintGearGrade.toFixed(1)} %)
                        </span>
                      </label>
                      {!genWorkUseSprintGear ? (
                        <label>
                          <div className="mb-1 text-xs text-ink-secondary">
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
                            className="h-8 w-20 rounded-md border border-ink-primary/10 bg-surface-sunken px-2 font-mono tabular-nums text-ink-primary"
                          />
                        </label>
                      ) : null}
                    </>
                  ) : (
                    <label>
                      <div className="mb-1 text-xs text-ink-secondary">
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
                        className="h-8 w-20 rounded-md border border-ink-primary/10 bg-surface-sunken px-2 font-mono tabular-nums text-ink-primary"
                      />
                    </label>
                  )}

                  <label>
                    <div className="mb-1 text-xs text-ink-secondary">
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
                      className="h-8 w-24 rounded-md border border-ink-primary/10 bg-surface-sunken px-2 font-mono tabular-nums text-ink-primary"
                    />
                  </label>

                  <label className="flex h-8 items-center gap-2 text-ink-secondary">
                    <input
                      type="checkbox"
                      checked={genWorkIsSprint}
                      onChange={(e) => setGenWorkIsSprint(e.target.checked)}
                      className="accent-accent"
                    />
                    <span>Als Sprint werten</span>
                  </label>

                  <button
                    type="button"
                    onClick={handleAppendSeries}
                    className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg bg-ink-primary px-3 text-xs font-medium text-surface-sunken transition-[background-color,transform] duration-150 ease-ui hover:bg-white active:scale-[0.98]"
                  >
                    <Plus strokeWidth={1.5} className="size-4" />
                    <span>Serie hinzufügen</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Editable block list */}
          <div className="space-y-2">
            {blocks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-ink-primary/10 py-8 text-center text-xs text-ink-muted">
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
                    className="space-y-2 rounded-xl border border-ink-primary/8 bg-surface-canvas p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-6 font-mono tabular-nums text-ink-muted">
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
                        className="h-8 min-w-35 flex-1 rounded-md border border-ink-primary/35 bg-surface-sunken px-2.5 text-ink-primary placeholder:text-ink-muted"
                      />

                      {/* Duration */}
                      <div className="flex h-8 items-center gap-1 rounded-md border border-ink-primary/35 bg-surface-sunken px-2 font-mono tabular-nums">
                        <input
                          type="number"
                          min={0}
                          max={240}
                          value={mins}
                          onChange={(e) =>
                            setBlockDurationPart(idx, "min", e.target.value)
                          }
                          className="w-9 bg-transparent text-right text-ink-primary"
                          aria-label={`Block ${idx + 1} Minuten`}
                        />
                        <span className="text-ink-muted">m</span>
                        <input
                          type="number"
                          min={0}
                          max={59}
                          value={secs}
                          onChange={(e) =>
                            setBlockDurationPart(idx, "sec", e.target.value)
                          }
                          className="w-9 bg-transparent text-right text-ink-primary"
                          aria-label={`Block ${idx + 1} Sekunden`}
                        />
                        <span className="text-ink-muted">s</span>
                      </div>

                      {/* Mode */}
                      <div className="relative">
                        <select
                          aria-label={`Block ${idx + 1} Modus`}
                          value={isSlope ? "slope" : "erg"}
                          onChange={(e) =>
                            handleModeChange(idx, e.target.value as WorkoutMode)
                          }
                          className={`h-8 appearance-none rounded-md border pr-7 pl-2.5 font-medium ${
                            isSlope
                              ? "border-accent/55 bg-accent/10 text-accent"
                              : "border-ink-primary/35 bg-surface-elevated text-ink-primary"
                          }`}
                        >
                          <option
                            value="erg"
                            className="bg-surface-card text-ink-primary"
                          >
                            ERG
                          </option>
                          <option
                            value="slope"
                            className="bg-surface-card text-ink-primary"
                          >
                            Slope
                          </option>
                        </select>
                        <ChevronDown
                          strokeWidth={1.5}
                          className={`pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 ${
                            isSlope ? "text-accent" : "text-ink-muted"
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
                              className="h-8 appearance-none rounded-md border border-ink-primary/35 bg-surface-sunken pr-7 pl-2.5 text-ink-primary"
                            >
                              <option
                                value="gear"
                                className="bg-surface-card text-ink-primary"
                              >
                                Sprintgang (+{sprintGearGrade.toFixed(1)} %)
                              </option>
                              <option
                                value="grade"
                                className="bg-surface-card text-ink-primary"
                              >
                                Steigung %
                              </option>
                            </select>
                            <ChevronDown
                              strokeWidth={1.5}
                              className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-ink-muted"
                            />
                          </div>
                          {!usesSprintGear ? (
                            <label className="flex h-8 items-center gap-1 rounded-md border border-ink-primary/35 bg-surface-sunken px-2 font-mono tabular-nums">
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
                                className="w-12 bg-transparent text-right text-accent"
                              />
                              <span className="text-ink-muted">%</span>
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
                            className="h-8 rounded-md border border-ink-primary/10 bg-surface-elevated px-2 font-mono text-xs text-ink-secondary transition-colors duration-150 ease-ui hover:text-ink-primary"
                            title="Zwischen % FTP und festen Watt umschalten"
                          >
                            {usesFixedWatts ? "W" : "% FTP"}
                          </button>
                          <label className="flex h-8 items-center gap-1 rounded-md border border-ink-primary/35 bg-surface-sunken px-2 font-mono tabular-nums">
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
                              className="w-12 bg-transparent text-right text-ink-primary"
                            />
                            <span className="text-ink-muted">
                              {usesFixedWatts ? "W" : "%"}
                            </span>
                          </label>
                          {!usesFixedWatts ? (
                            <span className="font-mono text-xs tabular-nums text-ink-muted">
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
                          className="rounded-sm p-1.5 text-ink-secondary transition-colors duration-150 ease-ui hover:bg-surface-elevated hover:text-ink-primary disabled:opacity-30"
                          title="Nach oben"
                        >
                          <ArrowUp strokeWidth={1.5} className="size-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === blocks.length - 1}
                          aria-label={`Block ${idx + 1} nach unten`}
                          onClick={() => moveBlock(idx, 1)}
                          className="rounded-sm p-1.5 text-ink-secondary transition-colors duration-150 ease-ui hover:bg-surface-elevated hover:text-ink-primary disabled:opacity-30"
                          title="Nach unten"
                        >
                          <ArrowDown strokeWidth={1.5} className="size-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Block ${idx + 1} duplizieren`}
                          onClick={() => duplicateBlock(idx)}
                          className="rounded-sm p-1.5 text-ink-secondary transition-colors duration-150 ease-ui hover:bg-surface-elevated hover:text-ink-primary"
                          title="Block duplizieren"
                        >
                          <Copy strokeWidth={1.5} className="size-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Block ${idx + 1} löschen`}
                          onClick={() => removeBlock(idx)}
                          className="rounded-sm p-1.5 text-ink-secondary transition-colors duration-150 ease-ui hover:bg-[#e5484d]/15 hover:text-danger-text"
                          title="Block löschen"
                        >
                          <Trash2 strokeWidth={1.5} className="size-4" />
                        </button>
                      </div>
                    </div>

                    {/* Optional details row */}
                    <div className="flex flex-wrap items-center gap-4 pl-8 text-xs text-ink-muted">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={Boolean(block.isSprint)}
                          onChange={(e) =>
                            updateBlock(idx, {
                              isSprint: e.target.checked || undefined,
                            })
                          }
                          className="accent-accent"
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
                          className="h-7 w-14 rounded-md border border-ink-primary/35 bg-surface-sunken px-2 font-mono tabular-nums text-ink-primary placeholder:text-ink-muted"
                        />
                      </label>
                      <label className="flex min-w-45 flex-1 items-center gap-1.5">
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
                          className="h-7 w-full rounded-md border border-ink-primary/35 bg-surface-sunken px-2 text-ink-primary placeholder:text-ink-muted"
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
        <div className="flex items-center justify-end gap-2 border-t border-ink-primary/8 px-6 py-4">
          <button
            type="button"
            data-nav-cancel="true"
            onClick={handleRequestClose}
            className="h-9 rounded-lg border border-ink-primary/10 bg-surface-canvas px-4 text-xs font-medium text-ink-primary transition-[border-color,background-color] duration-150 ease-ui hover:border-ink-primary/20 hover:bg-surface-elevated"
          >
            Abbrechen
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-ink-primary px-4 text-xs font-medium text-surface-sunken transition-[background-color,transform] duration-150 ease-ui hover:bg-white active:scale-[0.98] disabled:opacity-50"
          >
            <Save strokeWidth={1.5} className="size-4" />
            <span>{saving ? "Speichert" : "Workout speichern"}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
