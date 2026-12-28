import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bluetooth,
  Dumbbell,
  Flag,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { computeTrainingZones, getZoneForPower } from "@shared/training-zones";
import { formatDuration } from "@shared/workout-presets";
import { deviceManager } from "../../ble/device-manager";
import { workoutController } from "../../engine/workout-controller";
import { useAppStore } from "../../store/app-store";
import { useBleStore } from "../../store/ble-store";
import { useWorkoutStore } from "../../store/workout-store";
import {
  getKeycapLabel,
  getMappedInputId,
  Keycap,
  StatusDot,
} from "../components/Keycap";
import { WorkoutProfileChart } from "../components/WorkoutProfileChart";

export function LiveHudView() {
  const settings = useAppStore((s) => s.settings);
  const mappings = useAppStore((s) => s.mappings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setActiveView = useAppStore((s) => s.setActiveView);

  const trainerStatus = useBleStore((s) => s.trainer.status);
  const rideStatus = useBleStore((s) => s.ride.status);
  const hrStatus = useBleStore((s) => s.hr.status);
  const powerWatts = useBleStore((s) => s.powerWatts);
  const cadenceRpm = useBleStore((s) => s.cadenceRpm);
  const torqueNm = useBleStore((s) => s.torqueNm);
  const speedKmh = useBleStore((s) => s.speedKmh);
  const hrBpm = useBleStore((s) => s.hrBpm);
  const hrSource = useBleStore((s) => s.hrSource);
  const shifter = useBleStore((s) => s.shifter);
  const hudCompact = useBleStore((s) => s.hudCompact);
  const toggleHudCompact = useBleStore((s) => s.toggleHudCompact);
  const idleLapCount = useBleStore((s) => s.lapCount);

  const workoutStatus = useWorkoutStore((s) => s.status);
  const workoutTitle = useWorkoutStore((s) => s.title);
  const workoutDef = useWorkoutStore((s) => s.definition);
  const snapshot = useWorkoutStore((s) => s.snapshot);
  const livePowerTrace = useWorkoutStore((s) => s.livePowerTrace);

  const [ergInput, setErgInput] = useState(String(shifter.ergTargetWatts));

  useEffect(() => {
    setErgInput(String(shifter.ergTargetWatts));
  }, [shifter.ergTargetWatts]);

  const audioEnabled = settings?.audioEnabled ?? true;

  // Desktop keyboard shortcuts for Live HUD (F7)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "SELECT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;

      if (event.code === "Space") {
        const ws = useWorkoutStore.getState().status;
        if (ws === "running") {
          event.preventDefault();
          workoutController.pause("pause");
        } else if (ws === "paused") {
          event.preventDefault();
          workoutController.resume();
        }
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "f") {
        event.preventDefault();
        useBleStore.getState().toggleHudCompact();
      } else if (key === "m") {
        event.preventDefault();
        const currentAudio = useAppStore.getState().settings?.audioEnabled ?? true;
        void useAppStore.getState().updateSettings({ audioEnabled: !currentAudio });
      } else if (key === "l") {
        event.preventDefault();
        if (workoutController.isWorkoutActive()) {
          workoutController.markLap();
        } else {
          useBleStore.getState().incrementLapCount();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const ftp = settings?.ftpWatts ?? 250;
  const zones = useMemo(() => computeTrainingZones(ftp), [ftp]);
  const ftpPct =
    powerWatts !== null && ftp > 0 ? Math.round((powerWatts / ftp) * 100) : null;
  const activeZone =
    powerWatts !== null && ftp > 0 ? getZoneForPower(powerWatts, ftp) : null;

  const muteInput = getMappedInputId(mappings, "ride", "TOGGLE_MUTE", "Y");
  const hudModeInput = getMappedInputId(
    mappings,
    "ride",
    "TOGGLE_HUD_MODE",
    "A",
  );
  const lapInput = getMappedInputId(mappings, "ride", "MARK_LAP", "Z");
  const ergUpInput = getMappedInputId(mappings, "ride", "ERG_OFFSET_UP", "UP");
  const ergDownInput = getMappedInputId(
    mappings,
    "ride",
    "ERG_OFFSET_DOWN",
    "DOWN",
  );
  const lapKey = getKeycapLabel(mappings, "ride", "MARK_LAP", "Z");

  const isWorkoutActive =
    workoutStatus === "running" || workoutStatus === "paused";
  const currentBlock = snapshot?.currentBlock ?? null;
  const nextBlock = snapshot?.nextBlock ?? null;
  const activeReactive = snapshot?.activeReactive ?? null;
  const lapCount = isWorkoutActive ? (snapshot?.lapCount ?? 0) : idleLapCount;

  const targetCadence =
    activeReactive?.cadenceTargetRpm ?? currentBlock?.cadenceTargetRpm ?? null;

  const formattedGrade =
    shifter.gradePercent > 0
      ? `+${shifter.gradePercent.toFixed(1)} %`
      : `${shifter.gradePercent.toFixed(1)} %`;

  const matchesGearStep =
    Math.abs(
      (shifter.profile.grades[shifter.gearIndex] ?? Number.NaN) -
        shifter.gradePercent,
    ) < 0.05;

  const hasSprintOrReactive = Boolean(
    workoutDef &&
      (workoutDef.blocks.some((b) => b.isSprint) || workoutDef.reactive?.enabled),
  );
  const isRampWorkout = workoutDef?.ftpTestType === "ramp";

  const handleApplyErg = () => {
    const parsed = Number(ergInput);
    if (!Number.isFinite(parsed)) return;
    deviceManager.setMode("erg");
    deviceManager.setErgWatts(parsed);
  };

  const blockProgressPct =
    currentBlock && currentBlock.durationSec > 0 && snapshot
      ? Math.min(
          100,
          Math.max(0, (snapshot.blockElapsedSec / currentBlock.durationSec) * 100),
        )
      : 0;

  const powerSub =
    snapshot?.activeMode === "erg" && snapshot.targetWatts !== null
      ? `Ziel ${snapshot.targetWatts} W${
          snapshot.ergOffsetWatts !== 0
            ? ` (${snapshot.ergOffsetWatts > 0 ? "+" : ""}${snapshot.ergOffsetWatts} W)`
            : ""
        }`
      : ftpPct !== null
        ? `${ftpPct} % FTP · ${ftp} W`
        : `FTP ${ftp} W`;

  const secondaryMetrics = [
    {
      label: "Drehmoment",
      value: torqueNm !== null ? torqueNm.toFixed(1) : "—",
      unit: "Nm",
      meta: null as string | null,
      sub:
        speedKmh !== null
          ? `${speedKmh.toFixed(1)} km/h`
          : "Kurbeldrehmoment",
    },
    {
      label: "Trittfrequenz",
      value: cadenceRpm !== null ? cadenceRpm.toFixed(0) : "—",
      unit: "RPM",
      meta: targetCadence ? `Ziel ~${targetCadence}` : null,
      sub: targetCadence ? `Ziel ~${targetCadence} RPM` : "Freie Frequenz",
    },
    {
      label: "Herzfrequenz",
      value: hrBpm !== null ? String(hrBpm) : "—",
      unit: "BPM",
      meta: null as string | null,
      sub:
        hrSource === "hrs"
          ? "BLE-Brustgurt"
          : hrSource === "ftms"
            ? "Trainer-Bridge"
            : "Kein Sensor",
    },
  ];

  const modeTone =
    shifter.mode === "slope"
      ? shifter.sprintMacroActive
        ? "accent"
        : "positive"
      : "info";

  const modeLabel =
    shifter.mode === "slope"
      ? shifter.sprintMacroActive
        ? `Slope · Sprint (${formattedGrade})`
        : matchesGearStep
          ? `Slope · Gang ${shifter.gearIndex + 1} (${formattedGrade})`
          : `Slope (${formattedGrade})`
      : `ERG · ${shifter.ergTargetWatts} W`;

  return (
    <div
      className={`mx-auto flex flex-col ${
        hudCompact
          ? "h-full min-h-0 max-w-none justify-between gap-3 xl:gap-4"
          : "max-w-[1440px] gap-5"
      }`}
    >
      <h1 className="sr-only">Live HUD</h1>

      {/* Top status & mode strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex h-8 items-center gap-2 rounded-lg border border-[#ededed]/[0.1] bg-[#19191b] px-3 font-mono font-medium tabular-nums text-[#ededed]">
            <StatusDot tone={modeTone} />
            <span>{modeLabel}</span>
          </span>

          {isWorkoutActive ? (
            <span className="inline-flex h-8 items-center truncate rounded-lg border border-[#ededed]/[0.1] bg-[#19191b] px-3 font-medium text-[#ededed]">
              {workoutTitle}
              {workoutStatus === "paused" ? (
                <span className="ml-1.5 text-[#a1a1a6]">· Pausiert</span>
              ) : null}
            </span>
          ) : null}

          {lapCount > 0 ? (
            <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.1] bg-[#19191b] px-3 font-mono tabular-nums text-[#a1a1a6]">
              <Flag strokeWidth={1.5} className="h-4 w-4 text-[#a1a1a6]" />
              <span>{lapCount} Runden</span>
            </span>
          ) : null}

          {hudCompact ? (
            <div className="hidden items-center gap-1.5 sm:flex">
              <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] px-2.5 text-xs text-[#a1a1a6]">
                <StatusDot
                  tone={
                    trainerStatus === "connected"
                      ? "positive"
                      : trainerStatus === "error"
                        ? "negative"
                        : "neutral"
                  }
                />
                <span>Trainer</span>
              </span>
              <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] px-2.5 text-xs text-[#a1a1a6]">
                <StatusDot
                  tone={
                    rideStatus === "connected"
                      ? "positive"
                      : rideStatus === "error"
                        ? "negative"
                        : "neutral"
                  }
                />
                <span>Ride</span>
              </span>
              <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] px-2.5 text-xs text-[#a1a1a6]">
                <StatusDot
                  tone={
                    hrStatus === "connected" || hrSource === "ftms"
                      ? "positive"
                      : hrStatus === "error"
                        ? "negative"
                        : "neutral"
                  }
                />
                <span>HR</span>
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={audioEnabled}
            onClick={() => void updateSettings({ audioEnabled: !audioEnabled })}
            className="inline-flex h-8 items-center gap-2 rounded-lg border border-[#ededed]/[0.1] bg-[#19191b] px-3 text-xs font-medium text-[#ededed] transition-[background-color,border-color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2] hover:bg-[#232325]"
            title="Audio-Cues umschalten (M)"
          >
            {audioEnabled ? (
              <Volume2 strokeWidth={1.5} className="h-4 w-4 text-[#a1a1a6]" />
            ) : (
              <VolumeX strokeWidth={1.5} className="h-4 w-4 text-[#a1a1a6]" />
            )}
            <span>{audioEnabled ? "Audio" : "Stumm"}</span>
            <Keycap inputId={muteInput} />
          </button>

          <button
            type="button"
            aria-pressed={hudCompact}
            onClick={toggleHudCompact}
            className="inline-flex h-8 items-center gap-2 rounded-lg border border-[#ededed]/[0.1] bg-[#19191b] px-3 text-xs font-medium text-[#ededed] transition-[background-color,border-color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2] hover:bg-[#232325]"
            title="Cockpit-Ansicht umschalten (F)"
          >
            {hudCompact ? (
              <>
                <Maximize2 strokeWidth={1.5} className="h-4 w-4 text-[#a1a1a6]" />
                <span>Details</span>
              </>
            ) : (
              <>
                <Minimize2 strokeWidth={1.5} className="h-4 w-4 text-[#a1a1a6]" />
                <span>Cockpit</span>
              </>
            )}
            <Keycap inputId={hudModeInput} />
          </button>
        </div>
      </div>

      {/* Reactive command banner */}
      {activeReactive ? (
        <div
          role="alert"
          aria-live="assertive"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e5484d]/65 bg-[#261618] px-6 py-4 xl:py-5"
        >
          <div className="flex items-center gap-4">
            <AlertTriangle
              strokeWidth={1.75}
              className="h-7 w-7 shrink-0 text-[#f07579]"
            />
            <div>
              <div className="text-3xl leading-tight font-semibold text-[#ededed] xl:text-4xl">
                {activeReactive.label.replace(/!+$/g, "")}
              </div>
              <div className="mt-1 text-base text-[#f3a3a6]">
                {activeReactive.cueText
                  ? activeReactive.cueText.replace(/!+$/g, "")
                  : "Voller Einsatz"}{" "}
                · Slope{" "}
                <span className="font-mono tabular-nums text-[#ededed]">
                  {activeReactive.gradePercent > 0 ? "+" : ""}
                  {activeReactive.gradePercent.toFixed(1)} %
                </span>
              </div>
            </div>
          </div>
          <div className="font-mono text-5xl leading-none font-medium tabular-nums text-[#ededed]">
            {Math.ceil(activeReactive.remainingSec)}
            <span className="ml-1 text-xl font-normal text-[#a1a1a6]">s</span>
          </div>
        </div>
      ) : snapshot?.preSwitchActive ? (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#eab308]/55 bg-[#221d12] px-6 py-3.5 xl:py-4"
        >
          <div className="flex items-center gap-3.5">
            <Zap
              strokeWidth={1.75}
              className="h-6 w-6 shrink-0 text-[#eab308]"
            />
            <div>
              <div className="text-xl font-medium text-[#ededed]">
                Pre-Switch → Slope{" "}
                <span className="font-mono tabular-nums">
                  {snapshot.preSwitchGradePct !== null
                    ? `${snapshot.preSwitchGradePct > 0 ? "+" : ""}${snapshot.preSwitchGradePct.toFixed(1)} %`
                    : ""}
                </span>
              </div>
              <div className="text-sm text-[#e8d59a]">
                Nächster Block: {nextBlock?.label ?? "Sprint"} — bereit machen
              </div>
            </div>
          </div>
          <div className="font-mono text-4xl leading-none font-medium tabular-nums text-[#eab308]">
            {snapshot.preSwitchRemainingSec} s
          </div>
        </div>
      ) : null}

      {/* Asymmetric instrument metric grid */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Dominant Power card */}
        <div
          className={`flex flex-col justify-between rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] xl:col-span-5 ${
            hudCompact ? "p-5 xl:p-7" : "p-6"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#a1a1a6]">Leistung</span>
            {activeZone ? (
              <span
                className={`rounded-[4px] border px-2 py-0.5 font-mono text-xs font-medium ${activeZone.colorClass}`}
              >
                {activeZone.shortLabel}
              </span>
            ) : null}
          </div>

          <div
            className={`flex items-baseline gap-2.5 ${
              hudCompact ? "my-3 xl:my-5" : "my-5"
            }`}
          >
            <span
              className={`font-mono leading-none font-medium tabular-nums tracking-[-0.03em] ${
                powerWatts === null ? "text-[#85858b]" : "text-[#ededed]"
              } ${hudCompact ? "text-7xl xl:text-8xl" : "text-7xl xl:text-[84px]"}`}
            >
              {powerWatts !== null ? String(powerWatts) : "—"}
            </span>
            <span className="text-xl font-normal text-[#85858b]">W</span>
          </div>

          <div className="space-y-2">
            <div
              className="grid grid-cols-7 gap-1"
              aria-label={
                activeZone
                  ? `Leistungszone ${activeZone.shortLabel}: ${activeZone.name}`
                  : "Leistungszonen Z1 bis Z7"
              }
            >
              {zones.map((z) => {
                const isCurrent = activeZone?.zone === z.zone;
                const isBelow =
                  activeZone !== null && z.zone < activeZone.zone;
                return (
                  <div
                    key={z.zone}
                    className="h-1.5 rounded-[2px] transition-[background-color,opacity] duration-150 ease-(--ease-ui)"
                    style={{
                      backgroundColor:
                        isCurrent || isBelow ? z.barColor : "#232325",
                      opacity: isBelow ? 0.35 : 1,
                    }}
                  />
                );
              })}
            </div>
            {!hudCompact ? (
              <div className="grid grid-cols-7 gap-1 font-mono text-xs leading-none tabular-nums">
                {zones.map((z) => (
                  <span
                    key={z.zone}
                    className={
                      activeZone?.zone === z.zone
                        ? "font-medium text-[#ededed]"
                        : "text-[#85858b]"
                    }
                  >
                    {z.shortLabel}
                  </span>
                ))}
              </div>
            ) : null}
            <div className="font-mono text-xs tabular-nums text-[#a1a1a6]">
              {powerSub}
            </div>
          </div>
        </div>

        {/* Secondary metrics */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 xl:col-span-7">
          {secondaryMetrics.map(({ label, value, unit, meta, sub }) => (
            <div
              key={label}
              className={`flex flex-col justify-between rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] ${
                hudCompact ? "p-5 xl:p-7" : "p-6"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#a1a1a6]">{label}</span>
                {meta ? (
                  <span className="font-mono text-xs text-[#a1a1a6]">
                    {meta}
                  </span>
                ) : null}
              </div>

              <div
                className={`flex items-baseline gap-2 ${
                  hudCompact ? "my-3 xl:my-5" : "my-5"
                }`}
              >
                <span
                  className={`font-mono leading-none font-medium tabular-nums tracking-[-0.02em] ${
                    value === "—" ? "text-[#85858b]" : "text-[#ededed]"
                  } ${hudCompact ? "text-5xl xl:text-6xl" : "text-5xl"}`}
                >
                  {value}
                </span>
                <span className="text-base font-normal text-[#85858b]">
                  {unit}
                </span>
              </div>

              <div className="text-xs text-[#a1a1a6]">{sub}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Active workout interval countdown & controls */}
      {isWorkoutActive && snapshot ? (
        <section
          className={`rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] ${
            hudCompact ? "p-5" : "p-6"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-baseline gap-6">
              <div className="shrink-0">
                <div className="mb-1 text-xs text-[#a1a1a6]">Intervall</div>
                <div
                  className={`font-mono leading-none font-medium tabular-nums tracking-[-0.02em] text-[#ededed] ${
                    hudCompact ? "text-5xl xl:text-6xl" : "text-5xl"
                  }`}
                >
                  {formatDuration(Math.ceil(snapshot.blockRemainingSec))}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-base font-medium text-[#eab308] xl:text-lg">
                  {currentBlock?.label ?? "—"}
                </div>
                {currentBlock?.cueText ? (
                  <div
                    className={`mt-1.5 font-medium text-[#ededed] ${
                      hudCompact ? "text-lg xl:text-xl" : "text-base sm:text-lg"
                    }`}
                  >
                    {currentBlock.cueText.replace(/!+$/g, "")}
                  </div>
                ) : null}
                <div className="mt-1 font-mono text-xs tabular-nums text-[#a1a1a6]">
                  Block {snapshot.currentBlockIndex + 1}/{snapshot.blockCount} ·
                  Verstrichen {formatDuration(snapshot.totalElapsedSec)} · Übrig{" "}
                  {formatDuration(snapshot.totalRemainingSec)}
                  {snapshot.completedSprints.length > 0
                    ? ` · Sprints ${snapshot.completedSprints.length}`
                    : ""}
                </div>
                {nextBlock ? (
                  <div className="mt-1 text-xs text-[#85858b]">
                    Danach: {nextBlock.label} (
                    <span className="font-mono tabular-nums">
                      {formatDuration(nextBlock.durationSec)}
                    </span>
                    )
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {snapshot.isRampStepActive ? (
                <button
                  type="button"
                  onClick={() => workoutController.abortRampToCooldown()}
                  className="h-11 rounded-lg border border-[#e5484d]/35 bg-[#e5484d]/10 px-3 text-xs font-medium text-[#f3a3a6] transition-[background-color,border-color] duration-150 ease-(--ease-ui) hover:bg-[#e5484d]/20"
                >
                  Ramp-Abbruch → Cool-down
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => workoutController.prevInterval()}
                aria-label="Vorheriges Intervall"
                className="flex h-11 min-w-11 items-center justify-center rounded-lg border border-[#ededed]/[0.1] bg-[#232325] text-[#ededed] transition-[background-color,border-color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2]"
                title="Vorheriges Intervall"
              >
                <SkipBack strokeWidth={1.5} className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  workoutStatus === "paused"
                    ? workoutController.resume()
                    : workoutController.pause("pause")
                }
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#ededed] px-4 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-(--ease-ui) hover:bg-white active:scale-[0.98]"
                title="Pause / Fortsetzen (Leertaste)"
              >
                {workoutStatus === "paused" ? (
                  <>
                    <Play strokeWidth={1.5} className="h-4 w-4 fill-current" />
                    <span>Fortsetzen</span>
                  </>
                ) : (
                  <>
                    <Pause strokeWidth={1.5} className="h-4 w-4 fill-current" />
                    <span>Pause</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => workoutController.skipInterval()}
                aria-label="Nächstes Intervall"
                className="flex h-11 min-w-11 items-center justify-center rounded-lg border border-[#ededed]/[0.1] bg-[#232325] text-[#ededed] transition-[background-color,border-color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2]"
                title="Nächstes Intervall"
              >
                <SkipForward strokeWidth={1.5} className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => workoutController.markLap()}
                aria-label={`Runde markieren (${lapKey})`}
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-[#ededed]/[0.1] bg-[#232325] px-3 text-xs font-medium text-[#ededed] transition-[background-color,border-color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2]"
                title={`Runde markieren (${lapKey} / L)`}
              >
                <Flag strokeWidth={1.5} className="h-4 w-4" />
                <Keycap inputId={lapInput} />
              </button>
              <button
                type="button"
                onClick={() => workoutController.pause("finish")}
                className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[#e5484d]/35 bg-[#e5484d]/10 px-3.5 text-xs font-medium text-[#f3a3a6] transition-[background-color,border-color] duration-150 ease-(--ease-ui) hover:bg-[#e5484d]/20"
              >
                <Square strokeWidth={1.5} className="h-4 w-4 fill-current" />
                <span>Beenden</span>
              </button>
            </div>
          </div>

          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-[4px] bg-[#232325]">
            <div
              className={`h-full w-full origin-left rounded-[4px] transition-transform duration-150 ease-(--ease-ui) ${
                activeReactive
                  ? "bg-[#e5484d]"
                  : snapshot.preSwitchActive || currentBlock?.isSprint
                    ? "bg-[#eab308]"
                    : "bg-[#ededed]"
              }`}
              style={{ transform: `scaleX(${blockProgressPct / 100})` }}
            />
          </div>

          <div
            className={`mt-4 grid grid-cols-2 gap-4 border-t border-[#ededed]/[0.08] pt-3.5 text-xs ${
              hasSprintOrReactive
                ? "sm:grid-cols-5"
                : isRampWorkout
                  ? "sm:grid-cols-4"
                  : "sm:grid-cols-3"
            }`}
          >
            <MiniStat
              label="Peak 1 s"
              value={snapshot.peak1s !== null ? `${snapshot.peak1s} W` : "—"}
              accent="text-[#eab308]"
            />
            <MiniStat
              label="Peak 5 s"
              value={snapshot.peak5s !== null ? `${snapshot.peak5s} W` : "—"}
            />
            <MiniStat
              label="Peak 10 s"
              value={snapshot.peak10s !== null ? `${snapshot.peak10s} W` : "—"}
            />
            {hasSprintOrReactive ? (
              <>
                <MiniStat
                  label="Letzter Sprint TTP"
                  value={
                    snapshot.lastSprint?.timeToPeakSec !== null &&
                    snapshot.lastSprint?.timeToPeakSec !== undefined
                      ? `${snapshot.lastSprint.timeToPeakSec} s (${snapshot.lastSprint.peakWatts} W)`
                      : "—"
                  }
                />
                <MiniStat
                  label="Fatigue Index"
                  value={
                    snapshot.fatigueIndexPct !== null
                      ? `${snapshot.fatigueIndexPct.toFixed(1)} %`
                      : "—"
                  }
                />
              </>
            ) : isRampWorkout ? (
              <MiniStat
                label="Volle Stufen"
                value={String(snapshot.completedRampStepWatts.length)}
              />
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Compact persistent profile chart inside Cockpit Mode (F4) */}
      {hudCompact && isWorkoutActive && workoutDef && snapshot ? (
        <WorkoutProfileChart
          definition={workoutDef}
          ftpWatts={ftp}
          height={84}
          currentBlockIndex={snapshot.currentBlockIndex}
          timelineSec={snapshot.plannedElapsedSec}
          livePowerTrace={livePowerTrace}
          compact
        />
      ) : null}

      {/* Detail view: Profile chart + streamlined active bar OR full manual controls when idle */}
      {!hudCompact ? (
        isWorkoutActive && workoutDef && snapshot ? (
          <div className="space-y-4">
            <WorkoutProfileChart
              definition={workoutDef}
              ftpWatts={ftp}
              height={176}
              currentBlockIndex={snapshot.currentBlockIndex}
              timelineSec={snapshot.plannedElapsedSec}
              livePowerTrace={livePowerTrace}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ededed]/[0.08] bg-[#19191b] px-4 py-3 text-xs">
              {snapshot.isRampStepActive ? (
                <>
                  <div className="flex items-center gap-2.5 text-[#ededed]">
                    <StatusDot tone="negative" />
                    <span className="font-medium">Ramp-Test fixiert</span>
                    <span className="font-mono tabular-nums text-[#a1a1a6]">
                      Ziel {snapshot.targetWatts ?? "—"} W
                    </span>
                  </div>
                  <span className="text-[#85858b]">
                    Schalten &amp; ERG-Offset während des Tests gesperrt
                  </span>
                </>
              ) : snapshot.activeMode === "erg" ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusDot tone="info" />
                    <span className="font-medium text-[#ededed]">
                      ERG-Anpassung
                    </span>
                    <span className="min-w-14 font-mono font-medium tabular-nums text-[#ededed]">
                      {snapshot.ergOffsetWatts > 0
                        ? `+${snapshot.ergOffsetWatts} W`
                        : `${snapshot.ergOffsetWatts} W`}
                    </span>
                    <button
                      type="button"
                      onClick={() => workoutController.adjustErgOffset(-5)}
                      className="h-8 rounded-lg border border-[#ededed]/[0.1] bg-[#232325] px-3 font-mono font-medium text-[#ededed] transition-[background-color,border-color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2]"
                    >
                      −5 W
                    </button>
                    <button
                      type="button"
                      onClick={() => workoutController.adjustErgOffset(5)}
                      className="h-8 rounded-lg border border-[#ededed]/[0.1] bg-[#232325] px-3 font-mono font-medium text-[#ededed] transition-[background-color,border-color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2]"
                    >
                      +5 W
                    </button>
                    {snapshot.ergOffsetWatts !== 0 ? (
                      <button
                        type="button"
                        onClick={() => workoutController.resetErgOffset()}
                        className="h-8 rounded-lg border border-[#ededed]/[0.1] bg-[#141415] px-3 text-[#a1a1a6] transition-[color,border-color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2] hover:text-[#ededed]"
                      >
                        Zurücksetzen
                      </button>
                    ) : null}
                  </div>

                  <span className="inline-flex items-center gap-1.5 text-[#a1a1a6]">
                    <Keycap inputId={ergUpInput} />
                    <Keycap inputId={ergDownInput} />
                    <span>für ±5 W · Schalten im ERG-Block gesperrt</span>
                  </span>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusDot tone="positive" />
                    <span className="font-medium text-[#ededed]">
                      {matchesGearStep ? "Slope · Gang" : "Slope"}
                    </span>
                    <span className="font-mono font-medium tabular-nums text-[#ededed]">
                      {matchesGearStep
                        ? `G${shifter.gearIndex + 1} / ${shifter.profile.grades.length} (${formattedGrade})`
                        : formattedGrade}
                    </span>
                    {matchesGearStep ? (
                      <GearLadder
                        grades={shifter.profile.grades}
                        gearIndex={shifter.gearIndex}
                        recoveryGearIndex={shifter.profile.recoveryGearIndex}
                        sprintGearIndex={shifter.profile.sprintGearIndex}
                        sprintMacroActive={shifter.sprintMacroActive}
                        compact
                      />
                    ) : null}
                    <button
                      type="button"
                      onClick={() => workoutController.shiftInWorkout("down")}
                      aria-label="Gang runter"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#ededed]/[0.1] bg-[#232325] text-[#ededed] transition-[background-color,border-color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2]"
                      title="Gang runter"
                    >
                      <Minus strokeWidth={1.5} className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => workoutController.shiftInWorkout("up")}
                      aria-label="Gang hoch"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#ededed]/[0.1] bg-[#232325] text-[#ededed] transition-[background-color,border-color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2]"
                      title="Gang hoch"
                    >
                      <Plus strokeWidth={1.5} className="h-4 w-4" />
                    </button>
                  </div>

                  <span className="text-[#85858b]">
                    Schalten per Zwift Ride aktiv
                  </span>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-medium text-[#ededed]">
                    Virtuelles Schalten &amp; Trainer
                  </h2>
                  <p className="mt-1 text-xs text-[#85858b]">
                    {shifter.profile.name} ·{" "}
                    {trainerStatus === "connected"
                      ? "Trainer verbunden"
                      : "Offline-Vorschau"}
                  </p>
                </div>

                <div className="flex rounded-lg border border-[#ededed]/[0.1] bg-[#0f0f10] p-1 text-xs">
                  <button
                    type="button"
                    aria-pressed={shifter.mode === "slope"}
                    onClick={() => deviceManager.setMode("slope")}
                    className={`rounded-[4px] px-3 py-1 font-medium transition-[background-color,color] duration-150 ease-(--ease-ui) ${
                      shifter.mode === "slope"
                        ? "bg-[#232325] text-[#ededed]"
                        : "text-[#a1a1a6] hover:text-[#ededed]"
                    }`}
                  >
                    Slope
                  </button>
                  <button
                    type="button"
                    aria-pressed={shifter.mode === "erg"}
                    onClick={() => deviceManager.setMode("erg")}
                    className={`rounded-[4px] px-3 py-1 font-medium transition-[background-color,color] duration-150 ease-(--ease-ui) ${
                      shifter.mode === "erg"
                        ? "bg-[#232325] text-[#ededed]"
                        : "text-[#a1a1a6] hover:text-[#ededed]"
                    }`}
                  >
                    ERG
                  </button>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-[#ededed]/[0.08] bg-[#141415] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#a1a1a6]">
                      Virtueller Gang
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#85858b]">
                      <StatusDot
                        tone={shifter.sprintMacroActive ? "accent" : "neutral"}
                      />
                      <span>
                        {shifter.sprintMacroActive ? "Sprint aktiv" : "Standard"}
                      </span>
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="font-mono text-3xl leading-none font-medium tabular-nums text-[#ededed]">
                      G{shifter.gearIndex + 1}
                      <span className="ml-1 text-sm font-normal text-[#85858b]">
                        / {shifter.profile.grades.length}
                      </span>
                    </span>
                    <span className="font-mono text-xl leading-none font-medium tabular-nums text-[#eab308]">
                      {formattedGrade}
                    </span>
                  </div>
                  <div className="mt-4 space-y-2">
                    <GearLadder
                      grades={shifter.profile.grades}
                      gearIndex={shifter.gearIndex}
                      recoveryGearIndex={shifter.profile.recoveryGearIndex}
                      sprintGearIndex={shifter.profile.sprintGearIndex}
                      sprintMacroActive={shifter.sprintMacroActive}
                    />
                    <div className="flex items-center justify-between font-mono text-xs tabular-nums text-[#85858b]">
                      <span className="inline-flex items-center gap-1.5">
                        <StatusDot tone="positive" />
                        <span>Roll G{shifter.profile.recoveryGearIndex + 1}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <StatusDot tone="accent" />
                        <span>Sprint G{shifter.profile.sprintGearIndex + 1}</span>
                      </span>
                    </div>
                  </div>
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => deviceManager.shiftDown()}
                      className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#232325] text-xs font-medium text-[#ededed] transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.16]"
                    >
                      <Minus strokeWidth={1.5} className="h-4 w-4" />
                      <span>Gang</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deviceManager.shiftUp()}
                      className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#232325] text-xs font-medium text-[#ededed] transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.16]"
                    >
                      <Plus strokeWidth={1.5} className="h-4 w-4" />
                      <span>Gang</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deviceManager.toggleSprintMacro()}
                      className={`h-9 rounded-lg px-3 text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] ${
                        shifter.sprintMacroActive
                          ? "border border-[#eab308]/50 bg-[#eab308]/15 text-[#eab308]"
                          : "bg-[#ededed] text-[#0f0f10] hover:bg-white"
                      }`}
                    >
                      {shifter.sprintMacroActive ? "Rollgang" : "Sprint"}
                    </button>
                  </div>
                </div>

                <div className="rounded-lg border border-[#ededed]/[0.08] bg-[#141415] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#a1a1a6]">
                      ERG-Zielleistung
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[#85858b]">
                      {ftp > 0
                        ? `${Math.round((shifter.ergTargetWatts / ftp) * 100)} % FTP`
                        : "—"}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        deviceManager.setMode("erg");
                        deviceManager.adjustErgWatts(-5);
                      }}
                      className="h-9 rounded-lg border border-[#ededed]/[0.08] bg-[#232325] px-2.5 font-mono text-xs font-medium text-[#ededed] transition-[border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.16]"
                    >
                      −5
                    </button>
                    <input
                      type="number"
                      min={50}
                      max={1500}
                      aria-label="ERG-Zielleistung in Watt"
                      value={ergInput}
                      onChange={(e) => setErgInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleApplyErg();
                      }}
                      className="h-9 w-full rounded-lg border border-[#ededed]/35 bg-[#0f0f10] px-3 text-center font-mono text-base font-medium tabular-nums text-[#ededed]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        deviceManager.setMode("erg");
                        deviceManager.adjustErgWatts(5);
                      }}
                      className="h-9 rounded-lg border border-[#ededed]/[0.08] bg-[#232325] px-2.5 font-mono text-xs font-medium text-[#ededed] transition-[border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.16]"
                    >
                      +5
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyErg}
                      className="h-9 rounded-lg bg-[#ededed] px-3 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white active:scale-[0.98]"
                    >
                      Setzen
                    </button>
                  </div>
                  <div className="mt-3 flex gap-2">
                    {[65, 90, 100].map((pct) => {
                      const target = Math.round((ftp * pct) / 100);
                      return (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => {
                            setErgInput(String(target));
                            deviceManager.setMode("erg");
                            deviceManager.setErgWatts(target);
                          }}
                          className="h-8 flex-1 rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] font-mono text-xs tabular-nums text-[#a1a1a6] transition-[background-color,border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.14] hover:bg-[#232325] hover:text-[#ededed]"
                        >
                          {pct} % · {target} W
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            <section className="flex flex-col justify-between rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6">
              <div>
                <h2 className="text-sm font-medium text-[#ededed]">
                  Training starten
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[#a1a1a6]">
                  Kein aktives Workout. Wähle ein Radball-, Ausdauer- oder
                  FTP-Preset aus.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveView("workouts")}
                  className="mt-4 flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#ededed] px-4 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white active:scale-[0.98]"
                >
                  <Dumbbell strokeWidth={1.5} className="h-4 w-4" />
                  <span>Workout auswählen</span>
                </button>
              </div>

              {trainerStatus !== "connected" || rideStatus !== "connected" ? (
                <div className="mt-5 space-y-2 border-t border-[#ededed]/[0.08] pt-4">
                  {trainerStatus !== "connected" ? (
                    <button
                      type="button"
                      onClick={() => deviceManager.connectTrainer()}
                      className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[#ededed]/[0.1] bg-[#232325] px-3 text-xs font-medium text-[#ededed] transition-[border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.2]"
                    >
                      <Bluetooth strokeWidth={1.5} className="h-4 w-4 text-[#85858b]" />
                      <span>Trainer verbinden (FTMS)</span>
                    </button>
                  ) : null}
                  {rideStatus !== "connected" ? (
                    <button
                      type="button"
                      onClick={() => deviceManager.connectRide()}
                      className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[#ededed]/[0.1] bg-[#141415] px-3 text-xs font-medium text-[#a1a1a6] transition-[border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.18] hover:text-[#ededed]"
                    >
                      <Bluetooth strokeWidth={1.5} className="h-4 w-4 text-[#85858b]" />
                      <span>Zwift Ride verbinden</span>
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="mt-5 flex items-center gap-2 border-t border-[#ededed]/[0.08] pt-4 text-xs text-[#a1a1a6]">
                  <StatusDot tone="positive" />
                  <span>Trainer und Zwift Ride verbunden</span>
                </div>
              )}
            </section>
          </div>
        )
      ) : null}
    </div>
  );
}

function GearLadder({
  grades,
  gearIndex,
  recoveryGearIndex,
  sprintGearIndex,
  sprintMacroActive,
  compact = false,
}: {
  grades: number[];
  gearIndex: number;
  recoveryGearIndex: number;
  sprintGearIndex: number;
  sprintMacroActive: boolean;
  compact?: boolean;
}) {
  if (grades.length === 0) return null;
  const minGrade = Math.min(...grades);
  const maxGrade = Math.max(...grades);
  const span = Math.max(0.1, maxGrade - minGrade);

  return (
    <div
      className={
        compact
          ? "flex h-5 w-28 items-end gap-0.5"
          : "flex h-10 items-end gap-1 rounded-[6px] border border-[#ededed]/[0.06] bg-[#0f0f10] px-2 py-2"
      }
      aria-label={`Gang ${gearIndex + 1} von ${grades.length}`}
    >
      {grades.map((grade, idx) => {
        const pct = 25 + ((grade - minGrade) / span) * 75;
        const isActive = idx === gearIndex;
        const isSprint = idx === sprintGearIndex;
        const isRecovery = idx === recoveryGearIndex;
        const barClass = isActive
          ? sprintMacroActive || isSprint
            ? "bg-[#eab308]"
            : "bg-[#ededed]"
          : isSprint
            ? "bg-[#eab308]/35"
            : isRecovery
              ? "bg-[#4cc38a]/35"
              : "bg-[#232325]";

        return (
          <div
            key={`${idx}-${grade}`}
            className={`flex-1 rounded-[2px] transition-[background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${barClass}`}
            style={{ height: `${Math.round(pct)}%` }}
            title={`G${idx + 1}: ${grade > 0 ? "+" : ""}${grade.toFixed(1)} %`}
          />
        );
      })}
    </div>
  );
}

function MiniStat({
  label,
  value,
  accent = "text-[#ededed]",
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div>
      <div className="text-xs text-[#85858b]">{label}</div>
      <div className={`mt-1 font-mono text-sm font-medium tabular-nums ${accent}`}>
        {value}
      </div>
    </div>
  );
}
