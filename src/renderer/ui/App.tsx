import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  BluetoothSearching,
  Dumbbell,
  Gauge,
  Gamepad2,
  HeartPulse,
  History,
  Play,
  Save,
  Settings,
  Trash2,
} from "lucide-react";
import type { MenuAction } from "@shared/types";
import { deviceManager } from "../ble/device-manager";
import type { BleConnectionState } from "../ble/ftms-client";
import { workoutController } from "../engine/workout-controller";
import { useAppStore, type ActiveView } from "../store/app-store";
import { useBleStore } from "../store/ble-store";
import { useWorkoutStore } from "../store/workout-store";
import { BleDevicePickerModal } from "./components/BleDevicePickerModal";
import { SessionSummaryModal } from "./components/SessionSummaryModal";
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

const VIEW_ORDER: ActiveView[] = ["hud", "workouts", "history", "settings"];

export function App() {
  const activeView = useAppStore((s) => s.activeView);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const hydrate = useAppStore((s) => s.hydrate);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const settings = useAppStore((s) => s.settings);
  const gearProfiles = useAppStore((s) => s.gearProfiles);
  const mappings = useAppStore((s) => s.mappings);

  const trainer = useBleStore((s) => s.trainer);
  const ride = useBleStore((s) => s.ride);
  const hr = useBleStore((s) => s.hr);
  const hrBpm = useBleStore((s) => s.hrBpm);
  const rideRole = useBleStore((s) => s.rideRole);
  const rideBatteryPct = useBleStore((s) => s.rideBatteryPct);
  const slaveBanner = useBleStore((s) => s.slaveBanner);
  const picker = useBleStore((s) => s.picker);
  const pickerVisible = picker.visible;
  const learnTarget = useBleStore((s) => s.learnTarget);
  const pauseOverlayOpen = useBleStore((s) => s.pauseOverlayOpen);
  const setPauseOverlayOpen = useBleStore((s) => s.setPauseOverlayOpen);
  const lastActionFeedback = useBleStore((s) => s.lastActionFeedback);
  const hudCompact = useBleStore((s) => s.hudCompact);

  const workoutStatus = useWorkoutStore((s) => s.status);
  const completedSummary = useWorkoutStore((s) => s.completedSummary);
  const trainerDisconnectedDuringWorkout = useWorkoutStore(
    (s) => s.trainerDisconnectedDuringWorkout,
  );
  const isWorkoutActive =
    workoutStatus === "running" || workoutStatus === "paused";
  const hideSidebar = activeView === "hud" && hudCompact;

  const [pauseMenuIndex, setPauseMenuIndex] = useState(0);

  useEffect(() => {
    void hydrate();
    deviceManager.init();
    workoutController.init();
    return () => {
      workoutController.dispose();
      deviceManager.dispose();
    };
  }, [hydrate]);

  useEffect(() => {
    if (loading) return;
    deviceManager.syncSettings(settings, gearProfiles, mappings);
    workoutController.syncConfig();
  }, [loading, settings, gearProfiles, mappings]);

  useEffect(() => {
    const context =
      activeView === "hud" &&
      !pauseOverlayOpen &&
      !pickerVisible &&
      !learnTarget &&
      !completedSummary
        ? "ride"
        : "menu";
    deviceManager.setInputContext(context);
  }, [activeView, pauseOverlayOpen, pickerVisible, learnTarget, completedSummary]);

  useEffect(() => {
    const handler = (action: MenuAction) => {
      const ble = useBleStore.getState();

      if (ble.picker.visible) {
        if (action === "MENU_BACK") {
          deviceManager.cancelPicker();
        }
        return;
      }

      if (useWorkoutStore.getState().completedSummary) {
        if (action === "MENU_BACK") {
          workoutController.dismissCompletedModal();
        }
        return;
      }

      if (ble.pauseOverlayOpen) {
        const active = workoutController.isWorkoutActive();
        if (action === "PAUSE_RESUME" || action === "MENU_BACK") {
          if (active) {
            workoutController.resume();
          } else {
            ble.setPauseOverlayOpen(false);
          }
          return;
        }
        if (action === "MENU_UP" || action === "MENU_SCROLL_UP") {
          setPauseMenuIndex((prev) => (prev + 2) % 3);
          return;
        }
        if (action === "MENU_DOWN" || action === "MENU_SCROLL_DOWN") {
          setPauseMenuIndex((prev) => (prev + 1) % 3);
          return;
        }
        if (action === "MENU_SELECT") {
          if (active) {
            if (pauseMenuIndex === 0) {
              workoutController.resume();
            } else if (pauseMenuIndex === 1) {
              workoutController.finishAndSave();
            } else {
              void workoutController.discard();
            }
          } else if (pauseMenuIndex === 0) {
            ble.setPauseOverlayOpen(false);
          } else if (pauseMenuIndex === 1) {
            ble.setPauseOverlayOpen(false);
            setActiveView("settings");
          } else {
            ble.setPauseOverlayOpen(false);
            setActiveView("workouts");
          }
        }
        return;
      }

      const currentIdx = VIEW_ORDER.indexOf(useAppStore.getState().activeView);
      if (action === "MENU_RIGHT" || action === "MENU_SCROLL_DOWN") {
        setActiveView(VIEW_ORDER[(currentIdx + 1) % VIEW_ORDER.length]);
      } else if (action === "MENU_LEFT" || action === "MENU_SCROLL_UP") {
        setActiveView(
          VIEW_ORDER[(currentIdx - 1 + VIEW_ORDER.length) % VIEW_ORDER.length],
        );
      } else if (action === "MENU_DOWN" || action === "MENU_UP") {
        const focusables = Array.from(
          document.querySelectorAll<HTMLElement>(
            "main button:not(:disabled), main input:not(:disabled), main select:not(:disabled)",
          ),
        );
        if (focusables.length === 0) return;
        const activeEl = document.activeElement as HTMLElement | null;
        const idx = activeEl ? focusables.indexOf(activeEl) : -1;
        const nextIdx =
          action === "MENU_DOWN"
            ? (idx + 1) % focusables.length
            : (idx - 1 + focusables.length) % focusables.length;
        focusables[nextIdx].focus();
      } else if (action === "MENU_SELECT") {
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl && activeEl.tagName === "BUTTON") {
          activeEl.click();
        }
      } else if (action === "MENU_BACK") {
        setActiveView("hud");
      }
    };

    deviceManager.setMenuHandler(handler);
    return () => {
      deviceManager.setMenuHandler(null);
    };
  }, [pauseMenuIndex, setActiveView]);

  const showFeedback =
    lastActionFeedback && Date.now() - lastActionFeedback.timestamp < 2500;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-zinc-950 text-zinc-100">
      {!hideSidebar ? (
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
                Phase 3 · Workout-Engine &amp; HUD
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
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-zinc-800/80 bg-zinc-950/90 px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="shrink-0 text-sm font-semibold text-zinc-100">
              {NAV_ITEMS.find((item) => item.id === activeView)?.label}
            </span>
            {showFeedback ? (
              <span className="truncate rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
                {lastActionFeedback.inputLabel} → {lastActionFeedback.label}
              </span>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <DeviceChip
              icon={Bluetooth}
              label="Trainer"
              status={trainer.status}
              detail={
                trainer.status === "connected"
                  ? trainer.deviceName || "FTMS"
                  : trainer.status === "scanning"
                    ? "Scannt…"
                    : trainer.status === "connecting"
                      ? "Verbindet…"
                      : trainer.status === "error"
                        ? "Fehler"
                        : "Verbinden"
              }
              onClick={() => deviceManager.connectTrainer()}
            />
            <DeviceChip
              icon={Gamepad2}
              label="Zwift Ride"
              status={ride.status}
              detail={
                ride.status === "connected"
                  ? [
                      rideRole === "master"
                        ? "L (Master)"
                        : rideRole === "slave"
                          ? "R (Slave)"
                          : "Taste drücken…",
                      rideBatteryPct !== null ? `${rideBatteryPct}%` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : ride.status === "scanning"
                    ? "Scannt…"
                    : ride.status === "connecting"
                      ? "Verbindet…"
                      : ride.status === "error"
                        ? "Fehler"
                        : "Verbinden"
              }
              onClick={() => deviceManager.connectRide()}
            />
            <DeviceChip
              icon={HeartPulse}
              label="HR"
              status={hr.status}
              detail={
                hr.status === "connected"
                  ? hrBpm !== null
                    ? `${hrBpm} BPM`
                    : "Verbunden"
                  : hr.status === "scanning"
                    ? "Scannt…"
                    : hr.status === "connecting"
                      ? "Verbindet…"
                      : hr.status === "error"
                        ? "Fehler"
                        : "Verbinden"
              }
              onClick={() => deviceManager.connectHr()}
            />
          </div>
        </header>

        {picker.active && picker.autoConnecting && !picker.visible ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/40 bg-amber-500/10 px-6 py-2 text-xs text-amber-100">
            <div className="flex items-center gap-2">
              <BluetoothSearching className="h-4 w-4 shrink-0 animate-pulse text-amber-400" />
              <span>{picker.hint}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => deviceManager.revealPicker()}
                className="rounded-md bg-amber-500 px-2.5 py-1 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
              >
                Manuell wählen
              </button>
              <button
                type="button"
                onClick={() => deviceManager.cancelPicker()}
                className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
              >
                Abbrechen
              </button>
            </div>
          </div>
        ) : null}

        {slaveBanner.visible ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/40 bg-amber-500/15 px-6 py-2.5 text-xs text-amber-100">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                {slaveBanner.switchCandidateId
                  ? "Rechter Controller (Slave) erkannt — der linke Master ist verfügbar."
                  : "Nur rechter Controller (Slave) aktiv (Fallback-Modus, linke Seite ist aus)."}
              </span>
            </div>
            {slaveBanner.switchCandidateId ? (
              <button
                type="button"
                onClick={() => deviceManager.switchRideToMaster()}
                className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
              >
                Auf Links (Master) wechseln
              </button>
            ) : null}
          </div>
        ) : null}

        {trainerDisconnectedDuringWorkout && isWorkoutActive ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-500/50 bg-red-950/60 px-6 py-2.5 text-xs text-red-100">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
              <span>
                Smart-Trainer getrennt — Workout wurde automatisch pausiert. Verbinde
                den Trainer neu und setze fort.
              </span>
            </div>
            <button
              type="button"
              onClick={() => deviceManager.connectTrainer()}
              className="rounded-lg bg-red-500 px-3 py-1 text-xs font-semibold text-white transition hover:bg-red-400"
            >
              Neu verbinden
            </button>
          </div>
        ) : null}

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

      <BleDevicePickerModal />
      <SessionSummaryModal />

      {pauseOverlayOpen ? (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-zinc-700 bg-zinc-900 p-6 shadow-2xl">
            <h2 className="text-lg font-semibold text-white">Pausiert</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Steuerung per Zwift Ride: ▲/▼ wählen · A bestätigen · Ein/Aus oder B
              fortsetzen.
            </p>
            <div className="mt-5 space-y-2">
              {(isWorkoutActive
                ? [
                    {
                      label: "Fortsetzen",
                      icon: Play,
                      onSelect: () => workoutController.resume(),
                      danger: false,
                    },
                    {
                      label: "Beenden & Speichern",
                      icon: Save,
                      onSelect: () => workoutController.finishAndSave(),
                      danger: false,
                    },
                    {
                      label: "Verwerfen",
                      icon: Trash2,
                      onSelect: () => void workoutController.discard(),
                      danger: true,
                    },
                  ]
                : [
                    {
                      label: "Fortsetzen",
                      icon: Play,
                      onSelect: () => setPauseOverlayOpen(false),
                      danger: false,
                    },
                    {
                      label: "Zu den Einstellungen",
                      icon: Settings,
                      onSelect: () => {
                        setPauseOverlayOpen(false);
                        setActiveView("settings");
                      },
                      danger: false,
                    },
                    {
                      label: "Zu den Workouts",
                      icon: Dumbbell,
                      onSelect: () => {
                        setPauseOverlayOpen(false);
                        setActiveView("workouts");
                      },
                      danger: false,
                    },
                  ]
              ).map((item, idx) => {
                const Icon = item.icon;
                const focused = pauseMenuIndex === idx;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onSelect}
                    onMouseEnter={() => setPauseMenuIndex(idx)}
                    className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium transition ${
                      focused
                        ? item.danger
                          ? "border-red-500 bg-red-500/20 text-red-200"
                          : "border-amber-500 bg-amber-500/20 text-amber-200"
                        : item.danger
                          ? "border-zinc-800 bg-zinc-950/60 text-red-300 hover:border-red-500/50"
                          : "border-zinc-800 bg-zinc-950/60 text-zinc-200 hover:border-zinc-600"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DeviceChip({
  icon: Icon,
  label,
  status,
  detail,
  onClick,
}: {
  icon: typeof Bluetooth;
  label: string;
  status: BleConnectionState;
  detail: string;
  onClick: () => void;
}) {
  const dotClass =
    status === "connected"
      ? "bg-emerald-400"
      : status === "scanning" || status === "connecting"
        ? "bg-amber-400 animate-pulse"
        : status === "error"
          ? "bg-red-400"
          : "bg-zinc-600";

  const borderClass =
    status === "connected"
      ? "border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20"
      : status === "error"
        ? "border-red-500/40 bg-red-500/10 hover:bg-red-500/20"
        : "border-zinc-800 bg-zinc-900/70 hover:border-zinc-600 hover:bg-zinc-800/80";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs transition ${borderClass}`}
      title={
        status === "connected"
          ? `${label} trennen`
          : `${label} per BLE verbinden`
      }
    >
      <span className={`h-2 w-2 rounded-full ${dotClass}`} />
      <Icon className="h-3.5 w-3.5 text-zinc-300" />
      <span className="font-medium text-zinc-200">{label}</span>
      <span className="max-w-28 truncate text-[11px] text-zinc-400">
        {detail}
      </span>
    </button>
  );
}
