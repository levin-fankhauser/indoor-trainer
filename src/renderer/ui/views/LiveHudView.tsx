import { AlertCircle, ArrowRight, Flame, Gauge, HeartPulse, Zap } from "lucide-react";
import { useAppStore } from "../../store/app-store";

export function LiveHudView() {
  const settings = useAppStore((s) => s.settings);
  const gearProfiles = useAppStore((s) => s.gearProfiles);
  const setActiveView = useAppStore((s) => s.setActiveView);

  const activeProfile =
    gearProfiles.find((p) => p.id === settings?.activeGearProfileId) ??
    gearProfiles[0];

  const metrics = [
    {
      label: "Leistung",
      value: "—",
      unit: "W",
      sub: settings ? `FTP: ${settings.ftpWatts} W` : "Nicht verbunden",
      icon: Zap,
      accent: "text-amber-400",
    },
    {
      label: "Drehmoment",
      value: "—",
      unit: "Nm",
      sub: "Echtzeit ab Phase 2",
      icon: Flame,
      accent: "text-orange-400",
    },
    {
      label: "Trittfrequenz",
      value: "—",
      unit: "RPM",
      sub: "Ziel Antritt: ~30 RPM",
      icon: Gauge,
      accent: "text-sky-400",
    },
    {
      label: "Herzfrequenz",
      value: "—",
      unit: "BPM",
      sub: "HRS 0x180D / FTMS-Bridge",
      icon: HeartPulse,
      accent: "text-rose-400",
    },
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold text-amber-200">
                Phase 1 aktiv — Grundgerüst, SQLite/Drizzle &amp; BLE-Bridge stehen
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-amber-100/80">
                In Phase 2 werden Elite Rivo (FTMS), Zwift Ride (16 Tasten + Field-3-Hebel)
                und Herzfrequenz verbunden. Die driftfreie Workout-Engine mit ERG↔Slope
                Pre-Switch folgt in Phase 3.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveView("settings")}
            className="flex items-center gap-1.5 rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-500/40 transition hover:bg-amber-500/30"
          >
            <span>Einstellungen &amp; DB prüfen</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 lg:col-span-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Intervall-Countdown
          </div>
          <div className="mt-3 flex items-baseline gap-4">
            <span className="tabular-nums text-5xl font-bold text-zinc-200">00:00</span>
            <span className="text-sm text-zinc-500">Kein aktives Workout gestartet</span>
          </div>
          <div className="mt-6 h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div className="h-full w-0 rounded-full bg-amber-500" />
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Aktives Gangprofil
          </div>
          <div className="mt-3 text-base font-semibold text-zinc-100">
            {activeProfile ? activeProfile.name : "Kein Profil"}
          </div>
          {activeProfile ? (
            <div className="mt-4 space-y-2 text-xs text-zinc-400">
              <div className="flex items-center justify-between">
                <span>Rollgang (Recovery)</span>
                <span className="tabular-nums font-semibold text-emerald-400">
                  Gang {activeProfile.recoveryGearIndex + 1} (
                  {activeProfile.grades[activeProfile.recoveryGearIndex]?.toFixed(1)} %)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Sprintgang (Makro)</span>
                <span className="tabular-nums font-semibold text-amber-400">
                  Gang {activeProfile.sprintGearIndex + 1} (
                  {activeProfile.grades[activeProfile.sprintGearIndex]?.toFixed(1)} %)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Pre-Switch (ERG → Slope)</span>
                <span className="tabular-nums text-zinc-200">
                  {settings ? `${settings.preSwitchSec.toFixed(1)} s` : "—"}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
