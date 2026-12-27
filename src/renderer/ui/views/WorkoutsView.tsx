import { useMemo, useState } from "react";
import {
  AlertCircle,
  Bluetooth,
  Clock,
  Copy,
  Download,
  Flame,
  Pencil,
  Play,
  Plus,
  SlidersHorizontal,
  Trash2,
  Upload,
  Zap,
} from "lucide-react";
import { DEFAULT_GEAR_PROFILE } from "@shared/default-mappings";
import type {
  UpsertWorkoutInput,
  WorkoutCategory,
  WorkoutRecord,
  WorkoutSource,
} from "@shared/types";
import {
  parseWorkoutFile,
  serializeWorkoutToJson,
  serializeWorkoutToZwo,
} from "@shared/workout-io";
import {
  BUILTIN_PRESET_TEMPLATES,
  buildPresetWorkout,
  formatDuration,
  getDefaultParamsForPreset,
  getTotalDurationSec,
  resolveBlockSlopeGrade,
  resolveBlockTargetWatts,
  type PresetParams,
} from "@shared/workout-presets";
import { deviceManager } from "../../ble/device-manager";
import { workoutController } from "../../engine/workout-controller";
import { useAppStore } from "../../store/app-store";
import { useBleStore } from "../../store/ble-store";
import { useWorkoutStore } from "../../store/workout-store";
import {
  WorkoutEditorModal,
  type WorkoutEditorInitialDraft,
} from "../components/WorkoutEditorModal";
import { WorkoutProfileChart } from "../components/WorkoutProfileChart";

type FilterCategory = "all" | WorkoutCategory;

const CATEGORY_LABELS: Record<FilterCategory, string> = {
  all: "Alle",
  radball: "Radball",
  endurance: "Ausdauer",
  diagnostic: "Diagnostik",
  custom: "Eigene",
};

const CATEGORY_BADGES: Record<WorkoutCategory, string> = {
  radball: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  endurance: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  diagnostic: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  custom: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
};

const SOURCE_LABELS: Record<Exclude<WorkoutSource, "builtin">, string> = {
  custom: "Eigenes",
  zwo: ".zwo",
  mrc: ".mrc",
  erg: ".erg",
  json: ".json",
};

