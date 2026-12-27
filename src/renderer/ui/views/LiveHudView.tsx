import { useEffect, useState } from "react";
import {
  Bluetooth,
  Flag,
  Flame,
  Gauge,
  HeartPulse,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Zap,
} from "lucide-react";
import { deviceManager } from "../../ble/device-manager";
import { useAppStore } from "../../store/app-store";
import { useBleStore } from "../../store/ble-store";

export function LiveHudView() {
  const settings = useAppStore((s) => s.settings);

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
  const lapCount = useBleStore((s) => s.lapCount);

  const [ergInput, setErgInput] = useState(String(shifter.ergTargetWatts));

  useEffect(() => {
    setErgInput(String(shifter.ergTargetWatts));
  }, [shifter.ergTargetWatts]);

  const ftp = settings?.ftpWatts ?? 250;
  const ftpPct =
    powerWatts !== null && ftp > 0 ? Math.round((powerWatts / ftp) * 100) : null;

  const metrics = [
    {
      label: "Leistung",
      value: powerWatts !== null ? String(powerWatts) : "—",
      unit: "W",
      sub:
        ftpPct !== null
          ? `${ftpPct} % FTP (FTP: ${ftp} W)`
          : `FTP: ${ftp} W`,
      icon: Zap,
      accent: "text-amber-400",
    },
    {
      label: "Drehmoment",
      value: torqueNm !== null ? torqueNm.toFixed(1) : "—",
      unit: "Nm",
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
      sub: "Ziel Antritt: ~30 RPM",
      icon: Gauge,
      accent: "text-sky-400",
    },
    {
      label: "Herzfrequenz",
      value: hrBpm !== null ? String(hrBpm) : "—",
      unit: "BPM",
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

  const handleApplyErg = () => {
    const parsed = Number(ergInput);
    if (!Number.isFinite(parsed)) return;
    deviceManager.setMode("erg");
    deviceManager.setErgWatts(parsed);
  };

  const formattedGrade =
    shifter.gradePercent > 0
      ? `+${shifter.gradePercent.toFixed(1)} %`
      : `${shifter.gradePercent.toFixed(1)} %`;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-zinc-400">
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
                : `Slope · Gang ${shifter.gearIndex + 1} (${formattedGrade})`
              : `ERG · ${shifter.ergTargetWatts} W`}
          </span>

          {lapCount > 0 ? (
            <span className="flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200">
              <Flag className="h-3 w-3 text-amber-400" />
              <span className="tabular-nums">{lapCount} Runden</span>
            </span>
          ) : null}
        </div>

        <button
          type="button"
          onClick={toggleHudCompact}
          className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-white"
        >
          {hudCompact ? (
            <>
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Steuerung zeigen (A)</span>
            </>
          ) : (
            <>
              <Minimize2 className="h-3.5 w-3.5" />
              <span>Kompakt-HUD (A)</span>
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(({ label, value, unit, sub, icon: Icon, accent }) => (
          <div
            key={label}
            className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {label}
              </span>
              <Icon className={`h-5 w-5 ${accent}`} />
            </div>
            <div className="my-5 flex items-baseline gap-2">
              <span className="tabular-nums text-6xl font-bold tracking-tight text-white">
                {value}
              </span>
              <span className="text-xl font-semibold text-zinc-500">{unit}</span>
            </div>
            <div className="text-xs text-zinc-500">{sub}</div>
          </div>
        ))}
      </div>

      {!hudCompact ? (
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
                Intervall-Countdown
              </div>
              <div className="mt-3 flex items-baseline gap-3">
                <span className="tabular-nums text-5xl font-bold text-zinc-200">
                  00:00
                </span>
                <span className="text-xs text-zinc-500">
                  Workout-Engine ab Phase 3
                </span>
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
      ) : null}
    </div>
  );
}
