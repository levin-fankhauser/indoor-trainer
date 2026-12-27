import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bluetooth,
  Dumbbell,
  Flag,
  Flame,
  Gauge,
  HeartPulse,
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
import { getZoneForPower } from "@shared/training-zones";
import { formatDuration } from "@shared/workout-presets";
import { deviceManager } from "../../ble/device-manager";
import { workoutController } from "../../engine/workout-controller";
import { useAppStore } from "../../store/app-store";
import { useBleStore } from "../../store/ble-store";
import { useWorkoutStore } from "../../store/workout-store";
import { WorkoutProfileChart } from "../components/WorkoutProfileChart";

export function LiveHudView() {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setActiveView = useAppStore((s) => s.setActiveView);

  const trainerStatus = useBleStore((s) => s.trainer.status);
  const rideStatus = useBleStore((s) => s.ride.status);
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

  const ftp = settings?.ftpWatts ?? 250;
  const ftpPct =
    powerWatts !== null && ftp > 0 ? Math.round((powerWatts / ftp) * 100) : null;
  const activeZone =
    powerWatts !== null && ftp > 0 ? getZoneForPower(powerWatts, ftp) : null;
  const audioEnabled = settings?.audioEnabled ?? true;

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

  const metrics = [
    {
      label: "Leistung",
      value: powerWatts !== null ? String(powerWatts) : "—",
      unit: "W",
      badge: activeZone ? activeZone.shortLabel : null,
      badgeClass: activeZone?.colorClass ?? "",
      sub:
        snapshot?.activeMode === "erg" && snapshot.targetWatts !== null
          ? `Ziel: ${snapshot.targetWatts} W${
              snapshot.ergOffsetWatts !== 0
                ? ` (${snapshot.ergOffsetWatts > 0 ? "+" : ""}${snapshot.ergOffsetWatts})`
                : ""
            }`
          : ftpPct !== null
            ? `${ftpPct} % FTP (FTP: ${ftp} W)`
            : `FTP: ${ftp} W`,
      icon: Zap,
      accent: "text-amber-400",
    },
    {
      label: "Drehmoment",
      value: torqueNm !== null ? torqueNm.toFixed(1) : "—",
      unit: "Nm",
      badge: null,
      badgeClass: "",
      sub:
        speedKmh !== null
          ? `Speed: ${speedKmh.toFixed(1)} km/h`
          : "M = P / (2π · RPM/60)",
      icon: Flame,
      accent: "text-orange-400",
    },
    {
      label: "Trittfrequenz",
      value: cadenceRpm !== null ? cadenceRpm.toFixed(0) : "—",
      unit: "RPM",
      badge: targetCadence ? `Ziel ~${targetCadence}` : null,
      badgeClass: "text-sky-300 bg-sky-500/20 border-sky-500/40",
      sub: targetCadence
        ? `Soll-Frequenz: ~${targetCadence} RPM`
        : "Freie Trittfrequenz",
      icon: Gauge,
      accent: "text-sky-400",
    },
    {
      label: "Herzfrequenz",
      value: hrBpm !== null ? String(hrBpm) : "—",
      unit: "BPM",
      badge: null,
      badgeClass: "",
      sub:
        hrSource === "hrs"
          ? "Quelle: BLE HR-Gurt (0x180D)"
          : hrSource === "ftms"
            ? "Quelle: FTMS-Bridge (0x2AD2)"
            : "HRS 0x180D / FTMS-Bridge",
      icon: HeartPulse,
      accent: "text-rose-400",
    },
  ];

  return (
    <div
      className={`mx-auto flex flex-col gap-5 ${
        hudCompact ? "h-full max-w-none justify-between" : "max-w-6xl"
      }`}
    >
      {/* Top status & mode strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
          <span
            className={`rounded-full px-2.5 py-1 font-semibold uppercase tracking-wide ${
              shifter.mode === "slope"
                ? shifter.sprintMacroActive
                  ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                  : "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                : "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30"
            }`}
          >
            {shifter.mode === "slope"
              ? shifter.sprintMacroActive
                ? `Slope · Sprint (${formattedGrade})`
                : matchesGearStep
                  ? `Slope · Gang ${shifter.gearIndex + 1} (${formattedGrade})`
                  : `Slope (${formattedGrade})`
              : `ERG · ${shifter.ergTargetWatts} W`}
          </span>

          {isWorkoutActive ? (
            <span className="truncate rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1 font-medium text-zinc-100">
              {workoutTitle}
              {workoutStatus === "paused" ? " · PAUSIERT" : ""}
            </span>
          ) : null}

          {lapCount > 0 ? (
            <span className="flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200">
              <Flag className="h-3 w-3 text-amber-400" />
              <span className="tabular-nums">{lapCount} Runden</span>
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void updateSettings({ audioEnabled: !audioEnabled })}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              audioEnabled
                ? "border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-600"
                : "border-rose-500/40 bg-rose-500/15 text-rose-300"
            }`}
            title="Audio-Cues umschalten (Y)"
          >
            {audioEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span>{audioEnabled ? "Audio" : "Stumm"}</span>
          </button>

          <button
            type="button"
            onClick={toggleHudCompact}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-white"
          >
            {hudCompact ? (
              <>
                <Maximize2 className="h-3.5 w-3.5" />
                <span>Details (A)</span>
              </>
            ) : (
              <>
                <Minimize2 className="h-3.5 w-3.5" />
                <span>Vollbild-HUD (A)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Reactive command high-contrast overlay banner */}
      {activeReactive ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-red-400 bg-red-600/25 px-6 py-5 shadow-lg shadow-red-950/50">
          <div className="flex items-center gap-4">
            <AlertTriangle className="h-10 w-10 shrink-0 animate-pulse text-red-300" />
            <div>
              <div className="text-4xl font-black uppercase tracking-tight text-white">
                {activeReactive.label}
              </div>
              <div className="mt-0.5 text-sm font-semibold text-red-100">
                {activeReactive.cueText ?? "Voller Einsatz!"} · Slope{" "}
                {activeReactive.gradePercent > 0 ? "+" : ""}
                {activeReactive.gradePercent.toFixed(1)} %
              </div>
            </div>
          </div>
          <div className="tabular-nums text-6xl font-black text-white">
            {Math.ceil(activeReactive.remainingSec)}
            <span className="ml-1 text-2xl font-bold text-red-200">s</span>
          </div>
        </div>
      ) : snapshot?.preSwitchActive ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-amber-400 bg-amber-500/20 px-6 py-4">
          <div className="flex items-center gap-3">
            <Zap className="h-7 w-7 animate-pulse text-amber-300" />
            <div>
              <div className="text-xl font-extrabold uppercase tracking-wide text-amber-100">
                Pre-Switch → Slope{" "}
                {snapshot.preSwitchGradePct !== null
                  ? `${snapshot.preSwitchGradePct > 0 ? "+" : ""}${snapshot.preSwitchGradePct.toFixed(1)} %`
                  : ""}
              </div>
              <div className="text-xs font-medium text-amber-200/90">
                Nächster Block: {nextBlock?.label ?? "Sprint"} — fertig machen!
              </div>
            </div>
          </div>
          <div className="tabular-nums text-4xl font-black text-amber-200">
            {snapshot.preSwitchRemainingSec} s
          </div>
        </div>
      ) : null}

      {/* Core high-contrast 4-metric grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(({ label, value, unit, badge, badgeClass, sub, icon: Icon, accent }) => (
          <div
            key={label}
            className={`flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900/70 ${
              hudCompact ? "p-7" : "p-6"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {label}
              </span>
              <div className="flex items-center gap-2">
                {badge ? (
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${badgeClass}`}
                  >
                    {badge}
                  </span>
                ) : null}
                <Icon className={`h-5 w-5 ${accent}`} />
              </div>
            </div>
            <div className="my-4 flex items-baseline gap-2">
              <span
                className={`tabular-nums ${
                  value === "—"
                    ? "font-light tracking-normal text-zinc-600"
                    : "font-bold tracking-tight text-white"
                } ${hudCompact ? "text-7xl xl:text-8xl" : "text-6xl"}`}
              >
                {value === "—" ? "--" : value}
              </span>
              <span className="text-xl font-semibold text-zinc-500">{unit}</span>
            </div>
            <div className="text-xs text-zinc-400">{sub}</div>
          </div>
        ))}
      </div>

      {/* Active workout interval countdown & controls */}
      {isWorkoutActive && snapshot ? (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-baseline gap-5">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Intervall
                </div>
                <div
                  className={`tabular-nums font-black text-white ${
                    hudCompact ? "text-6xl" : "text-5xl"
                  }`}
                >
                  {formatDuration(Math.ceil(snapshot.blockRemainingSec))}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-base font-bold text-amber-300">
                  {currentBlock?.label ?? "—"}
                </div>
                <div className="mt-0.5 text-xs text-zinc-400">
                  Block {snapshot.currentBlockIndex + 1}/{snapshot.blockCount} ·
                  Verstrichen: {formatDuration(snapshot.totalElapsedSec)} ·
                  Übrig: {formatDuration(snapshot.totalRemainingSec)}
                  {snapshot.completedSprints.length > 0
                    ? ` · Sprints: ${snapshot.completedSprints.length}`
                    : ""}
                  {currentBlock?.cueText ? ` · ${currentBlock.cueText}` : ""}
                </div>
                {nextBlock ? (
                  <div className="mt-1 text-[11px] text-zinc-500">
                    Danach: {nextBlock.label} ({formatDuration(nextBlock.durationSec)})
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {snapshot.isRampStepActive ? (
                <button
                  type="button"
                  onClick={() => workoutController.abortRampToCooldown()}
                  className="rounded-lg border border-rose-500/50 bg-rose-500/20 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30"
                >
                  Ramp-Abbruch → Cool-down
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => workoutController.prevInterval()}
                className="rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-zinc-200 transition hover:bg-zinc-800"
                title="Vorheriges Intervall (◀)"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  workoutStatus === "paused"
                    ? workoutController.resume()
                    : workoutController.pause()
                }
                className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-400"
              >
                {workoutStatus === "paused" ? (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    <span>Fortsetzen</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-4 w-4 fill-current" />
                    <span>Pause</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => workoutController.skipInterval()}
                className="rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-zinc-200 transition hover:bg-zinc-800"
                title="Nächstes Intervall (▶)"
              >
                <SkipForward className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => workoutController.markLap()}
                className="rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-zinc-200 transition hover:bg-zinc-800"
                title="Runde markieren (Z)"
              >
                <Flag className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => workoutController.pause()}
                className="flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-500/25"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Beenden</span>
              </button>
            </div>
          </div>

          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                activeReactive
                  ? "bg-red-500"
                  : snapshot.preSwitchActive
                    ? "bg-amber-400"
                    : currentBlock?.isSprint
                      ? "bg-orange-500"
                      : "bg-sky-400"
              }`}
              style={{ width: `${blockProgressPct}%` }}
            />
          </div>

          <div
            className={`mt-4 grid grid-cols-2 gap-3 text-xs ${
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
              accent="text-amber-300"
            />
            <MiniStat
              label="Peak 5 s"
              value={snapshot.peak5s !== null ? `${snapshot.peak5s} W` : "—"}
              accent="text-orange-300"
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
                  accent="text-rose-300"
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

      {/* Detail view: Profile chart + streamlined active bar OR full manual controls when idle */}
      {!hudCompact ? (
        isWorkoutActive && workoutDef && snapshot ? (
          <div className="space-y-3">
            <WorkoutProfileChart
              definition={workoutDef}
              ftpWatts={ftp}
              height={175}
              currentBlockIndex={snapshot.currentBlockIndex}
              timelineSec={snapshot.plannedElapsedSec}
              livePowerTrace={livePowerTrace}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 px-4 py-2.5 text-xs">
              {snapshot.isRampStepActive ? (
                <>
                  <div className="flex items-center gap-2 text-zinc-300">
                    <span className="rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-rose-300">
                      Ramp-Test fixiert
                    </span>
                    <span className="tabular-nums font-medium text-zinc-200">
                      Ziel: {snapshot.targetWatts ?? "—"} W
                    </span>
                  </div>
                  <span className="text-zinc-500">
                    Schalten &amp; ERG-Offset während des Tests gesperrt
                  </span>
                </>
              ) : snapshot.activeMode === "erg" ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-sky-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-sky-300">
                      ERG-Anpassung
                    </span>
                    <span className="tabular-nums min-w-14 font-semibold text-zinc-100">
                      {snapshot.ergOffsetWatts > 0
                        ? `+${snapshot.ergOffsetWatts} W`
                        : `${snapshot.ergOffsetWatts} W`}
                    </span>
                    <button
                      type="button"
                      onClick={() => workoutController.adjustErgOffset(-5)}
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-semibold text-zinc-200 transition hover:bg-zinc-800"
                    >
                      −5 W
                    </button>
                    <button
                      type="button"
                      onClick={() => workoutController.adjustErgOffset(5)}
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-semibold text-zinc-200 transition hover:bg-zinc-800"
                    >
                      +5 W
                    </button>
                    {snapshot.ergOffsetWatts !== 0 ? (
                      <button
                        type="button"
                        onClick={() => workoutController.resetErgOffset()}
                        className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                      >
                        Reset
                      </button>
                    ) : null}
                  </div>

                  <span className="text-zinc-500">
                    Schalten im ERG-Block gesperrt (▲/▼ = ±5 W)
                  </span>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                      {matchesGearStep ? "Slope · Gang" : "Slope"}
                    </span>
                    <span className="tabular-nums font-semibold text-zinc-100">
                      {matchesGearStep
                        ? `G${shifter.gearIndex + 1} / ${shifter.profile.grades.length} (${formattedGrade})`
                        : formattedGrade}
                    </span>
                    <button
                      type="button"
                      onClick={() => workoutController.shiftInWorkout("down")}
                      className="rounded-md border border-zinc-700 bg-zinc-950 p-1 text-zinc-200 transition hover:bg-zinc-800"
                      title="Gang runter"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => workoutController.shiftInWorkout("up")}
                      className="rounded-md border border-zinc-700 bg-zinc-950 p-1 text-zinc-200 transition hover:bg-zinc-800"
                      title="Gang hoch"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <span className="text-zinc-500">
                    Schalten per Zwift Ride aktiv
                  </span>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Virtuelles Schalten &amp; Trainer-Steuerung
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500">
                    {shifter.profile.name} ·{" "}
                    {trainerStatus === "connected"
                      ? "Live an Trainer gekoppelt"
                      : "Trainer getrennt (Offline-Vorschau)"}
                  </p>
                </div>

                <div className="flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => deviceManager.setMode("slope")}
                    className={`rounded-md px-3 py-1 font-semibold transition ${
                      shifter.mode === "slope"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Slope
                  </button>
                  <button
                    type="button"
                    onClick={() => deviceManager.setMode("erg")}
                    className={`rounded-md px-3 py-1 font-semibold transition ${
                      shifter.mode === "erg"
                        ? "bg-sky-500/20 text-sky-300"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    ERG
                  </button>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-400">
                      Virtueller Gang
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        shifter.sprintMacroActive
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-zinc-800 text-zinc-400"
                      }`}
                    >
                      {shifter.sprintMacroActive ? "Sprint aktiv" : "Standard"}
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between">
                    <span className="tabular-nums text-3xl font-bold text-white">
                      G{shifter.gearIndex + 1}
                      <span className="ml-1 text-base font-normal text-zinc-500">
                        / {shifter.profile.grades.length}
                      </span>
                    </span>
                    <span className="tabular-nums text-xl font-semibold text-emerald-400">
                      {formattedGrade}
                    </span>
                  </div>
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => deviceManager.shiftDown()}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
                    >
                      <Minus className="h-3.5 w-3.5" />
                      <span>Gang</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deviceManager.shiftUp()}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Gang</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deviceManager.toggleSprintMacro()}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                        shifter.sprintMacroActive
                          ? "bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                          : "bg-amber-500 text-zinc-950 hover:bg-amber-400"
                      }`}
                    >
                      {shifter.sprintMacroActive ? "Rollgang" : "Sprint!"}
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-400">
                      ERG-Zielleistung
                    </span>
                    <span className="tabular-nums text-xs text-zinc-500">
                      {ftp > 0
                        ? `${Math.round((shifter.ergTargetWatts / ftp) * 100)} % FTP`
                        : "—"}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        deviceManager.setMode("erg");
                        deviceManager.adjustErgWatts(-5);
                      }}
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                    >
                      −5
                    </button>
                    <input
                      type="number"
                      min={50}
                      max={1500}
                      value={ergInput}
                      onChange={(e) => setErgInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleApplyErg();
                      }}
                      className="tabular-nums w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-center text-lg font-semibold text-white focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        deviceManager.setMode("erg");
                        deviceManager.adjustErgWatts(5);
                      }}
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                    >
                      +5
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyErg}
                      className="rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-sky-400"
                    >
                      Set
                    </button>
                  </div>
                  <div className="mt-3 flex gap-1.5">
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
                          className="tabular-nums flex-1 rounded-md border border-zinc-800 bg-zinc-900 py-1 text-[11px] font-medium text-zinc-300 hover:border-sky-500/40 hover:text-sky-200"
                        >
                          {pct}% ({target} W)
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            <section className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Training starten
                </div>
                <div className="mt-3 space-y-3">
                  <p className="text-xs leading-relaxed text-zinc-400">
                    Kein aktives Workout. Wähle ein strukturiertes Radball-,
                    Ausdauer- oder FTP-Preset aus.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveView("workouts")}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-400"
                  >
                    <Dumbbell className="h-3.5 w-3.5" />
                    <span>Workout auswählen</span>
                  </button>
                </div>
              </div>

              {trainerStatus !== "connected" || rideStatus !== "connected" ? (
                <div className="mt-5 space-y-2 border-t border-zinc-800 pt-4">
                  {trainerStatus !== "connected" ? (
                    <button
                      type="button"
                      onClick={() => deviceManager.connectTrainer()}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 ring-1 ring-amber-500/40 transition hover:bg-amber-500/25"
                    >
                      <Bluetooth className="h-3.5 w-3.5" />
                      <span>Trainer verbinden (FTMS)</span>
                    </button>
                  ) : null}
                  {rideStatus !== "connected" ? (
                    <button
                      type="button"
                      onClick={() => deviceManager.connectRide()}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
                    >
                      <Bluetooth className="h-3.5 w-3.5" />
                      <span>Zwift Ride verbinden</span>
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="mt-5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                  Hardware bereit: Trainer &amp; Zwift Ride verbunden.
                </div>
              )}
            </section>
          </div>
        )
      ) : null}
    </div>
  );
}

function MiniStat({
  label,
  value,
  accent = "text-zinc-100",
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3 py-2">
      <div className="text-[10px] font-medium uppercase tracking-wide text-zinc-500">
        {label}
      </div>
      <div className={`tabular-nums mt-0.5 text-sm font-bold ${accent}`}>
        {value}
      </div>
    </div>
  );
}
