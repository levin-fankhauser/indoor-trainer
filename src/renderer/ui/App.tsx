import { useEffect } from "react";
import {
  Activity,
  Bluetooth,
  Dumbbell,
  Gauge,
  Gamepad2,
  HeartPulse,
  History,
  Settings,
} from "lucide-react";
import { useAppStore, type ActiveView } from "../store/app-store";
import { HistoryView } from "./views/HistoryView";
import { LiveHudView } from "./views/LiveHudView";
import { SettingsView } from "./views/SettingsView";
import { WorkoutsView } from "./views/WorkoutsView";

const NAV_ITEMS: Array<{
  id: ActiveView;
  label: string;
  icon: typeof Activity;
}> = [
  { id: "hud", label: "Live HUD", icon: Activity },
  { id: "workouts", label: "Workouts", icon: Dumbbell },
  { id: "history", label: "Historie", icon: History },
  { id: "settings", label: "Einstellungen", icon: Settings },
];

export function App() {
  const activeView = useAppStore((s) => s.activeView);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const hydrate = useAppStore((s) => s.hydrate);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const settings = useAppStore((s) => s.settings);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-zinc-950 text-zinc-100">
      <aside className="flex w-60 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950">
        <div className="flex items-center gap-3 border-b border-zinc-800/80 px-5 py-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
            <Gauge className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-white">
              Radball Trainer
            </div>
            <div className="text-[11px] font-medium text-zinc-500">
              Phase 1 · Grundgerüst
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = activeView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30"
                    : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-zinc-800/80 px-4 py-3 text-xs text-zinc-500">
          <div className="flex items-center justify-between">
            <span>Aktive FTP</span>
            <span className="tabular-nums font-semibold text-zinc-200">
              {settings ? `${settings.ftpWatts} W` : "—"}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span>Pre-Switch</span>
            <span className="tabular-nums text-zinc-300">
              {settings ? `${settings.preSwitchSec.toFixed(1)} s` : "—"}
            </span>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-800/80 bg-zinc-950/90 px-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            {NAV_ITEMS.find((item) => item.id === activeView)?.label}
          </div>

          <div className="flex items-center gap-2">
            <DeviceChip icon={Bluetooth} label="Trainer (FTMS)" status="Phase 2" />
            <DeviceChip icon={Gamepad2} label="Zwift Ride" status="Phase 2" />
            <DeviceChip icon={HeartPulse} label="Herzfrequenz" status="Phase 2" />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          {error ? (
            <div className="mb-5 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
              Fehler beim Laden/Speichern: {error}
            </div>
          ) : null}

          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-zinc-400">
              Initialisiere lokale Datenbank…
            </div>
          ) : activeView === "hud" ? (
            <LiveHudView />
          ) : activeView === "workouts" ? (
            <WorkoutsView />
          ) : activeView === "history" ? (
            <HistoryView />
          ) : (
            <SettingsView />
          )}
        </main>
      </div>
    </div>
  );
}

function DeviceChip({
  icon: Icon,
  label,
  status,
}: {
  icon: typeof Bluetooth;
  label: string;
  status: string;
}) {
  return (
    <div className="flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900/70 px-3 py-1 text-xs">
      <span className="h-2 w-2 rounded-full bg-zinc-600" />
      <Icon className="h-3.5 w-3.5 text-zinc-400" />
      <span className="font-medium text-zinc-300">{label}</span>
      <span className="text-[11px] text-zinc-500">{status}</span>
    </div>
  );
}