export function WorkoutsView() {
  const settings = useAppStore((s) => s.settings);
  const gearProfiles = useAppStore((s) => s.gearProfiles);
  const workouts = useAppStore((s) => s.workouts);
  const upsertWorkout = useAppStore((s) => s.upsertWorkout);
  const deleteWorkout = useAppStore((s) => s.deleteWorkout);
  const trainerStatus = useBleStore((s) => s.trainer.status);
  const startError = useWorkoutStore((s) => s.startError);
  const setStartError = useWorkoutStore((s) => s.setStartError);
  const activeWorkoutStatus = useWorkoutStore((s) => s.status);

  const [filter, setFilter] = useState<FilterCategory>("all");
  const [selectedId, setSelectedId] = useState<string>(
    BUILTIN_PRESET_TEMPLATES[0].id,
  );
  const [paramsByPreset, setParamsByPreset] = useState<
    Record<string, PresetParams>
  >(() => {
    const initial: Record<string, PresetParams> = {};
    for (const template of BUILTIN_PRESET_TEMPLATES) {
      initial[template.id] = getDefaultParamsForPreset(template);
    }
    return initial;
  });

  const [editorDraft, setEditorDraft] =
    useState<WorkoutEditorInitialDraft | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: "ok" | "warn" | "error";
    text: string;
  } | null>(null);

  const ftpWatts = settings?.ftpWatts ?? 250;
  const activeGearProfile =
    gearProfiles.find((p) => p.id === settings?.activeGearProfileId) ??
    gearProfiles[0] ??
    DEFAULT_GEAR_PROFILE;
  const sprintGearGrade =
    activeGearProfile.grades[
      Math.max(
        0,
        Math.min(
          activeGearProfile.grades.length - 1,
          activeGearProfile.sprintGearIndex,
        ),
      )
    ] ?? 10;

  const customWorkouts = useMemo(
    () => workouts.filter((w) => w.source !== "builtin"),
    [workouts],
  );

  const visibleTemplates = useMemo(
    () =>
      BUILTIN_PRESET_TEMPLATES.filter(
        (t) => filter === "all" || t.category === filter,
      ),
    [filter],
  );

  const visibleCustom = useMemo(
    () =>
      customWorkouts.filter((w) => filter === "all" || w.category === filter),
    [customWorkouts, filter],
  );

  const selectedTemplate = BUILTIN_PRESET_TEMPLATES.find(
    (t) => t.id === selectedId,
  );
  const selectedCustom: WorkoutRecord | undefined = customWorkouts.find(
    (w) => w.id === selectedId,
  );

  const resolvedSelected = useMemo(() => {
    if (selectedTemplate) {
      const params =
        paramsByPreset[selectedTemplate.id] ??
        getDefaultParamsForPreset(selectedTemplate);
      const built = buildPresetWorkout(selectedTemplate.id, params);
      if (!built) return null;
      return {
        id: selectedTemplate.id,
        category: selectedTemplate.category,
        description:
          built.definition.description ?? selectedTemplate.shortDescription,
        title: built.title,
        definition: built.definition,
        isCustom: false,
      };
    }
    if (selectedCustom) {
      return {
        id: selectedCustom.id,
        category: selectedCustom.category,
        description: selectedCustom.definition.description ?? "Eigenes Workout",
        title: selectedCustom.name,
        definition: selectedCustom.definition,
        isCustom: true,
      };
    }
    return null;
  }, [selectedTemplate, selectedCustom, paramsByPreset]);

  const totalSec = resolvedSelected
    ? getTotalDurationSec(resolvedSelected.definition)
    : 0;
  const trainerReady = trainerStatus === "connected";

  const selectedMeta = useMemo(() => {
    if (!resolvedSelected) {
      return {
        hasPreSwitch: false,
        hasReactive: false,
        hasSprintBlocks: false,
        sprintGrade: null as number | null,
        konterGrade: null as number | null,
        zweikampfGrade: null as number | null,
      };
    }
    const { blocks, reactive } = resolvedSelected.definition;
    const hasPreSwitch = blocks.some(
      (b, i) => i > 0 && blocks[i - 1].mode === "erg" && b.mode === "slope",
    );
    const hasReactive = Boolean(reactive?.enabled && reactive.commands.length > 0);
    const firstSprint = blocks.find((b) => b.isSprint);
    const hasSprintBlocks = Boolean(firstSprint);
    const sprintGrade = firstSprint
      ? resolveBlockSlopeGrade(firstSprint, activeGearProfile)
      : null;

    let konterGrade: number | null = null;
    let zweikampfGrade: number | null = null;
    if (hasReactive && reactive) {
      const konter = reactive.commands.find((c) => c.id === "konter");
      const zweikampf = reactive.commands.find((c) => c.id === "zweikampf");
      if (konter) {
        konterGrade =
          typeof konter.gradePct === "number" ? konter.gradePct : sprintGearGrade;
      }
      if (zweikampf) {
        zweikampfGrade =
          typeof zweikampf.gradePct === "number"
            ? zweikampf.gradePct
            : sprintGearGrade + 1.5;
      }
    }

    return {
      hasPreSwitch,
      hasReactive,
      hasSprintBlocks,
      sprintGrade,
      konterGrade,
      zweikampfGrade,
    };
  }, [resolvedSelected, activeGearProfile, sprintGearGrade]);

  const formatGrade = (grade: number) =>
    `${grade > 0 ? "+" : ""}${grade.toFixed(1)} %`;

  const handleFilterChange = (nextFilter: FilterCategory) => {
    setFilter(nextFilter);
    const nextVisibleIds = [
      ...BUILTIN_PRESET_TEMPLATES.filter(
        (t) => nextFilter === "all" || t.category === nextFilter,
      ).map((t) => t.id),
      ...customWorkouts
        .filter((w) => nextFilter === "all" || w.category === nextFilter)
        .map((w) => w.id),
    ];
    if (nextVisibleIds.length > 0 && !nextVisibleIds.includes(selectedId)) {
      setSelectedId(nextVisibleIds[0]);
      setStartError(null);
    }
  };

  const handleParamChange = (
    presetId: string,
    key: string,
    value: string | number,
  ) => {
    setParamsByPreset((prev) => ({
      ...prev,
      [presetId]: {
        ...(prev[presetId] ?? {}),
        [key]: value,
      },
    }));
  };

  const handleStart = async () => {
    if (!resolvedSelected) return;
    setStartError(null);
    await workoutController.startWorkout({
      workoutId: resolvedSelected.id,
      title: resolvedSelected.title,
      definition: resolvedSelected.definition,
    });
  };

  const handleNewWorkout = () => {
    setEditorDraft({
      name: "Neues Workout",
      category: "custom",
      source: "custom",
      isNew: true,
      definition: {
        description: "",
        blocks: [
          {
            id: "starter-wu",
            label: "Warm-up",
            durationSec: 300,
            mode: "erg",
            targetFtpPct: 55,
          },
          {
            id: "starter-main",
            label: "Hauptblock",
            durationSec: 300,
            mode: "erg",
            targetFtpPct: 90,
          },
          {
            id: "starter-cd",
            label: "Cool-down",
            durationSec: 300,
            mode: "erg",
            targetFtpPct: 50,
          },
        ],
      },
    });
  };

  const handleDuplicateFromPreset = () => {
    if (!resolvedSelected) return;
    setEditorDraft({
      name: `${resolvedSelected.title} (Kopie)`,
      category: resolvedSelected.category,
      source: "custom",
      isNew: true,
      definition: {
        description: resolvedSelected.description,
        blocks: resolvedSelected.definition.blocks.map((b, i) => ({
          ...b,
          id: `copy-${i + 1}-${Date.now().toString(36)}`,
          reactiveAllowed: undefined,
        })),
      },
    });
  };

  const handleEditCustom = () => {
    if (!selectedCustom) return;
    setEditorDraft({
      id: selectedCustom.id,
      name: selectedCustom.name,
      category: selectedCustom.category,
      source:
        selectedCustom.source === "builtin" ? "custom" : selectedCustom.source,
      isNew: false,
      definition: selectedCustom.definition,
    });
  };

  const handleSaveEditor = async (input: UpsertWorkoutInput) => {
    const saved = await upsertWorkout(input);
    setSelectedId(saved.id);
    setStatusBanner({
      type: "ok",
      text: `Workout „${saved.name}“ gespeichert.`,
    });
  };

  const handleImportFile = async () => {
    setStatusBanner(null);
    try {
      const opened = await window.exportApi.openWorkoutFile();
      if (opened.cancelled) return;
      if (opened.error) {
        setStatusBanner({ type: "error", text: opened.error });
        return;
      }
      if (!opened.fileName || typeof opened.content !== "string") {
        setStatusBanner({
          type: "error",
          text: "Datei konnte nicht gelesen werden.",
        });
        return;
      }

      const draft = parseWorkoutFile(opened.fileName, opened.content);
      const id = `import-${draft.source}-${Date.now().toString(36)}`;
      const saved = await upsertWorkout({
        id,
        name: draft.name,
        category: draft.category,
        source: draft.source,
        definition: draft.definition,
      });

      setSelectedId(saved.id);
      if (filter !== "all" && filter !== saved.category) {
        setFilter("all");
      }

      if (draft.warnings.length > 0) {
        setStatusBanner({
          type: "warn",
          text: `„${saved.name}“ importiert (${draft.warnings.join(" ")})`,
        });
      } else {
        setStatusBanner({
          type: "ok",
          text: `„${saved.name}“ (${SOURCE_LABELS[draft.source]}, ${draft.definition.blocks.length} Blöcke) importiert.`,
        });
      }
    } catch (err) {
      setStatusBanner({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleExportJson = async () => {
    if (!selectedCustom) return;
    try {
      const json = serializeWorkoutToJson({
        name: selectedCustom.name,
        category: selectedCustom.category,
        definition: selectedCustom.definition,
      });
      const res = await window.exportApi.saveWorkoutJson(
        selectedCustom.name,
        json,
      );
      if (res.saved) {
        setStatusBanner({
          type: "ok",
          text: `„${selectedCustom.name}“ als JSON exportiert.`,
        });
      } else if (res.error) {
        setStatusBanner({ type: "error", text: res.error });
      }
    } catch (err) {
      setStatusBanner({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleExportZwo = async () => {
    if (!resolvedSelected) return;
    try {
      const zwo = serializeWorkoutToZwo(
        {
          name: resolvedSelected.title,
          category: resolvedSelected.category,
          definition: resolvedSelected.definition,
        },
        ftpWatts,
      );
      const res = await window.exportApi.saveWorkoutZwo(
        resolvedSelected.title,
        zwo,
      );
      if (res.saved) {
        const hasSlope = resolvedSelected.definition.blocks.some(
          (b) => b.mode === "slope",
        );
        const hasReactive = Boolean(resolvedSelected.definition.reactive?.enabled);
        if (hasSlope || hasReactive) {
          setStatusBanner({
            type: "warn",
            text: `„${resolvedSelected.title}“ als .zwo exportiert (Hinweis: Slope-/Reaktiv-Blöcke werden als MaxEffort/FreeRide angenähert).`,
          });
        } else {
          setStatusBanner({
            type: "ok",
            text: `„${resolvedSelected.title}“ als .zwo exportiert.`,
          });
        }
      } else if (res.error) {
        setStatusBanner({ type: "error", text: res.error });
      }
    } catch (err) {
      setStatusBanner({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleDeleteCustom = async (workoutId: string) => {
    await deleteWorkout(workoutId);
    setConfirmDeleteId(null);
    setSelectedId(BUILTIN_PRESET_TEMPLATES[0].id);
    setStatusBanner({ type: "ok", text: "Workout gelöscht." });
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-white">
            Workouts &amp; Presets
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Wähle ein Preset, erstelle eigene Workouts oder importiere .zwo,
            .mrc, .erg und .json.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleImportFile()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Importieren</span>
          </button>
          <button
            type="button"
            onClick={handleNewWorkout}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-400"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Neues Workout</span>
          </button>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-1 self-start">
        {(["all", "radball", "endurance", "diagnostic", "custom"] as FilterCategory[])
          .filter((cat) => cat !== "custom" || customWorkouts.length > 0)
          .map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => handleFilterChange(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                filter === cat
                  ? "bg-amber-500 text-zinc-950"
                  : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
      </div>

      {statusBanner ? (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
            statusBanner.type === "ok"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
              : statusBanner.type === "warn"
                ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                : "border-rose-500/40 bg-rose-500/10 text-rose-200"
          }`}
        >
          <span>{statusBanner.text}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-[11px] opacity-75 hover:opacity-100"
          >
            Schliessen
          </button>
        </div>
      ) : null}

      {!trainerReady ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <strong>Trainer erforderlich:</strong> Strukturierte Workouts
              starten erst, wenn der Smart-Trainer (FTMS) verbunden ist.
            </span>
          </div>
          <button
            type="button"
            onClick={() => deviceManager.connectTrainer()}
            className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            <Bluetooth className="h-3.5 w-3.5" />
            <span>Trainer verbinden</span>
          </button>
        </div>
      ) : null}

      {startError ? (
        <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs text-red-200">
          {startError}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div
          data-nav-zone="workout-list"
          className="space-y-2.5 lg:col-span-5"
        >
          {visibleCustom.map((workout) => {
            const isSelected = selectedId === workout.id;
            const durationSec = getTotalDurationSec(workout.definition);
            const srcLabel =
              workout.source === "builtin"
                ? null
                : SOURCE_LABELS[workout.source];
            return (
              <button
                key={workout.id}
                type="button"
                data-nav-item="true"
                data-selected={isSelected ? "true" : "false"}
                onClick={() => {
                  setSelectedId(workout.id);
                  setConfirmDeleteId(null);
                  setStartError(null);
                }}
                className={`w-full rounded-xl border p-3.5 text-left transition ${
                  isSelected
                    ? "border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/40"
                    : "border-zinc-800 bg-zinc-900/50 hover:border-zinc-700 hover:bg-zinc-900"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 truncate text-sm font-semibold text-zinc-100">
                    {workout.name}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {srcLabel ? (
                      <span className="rounded border border-zinc-700 bg-zinc-800/80 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                        {srcLabel}
                      </span>
                    ) : null}
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${CATEGORY_BADGES[workout.category]}`}
                    >
                      {CATEGORY_LABELS[workout.category]}
                    </span>
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-3 text-[11px] text-zinc-400">
                  <span className="flex items-center gap-1 tabular-nums">
                    <Clock className="h-3 w-3 text-zinc-500" />
                    {formatDuration(durationSec)}
                  </span>
                  <span>{workout.definition.blocks.length} Blöcke</span>
                </div>
              </button>
            );
          })}

          {visibleTemplates.map((template) => {
            const params =
              paramsByPreset[template.id] ?? getDefaultParamsForPreset(template);
            const built = buildPresetWorkout(template.id, params);
            const durationSec = built ? getTotalDurationSec(built.definition) : 0;
            const isSelected = selectedId === template.id;

            return (
              <button
                key={template.id}
                type="button"
                data-nav-item="true"
                data-selected={isSelected ? "true" : "false"}
                onClick={() => {
                  setSelectedId(template.id);
                  setConfirmDeleteId(null);
                  setStartError(null);
                }}
                className={`w-full rounded-xl border p-3.5 text-left transition ${
                  isSelected
                    ? "border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/40"
                    : "border-zinc-800 bg-zinc-900/50 hover:border-zinc-700 hover:bg-zinc-900"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-zinc-100">
                      {template.name}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-zinc-400">
                      {template.shortDescription}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${CATEGORY_BADGES[template.category]}`}
                  >
                    {CATEGORY_LABELS[template.category]}
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                    <span className="flex items-center gap-1 tabular-nums">
                      <Clock className="h-3 w-3 text-zinc-500" />
                      {formatDuration(durationSec)}
                    </span>
                    {built?.definition.reactive?.enabled ? (
                      <span className="flex items-center gap-1 text-amber-300">
                        <Zap className="h-3 w-3" />
                        Reaktiv
                      </span>
                    ) : null}
                    {built?.definition.ftpTestType ? (
                      <span className="flex items-center gap-1 text-rose-300">
                        <Flame className="h-3 w-3" />
                        FTP-Test
                      </span>
                    ) : null}
                  </div>
                  <span className="tabular-nums text-[11px] text-zinc-500">
                    {built?.definition.blocks.length ?? 0} Blöcke
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-7">
          {resolvedSelected ? (
            <div
              data-nav-zone="workout-detail"
              className="sticky top-0 space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase ${CATEGORY_BADGES[resolvedSelected.category]}`}
                    >
                      {CATEGORY_LABELS[resolvedSelected.category]}
                    </span>
                    {selectedCustom && selectedCustom.source !== "builtin" ? (
                      <span className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                        {SOURCE_LABELS[selectedCustom.source]}
                      </span>
                    ) : null}
                  </div>
                  <h2 className="mt-2 text-xl font-bold text-white">
                    {resolvedSelected.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    {resolvedSelected.description}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Gesamtdauer
                  </div>
                  <div className="tabular-nums text-2xl font-bold text-white">
                    {formatDuration(totalSec)}
                  </div>
                </div>
              </div>

              {/* Action bar for template copy / custom edit, export, delete */}
              <div className="flex flex-wrap items-center gap-2">
                {resolvedSelected.isCustom && selectedCustom ? (
                  <>
                    <button
                      type="button"
                      onClick={handleEditCustom}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Bearbeiten</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportJson()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>JSON exportieren</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportZwo()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>.zwo exportieren</span>
                    </button>
                    {confirmDeleteId === selectedCustom.id ? (
                      <div className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/50 px-2.5 py-1 text-xs">
                        <span className="text-rose-200">Löschen?</span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleDeleteCustom(selectedCustom.id)
                          }
                          className="rounded bg-rose-600 px-2 py-0.5 font-semibold text-white hover:bg-rose-500"
                        >
                          Ja
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300 hover:bg-zinc-700"
                        >
                          Nein
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedCustom.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-400 transition hover:border-rose-500/50 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Löschen</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleDuplicateFromPreset}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-amber-500/50 hover:text-amber-200"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Als Vorlage kopieren</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportZwo()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-amber-500/50 hover:text-amber-200"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>.zwo exportieren</span>
                    </button>
                  </>
                )}
              </div>

              <WorkoutProfileChart
                definition={resolvedSelected.definition}
                ftpWatts={ftpWatts}
                height={150}
              />

              {selectedTemplate && selectedTemplate.params.length > 0 ? (
                <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
                    <span>Parameter vor dem Start</span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {selectedTemplate.params.map((param) => {
                      const currentVal =
                        paramsByPreset[selectedTemplate.id]?.[param.key] ??
                        param.defaultValue;
                      return (
                        <div key={param.key} data-nav-param-group="true">
                          <div className="mb-1.5 flex items-center justify-between text-[11px] text-zinc-400">
                            <span>{param.label}</span>
                            {param.key === "sprintGradeOverride" &&
                            currentVal === "profile" ? (
                              <span className="tabular-nums text-emerald-400">
                                Gang {activeGearProfile.sprintGearIndex + 1} (
                                {sprintGearGrade > 0 ? "+" : ""}
                                {sprintGearGrade.toFixed(1)} %)
                              </span>
                            ) : null}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {param.options.map((opt) => {
                              const active = currentVal === opt.value;
                              return (
                                <button
                                  key={String(opt.value)}
                                  type="button"
                                  data-nav-param-opt="true"
                                  data-active={active ? "true" : "false"}
                                  onClick={() =>
                                    handleParamChange(
                                      selectedTemplate.id,
                                      param.key,
                                      opt.value,
                                    )
                                  }
                                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                                    active
                                      ? "border-amber-500 bg-amber-500/20 text-amber-200"
                                      : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                            {param.customNumber ? (
                              <label
                                className={`flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs transition ${
                                  typeof currentVal === "number" &&
                                  !param.options.some((o) => o.value === currentVal)
                                    ? "border-amber-500 bg-amber-500/20 text-amber-200"
                                    : "border-zinc-800 bg-zinc-900 text-zinc-400 focus-within:border-amber-500/60"
                                }`}
                              >
                                <input
                                  type="number"
                                  min={param.customNumber.min}
                                  max={param.customNumber.max}
                                  step={param.customNumber.step}
                                  placeholder={param.customNumber.placeholder}
                                  value={
                                    typeof currentVal === "number" ? currentVal : ""
                                  }
                                  onChange={(e) => {
                                    const raw = e.target.value.trim();
                                    if (raw === "") {
                                      handleParamChange(
                                        selectedTemplate.id,
                                        param.key,
                                        param.defaultValue,
                                      );
                                      return;
                                    }
                                    const parsed = Number(raw.replace(",", "."));
                                    if (!Number.isFinite(parsed)) return;
                                    const clamped = Math.max(
                                      param.customNumber!.min,
                                      Math.min(param.customNumber!.max, parsed),
                                    );
                                    handleParamChange(
                                      selectedTemplate.id,
                                      param.key,
                                      clamped,
                                    );
                                  }}
                                  className="tabular-nums w-14 bg-transparent py-0.5 text-xs font-medium text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                                />
                                <span className="text-[11px] text-zinc-500">
                                  {param.customNumber.unit}
                                </span>
                              </label>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                  <span>
                    FTP: <strong className="text-zinc-100">{ftpWatts} W</strong>
                  </span>
                  {selectedMeta.hasPreSwitch ? (
                    <>
                      <span className="text-zinc-600">·</span>
                      <span>
                        Pre-Switch:{" "}
                        <strong className="text-zinc-100">
                          {(settings?.preSwitchSec ?? 2.5).toFixed(1)} s
                        </strong>
                      </span>
                    </>
                  ) : null}
                  {selectedMeta.hasReactive &&
                  selectedMeta.konterGrade !== null &&
                  selectedMeta.zweikampfGrade !== null ? (
                    <>
                      <span className="text-zinc-600">·</span>
                      <span>
                        Konter:{" "}
                        <strong className="text-emerald-400">
                          {formatGrade(selectedMeta.konterGrade)}
                        </strong>
                      </span>
                      <span className="text-zinc-600">·</span>
                      <span>
                        Zweikampf:{" "}
                        <strong className="text-amber-300">
                          {formatGrade(selectedMeta.zweikampfGrade)}
                        </strong>
                      </span>
                    </>
                  ) : selectedMeta.hasSprintBlocks &&
                    selectedMeta.sprintGrade !== null ? (
                    <>
                      <span className="text-zinc-600">·</span>
                      <span>
                        Sprint:{" "}
                        <strong className="text-emerald-400">
                          {formatGrade(selectedMeta.sprintGrade)}
                        </strong>
                      </span>
                    </>
                  ) : null}
                </div>
                <button
                  type="button"
                  data-nav-primary="true"
                  disabled={
                    !trainerReady ||
                    activeWorkoutStatus === "running" ||
                    activeWorkoutStatus === "paused"
                  }
                  onClick={() => void handleStart()}
                  className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>
                    {activeWorkoutStatus === "running"
                      ? "Workout läuft bereits"
                      : activeWorkoutStatus === "paused"
                        ? "Workout pausiert"
                        : "Workout starten"}
                  </span>
                </button>
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-950/50">
                <div className="border-b border-zinc-800 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Blöcke ({resolvedSelected.definition.blocks.length})
                </div>
                <div className="max-h-56 divide-y divide-zinc-800/60 overflow-y-auto">
                  {resolvedSelected.definition.blocks.map((block, idx) => {
                    const isSlope = block.mode === "slope";
                    const targetText = isSlope
                      ? `Slope ${
                          resolveBlockSlopeGrade(block, activeGearProfile) > 0
                            ? "+"
                            : ""
                        }${resolveBlockSlopeGrade(block, activeGearProfile).toFixed(1)} %`
                      : `ERG ${resolveBlockTargetWatts(block, ftpWatts)} W`;
                    return (
                      <div
                        key={`${block.id}-${idx}`}
                        className="flex items-center justify-between gap-3 px-4 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="tabular-nums w-6 text-zinc-600">
                            {idx + 1}.
                          </span>
                          <span className="truncate font-medium text-zinc-200">
                            {block.label}
                          </span>
                          {block.reactiveAllowed ? (
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                              Reaktiv
                            </span>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-4 tabular-nums">
                          <span
                            className={
                              isSlope ? "text-amber-300" : "text-sky-300"
                            }
                          >
                            {targetText}
                          </span>
                          <span className="w-12 text-right text-zinc-400">
                            {formatDuration(block.durationSec)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {editorDraft ? (
        <WorkoutEditorModal
          initialDraft={editorDraft}
          ftpWatts={ftpWatts}
          gearProfile={activeGearProfile}
          onSave={handleSaveEditor}
          onClose={() => setEditorDraft(null)}
        />
      ) : null}
    </div>
  );
}
