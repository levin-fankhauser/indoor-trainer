import { useMemo, useState } from "react";
import {
  AlertCircle,
  Bluetooth,
  Clock,
  Copy,
  Download,
  Pencil,
  Play,
  Plus,
  Trash2,
  Upload,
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
import { StatusDot, type StatusTone } from "../components/Keycap";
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

const CATEGORY_TONES: Record<WorkoutCategory, StatusTone> = {
  radball: "accent",
  endurance: "info",
  diagnostic: "negative",
  custom: "positive",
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
  const filter = useAppStore((s) => s.workoutFilter);
  const setFilter = useAppStore((s) => s.setWorkoutFilter);
  const selectedId = useAppStore((s) => s.selectedWorkoutId);
  const setSelectedId = useAppStore((s) => s.setSelectedWorkoutId);
  const paramsByPreset = useAppStore((s) => s.presetParamsById);
  const setPresetParam = useAppStore((s) => s.setPresetParam);
  const trainerStatus = useBleStore((s) => s.trainer.status);
  const startError = useWorkoutStore((s) => s.startError);
  const setStartError = useWorkoutStore((s) => s.setStartError);
  const activeWorkoutStatus = useWorkoutStore((s) => s.status);

  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({});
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
    setPresetParam(presetId, key, value);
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
      text: `Workout „${saved.name}“ gespeichert`,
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
          text: "Datei konnte nicht gelesen werden",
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
          text: `„${saved.name}“ (${SOURCE_LABELS[draft.source]}, ${draft.definition.blocks.length} Blöcke) importiert`,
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
          text: `„${selectedCustom.name}“ als JSON exportiert`,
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
            text: `„${resolvedSelected.title}“ als .zwo exportiert (Slope-/Reaktiv-Blöcke als MaxEffort/FreeRide angenähert)`,
          });
        } else {
          setStatusBanner({
            type: "ok",
            text: `„${resolvedSelected.title}“ als .zwo exportiert`,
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
    setStatusBanner({ type: "ok", text: "Workout gelöscht" });
  };

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium text-[#ededed]">
            Workouts
          </h1>
          <p className="mt-1 text-sm text-[#a1a1a6]">
            Presets, eigene Einheiten und Import (.zwo, .mrc, .erg, .json)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleImportFile()}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#ededed]/[0.1] bg-[#232325] px-4 text-xs font-medium text-[#ededed] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.18]"
          >
            <Upload strokeWidth={1.5} className="h-4 w-4 text-[#a1a1a6]" />
            <span>Importieren</span>
          </button>
          <button
            type="button"
            onClick={handleNewWorkout}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#ededed] px-4 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white active:scale-[0.98]"
          >
            <Plus strokeWidth={1.5} className="h-4 w-4" />
            <span>Neues Workout</span>
          </button>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap gap-1 self-start rounded-lg border border-[#ededed]/[0.08] bg-[#0f0f10] p-1">
        {(["all", "radball", "endurance", "diagnostic", "custom"] as FilterCategory[])
          .filter((cat) => cat !== "custom" || customWorkouts.length > 0)
          .map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={filter === cat}
              onClick={() => handleFilterChange(cat)}
              className={`h-8 rounded-[4px] px-3 text-xs font-medium transition-[background-color,color] duration-150 ease-(--ease-ui) ${
                filter === cat
                  ? "bg-[#232325] text-[#ededed]"
                  : "text-[#a1a1a6] hover:text-[#ededed]"
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
      </div>

      {statusBanner ? (
        <div
          role={statusBanner.type === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            statusBanner.type === "error"
              ? "border-[#e5484d]/30 bg-[#e5484d]/10 text-[#f3a3a6]"
              : "border-[#ededed]/[0.08] bg-[#19191b] text-[#ededed]"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <StatusDot
              tone={
                statusBanner.type === "ok"
                  ? "positive"
                  : statusBanner.type === "warn"
                    ? "accent"
                    : "negative"
              }
            />
            <span>{statusBanner.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="h-7 rounded-[6px] px-2 text-xs text-[#a1a1a6] transition-colors duration-150 ease-(--ease-ui) hover:bg-[#232325] hover:text-[#ededed]"
          >
            Schliessen
          </button>
        </div>
      ) : null}

      {!trainerReady ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ededed]/[0.08] bg-[#19191b] px-4 py-3 text-xs text-[#ededed]">
          <div className="flex items-center gap-2.5">
            <AlertCircle
              strokeWidth={1.5}
              className="h-4 w-4 shrink-0 text-[#a1a1a6]"
            />
            <span>
              <span className="font-medium">Trainer erforderlich:</span>{" "}
              <span className="text-[#a1a1a6]">
                Strukturierte Workouts starten erst, wenn der Smart-Trainer
                verbunden ist
              </span>
            </span>
          </div>
          <button
            type="button"
            data-nav-connect="true"
            onClick={() => deviceManager.connectTrainer()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#ededed] px-3 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-(--ease-ui) hover:bg-white active:scale-[0.98]"
          >
            <Bluetooth strokeWidth={1.5} className="h-4 w-4" />
            <span>Trainer verbinden</span>
          </button>
        </div>
      ) : null}

      {startError ? (
        <div
          role="alert"
          className="rounded-xl border border-[#e5484d]/30 bg-[#e5484d]/10 px-4 py-3 text-xs text-[#f3a3a6]"
        >
          {startError}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div
          data-nav-zone="workout-list"
          className="space-y-2 lg:col-span-5"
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
                className={`w-full rounded-xl border p-4 text-left transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isSelected
                    ? "border-[#eab308]/60 bg-[#232325] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                    : "border-[#ededed]/[0.08] bg-[#19191b] hover:border-[#ededed]/[0.14] hover:bg-[#1e1e21]"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 truncate text-sm font-medium text-[#ededed]">
                    {workout.name}
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs text-[#a1a1a6]">
                    {srcLabel ? (
                      <span className="font-mono text-[#a1a1a6]">
                        {srcLabel}
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-1.5">
                      <StatusDot tone={CATEGORY_TONES[workout.category]} />
                      <span>{CATEGORY_LABELS[workout.category]}</span>
                    </span>
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-3 font-mono text-xs tabular-nums text-[#a1a1a6]">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock strokeWidth={1.5} className="h-4 w-4" />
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
                className={`w-full rounded-xl border p-4 text-left transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isSelected
                    ? "border-[#eab308]/60 bg-[#232325] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                    : "border-[#ededed]/[0.08] bg-[#19191b] hover:border-[#ededed]/[0.14] hover:bg-[#1e1e21]"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[#ededed]">
                      {template.name}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-[#a1a1a6]">
                      {template.shortDescription}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-[#a1a1a6]">
                    <StatusDot tone={CATEGORY_TONES[template.category]} />
                    <span>{CATEGORY_LABELS[template.category]}</span>
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between gap-3 font-mono text-xs tabular-nums text-[#a1a1a6]">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock strokeWidth={1.5} className="h-4 w-4" />
                      {formatDuration(durationSec)}
                    </span>
                    {built?.definition.reactive?.enabled ? (
                      <span className="text-[#eab308]">Reaktiv</span>
                    ) : null}
                    {built?.definition.ftpTestType ? (
                      <span className="text-[#a1a1a6]">FTP-Test</span>
                    ) : null}
                  </div>
                  <span>{built?.definition.blocks.length ?? 0} Blöcke</span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-7">
          {resolvedSelected ? (
            <div
              data-nav-zone="workout-detail"
              className="sticky top-0 space-y-5 rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#a1a1a6]">
                    <span className="inline-flex items-center gap-1.5">
                      <StatusDot tone={CATEGORY_TONES[resolvedSelected.category]} />
                      <span>{CATEGORY_LABELS[resolvedSelected.category]}</span>
                    </span>
                    {selectedCustom && selectedCustom.source !== "builtin" ? (
                      <span className="font-mono text-[#85858b]">
                        · {SOURCE_LABELS[selectedCustom.source]}
                      </span>
                    ) : null}
                  </div>
                  <h2 className="mt-2 text-xl font-medium text-[#ededed]">
                    {resolvedSelected.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#a1a1a6]">
                    {resolvedSelected.description}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs text-[#85858b]">Gesamtdauer</div>
                  <div className="mt-1 font-mono text-2xl leading-none font-medium tabular-nums text-[#ededed]">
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
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#232325] px-3 text-xs font-medium text-[#ededed] transition-[border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.18]"
                    >
                      <Pencil strokeWidth={1.5} className="h-4 w-4 text-[#a1a1a6]" />
                      <span>Bearbeiten</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportJson()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#141415] px-3 text-xs font-medium text-[#a1a1a6] transition-[border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.16] hover:text-[#ededed]"
                    >
                      <Download strokeWidth={1.5} className="h-4 w-4" />
                      <span>JSON exportieren</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportZwo()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#141415] px-3 text-xs font-medium text-[#a1a1a6] transition-[border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.16] hover:text-[#ededed]"
                    >
                      <Download strokeWidth={1.5} className="h-4 w-4" />
                      <span>.zwo exportieren</span>
                    </button>
                    {confirmDeleteId === selectedCustom.id ? (
                      <div className="flex h-8 items-center gap-1.5 rounded-lg border border-[#e5484d]/35 bg-[#e5484d]/10 px-2.5 text-xs">
                        <span className="text-[#f3a3a6]">Löschen?</span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleDeleteCustom(selectedCustom.id)
                          }
                          className="h-7 rounded-[4px] bg-[#c62a2f] px-2.5 font-medium text-white hover:opacity-90"
                        >
                          Löschen
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-7 rounded-[4px] bg-[#232325] px-2.5 text-[#ededed] hover:bg-[#2c2c2f]"
                        >
                          Abbrechen
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedCustom.id)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#141415] px-3 text-xs font-medium text-[#85858b] transition-[border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#e5484d]/40 hover:text-[#f3a3a6]"
                      >
                        <Trash2 strokeWidth={1.5} className="h-4 w-4" />
                        <span>Löschen</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleDuplicateFromPreset}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#141415] px-3 text-xs font-medium text-[#a1a1a6] transition-[border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.16] hover:text-[#ededed]"
                    >
                      <Copy strokeWidth={1.5} className="h-4 w-4" />
                      <span>Als Vorlage kopieren</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportZwo()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#141415] px-3 text-xs font-medium text-[#a1a1a6] transition-[border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.16] hover:text-[#ededed]"
                    >
                      <Download strokeWidth={1.5} className="h-4 w-4" />
                      <span>.zwo exportieren</span>
                    </button>
                  </>
                )}
              </div>

              <WorkoutProfileChart
                definition={resolvedSelected.definition}
                ftpWatts={ftpWatts}
                height={160}
              />

              {selectedTemplate && selectedTemplate.params.length > 0 ? (
                <div className="space-y-3 rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-4">
                  <div className="text-xs font-medium text-[#a1a1a6]">
                    Parameter vor dem Start
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {selectedTemplate.params.map((param) => {
                      const currentVal =
                        paramsByPreset[selectedTemplate.id]?.[param.key] ??
                        param.defaultValue;
                      return (
                        <div key={param.key} data-nav-param-group="true">
                          <div className="mb-2 flex items-center justify-between text-xs text-[#85858b]">
                            <span>{param.label}</span>
                            {param.key === "sprintGradeOverride" &&
                            currentVal === "profile" ? (
                              <span className="font-mono tabular-nums text-[#eab308]">
                                G{activeGearProfile.sprintGearIndex + 1} (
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
                                  className={`h-8 rounded-lg border px-3 text-xs font-medium transition-[background-color,border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                    active
                                      ? "border-[#eab308]/60 bg-[#232325] text-[#ededed]"
                                      : "border-[#ededed]/[0.08] bg-[#19191b] text-[#a1a1a6] hover:border-[#ededed]/[0.16] hover:text-[#ededed]"
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                            {param.customNumber ? (
                              <label
                                className={`flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs transition-[border-color,background-color] duration-150 ease-(--ease-ui) ${
                                  typeof currentVal === "number" &&
                                  !param.options.some((o) => o.value === currentVal)
                                    ? "border-[#eab308]/60 bg-[#232325] text-[#ededed]"
                                    : "border-[#ededed]/35 bg-[#19191b] text-[#a1a1a6]"
                                }`}
                              >
                                <input
                                  type="number"
                                  min={param.customNumber.min}
                                  max={param.customNumber.max}
                                  step={param.customNumber.step}
                                  aria-label={`${param.label} (${param.customNumber.unit})`}
                                  placeholder={param.customNumber.placeholder}
                                  value={
                                    customDrafts[`${selectedTemplate.id}:${param.key}`] !==
                                    undefined
                                      ? customDrafts[
                                          `${selectedTemplate.id}:${param.key}`
                                        ]
                                      : typeof currentVal === "number"
                                        ? String(currentVal)
                                        : ""
                                  }
                                  onChange={(e) => {
                                    const draftKey = `${selectedTemplate.id}:${param.key}`;
                                    setCustomDrafts((prev) => ({
                                      ...prev,
                                      [draftKey]: e.target.value,
                                    }));
                                  }}
                                  onBlur={() => {
                                    const draftKey = `${selectedTemplate.id}:${param.key}`;
                                    if (customDrafts[draftKey] === undefined) {
                                      return;
                                    }
                                    const raw = customDrafts[draftKey].trim();
                                    setCustomDrafts((prev) => {
                                      const copy = { ...prev };
                                      delete copy[draftKey];
                                      return copy;
                                    });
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
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  className="w-14 bg-transparent font-mono font-medium tabular-nums text-[#ededed] placeholder:text-[#85858b]"
                                />
                                <span className="font-mono text-[#85858b]">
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

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ededed]/[0.08] bg-[#141415] px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs tabular-nums text-[#a1a1a6]">
                  <span>
                    FTP <span className="text-[#ededed]">{ftpWatts} W</span>
                  </span>
                  {selectedMeta.hasPreSwitch ? (
                    <>
                      <span className="text-[#ededed]/20">·</span>
                      <span>
                        Pre-Switch{" "}
                        <span className="text-[#ededed]">
                          {(settings?.preSwitchSec ?? 2.5).toFixed(1)} s
                        </span>
                      </span>
                    </>
                  ) : null}
                  {selectedMeta.hasReactive &&
                  selectedMeta.konterGrade !== null &&
                  selectedMeta.zweikampfGrade !== null ? (
                    <>
                      <span className="text-[#ededed]/20">·</span>
                      <span>
                        Konter{" "}
                        <span className="text-[#eab308]">
                          {formatGrade(selectedMeta.konterGrade)}
                        </span>
                      </span>
                      <span className="text-[#ededed]/20">·</span>
                      <span>
                        Zweikampf{" "}
                        <span className="text-[#eab308]">
                          {formatGrade(selectedMeta.zweikampfGrade)}
                        </span>
                      </span>
                    </>
                  ) : selectedMeta.hasSprintBlocks &&
                    selectedMeta.sprintGrade !== null ? (
                    <>
                      <span className="text-[#ededed]/20">·</span>
                      <span>
                        Sprint{" "}
                        <span className="text-[#eab308]">
                          {formatGrade(selectedMeta.sprintGrade)}
                        </span>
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
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#ededed] px-5 text-sm font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-(--ease-ui) hover:bg-white active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-[#232325] disabled:text-[#a1a1a6]"
                >
                  <Play strokeWidth={1.5} className="h-4 w-4 fill-current" />
                  <span>
                    {activeWorkoutStatus === "running"
                      ? "Workout läuft bereits"
                      : activeWorkoutStatus === "paused"
                        ? "Workout pausiert"
                        : "Workout starten"}
                  </span>
                </button>
              </div>

              <div className="rounded-xl border border-[#ededed]/[0.08] bg-[#141415]">
                <div className="border-b border-[#ededed]/[0.08] px-4 py-2.5 text-xs font-medium text-[#85858b]">
                  Blöcke ({resolvedSelected.definition.blocks.length})
                </div>
                <div className="max-h-56 divide-y divide-[#ededed]/[0.06] overflow-y-auto">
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
                        className="flex h-9 items-center justify-between gap-3 px-4 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="w-6 font-mono tabular-nums text-[#85858b]">
                            {idx + 1}.
                          </span>
                          <span className="truncate font-medium text-[#ededed]">
                            {block.label}
                          </span>
                          {block.reactiveAllowed ? (
                            <span className="font-mono text-xs text-[#eab308]">
                              Reaktiv
                            </span>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-4 font-mono tabular-nums">
                          <span
                            className={
                              isSlope ? "text-[#eab308]" : "text-[#a1a1a6]"
                            }
                          >
                            {targetText}
                          </span>
                          <span className="w-12 text-right text-[#85858b]">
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
