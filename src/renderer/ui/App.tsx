import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  BluetoothSearching,
  Dumbbell,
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
import { Keycap, StatusDot, type StatusTone } from "./components/Keycap";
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
  const navZone = useAppStore((s) => s.navZone);
  const setNavZone = useAppStore((s) => s.setNavZone);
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
  const hideSidebar = activeView === "hud" && hudCompact && navZone !== "sidebar";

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
      navZone === "content" &&
      !pauseOverlayOpen &&
      !pickerVisible &&
      !learnTarget &&
      !completedSummary
        ? "ride"
        : "menu";
    deviceManager.setInputContext(context);
  }, [
    activeView,
    navZone,
    pauseOverlayOpen,
    pickerVisible,
    learnTarget,
    completedSummary,
  ]);

  useEffect(() => {
    deviceManager.setIdleHudBackHandler(() => {
      const ble = useBleStore.getState();
      if (ble.hudCompact) {
        ble.setHudCompact(false);
      }
      document
        .querySelectorAll<HTMLElement>('[data-nav-focus="true"]')
        .forEach((node) => node.removeAttribute("data-nav-focus"));
      (document.activeElement as HTMLElement | null)?.blur();
      useAppStore.getState().setNavZone("sidebar");
    });
    return () => {
      deviceManager.setIdleHudBackHandler(null);
    };
  }, []);

  useEffect(() => {
    const clearControllerFocus = () => {
      document
        .querySelectorAll<HTMLElement>('[data-nav-focus="true"]')
        .forEach((node) => node.removeAttribute("data-nav-focus"));
    };

    const onPointerDown = () => {
      clearControllerFocus();
    };
    window.addEventListener("pointerdown", onPointerDown, true);

    const focusEl = (el: HTMLElement | null | undefined) => {
      clearControllerFocus();
      if (!el) return;
      el.setAttribute("data-nav-focus", "true");
      el.focus({ preventScroll: false });
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    };

    const getFocusables = (container: ParentNode): HTMLElement[] =>
      Array.from(
        container.querySelectorAll<HTMLElement>(
          "button:not(:disabled), input:not(:disabled), select:not(:disabled)",
        ),
      );

    const getDetailRows = (detailZone: HTMLElement): HTMLElement[][] => {
      const rows: HTMLElement[][] = [];
      const groups = Array.from(
        detailZone.querySelectorAll<HTMLElement>('[data-nav-param-group="true"]'),
      );
      for (const group of groups) {
        const opts = Array.from(
          group.querySelectorAll<HTMLElement>(
            '[data-nav-param-opt="true"]:not(:disabled)',
          ),
        );
        if (opts.length > 0) {
          rows.push(opts);
        }
      }
      const primaryBtn = detailZone.querySelector<HTMLElement>(
        '[data-nav-primary="true"]:not(:disabled)',
      );
      if (primaryBtn) {
        rows.push([primaryBtn]);
      }
      return rows;
    };

    const pickRowDefault = (row: HTMLElement[]): HTMLElement | undefined =>
      row.find((el) => el.dataset.active === "true") ?? row[0];

    const enterContentView = (view: ActiveView) => {
      setActiveView(view);
      setNavZone("content");
      window.requestAnimationFrame(() => {
        if (view === "workouts") {
          const selectedCard = document.querySelector<HTMLElement>(
            '[data-nav-zone="workout-list"] [data-selected="true"]',
          );
          const firstCard = document.querySelector<HTMLElement>(
            '[data-nav-zone="workout-list"] [data-nav-item="true"]',
          );
          focusEl(selectedCard ?? firstCard);
        } else if (view === "history") {
          const firstRow = document.querySelector<HTMLElement>(
            '[data-nav-zone="history-list"] [data-nav-item="true"]',
          );
          const fallbackBtn = document.querySelector<HTMLElement>(
            "main button:not(:disabled)",
          );
          focusEl(firstRow ?? fallbackBtn);
        } else if (view === "settings") {
          const firstBtn = document.querySelector<HTMLElement>(
            "main button:not(:disabled)",
          );
          focusEl(firstBtn);
        } else {
          clearControllerFocus();
          (document.activeElement as HTMLElement | null)?.blur();
        }
      });
    };

    const handler = (action: MenuAction) => {
      const ble = useBleStore.getState();
      const app = useAppStore.getState();
      const activeEl =
        document.querySelector<HTMLElement>('[data-nav-focus="true"]') ??
        (document.activeElement as HTMLElement | null);

      // Level 2 — Pause Overlay
      if (ble.pauseOverlayOpen) {
        clearControllerFocus();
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
            enterContentView("settings");
          } else {
            ble.setPauseOverlayOpen(false);
            enterContentView("workouts");
          }
        }
        return;
      }

      // Level 2 — Strict Modal Focus Trap for any open [role="dialog"]
      const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"]');
      const topDialog = dialogs[dialogs.length - 1];
      if (topDialog) {
        if (action === "MENU_BACK") {
          clearControllerFocus();
          if (ble.picker.visible) {
            deviceManager.cancelPicker();
          } else if (useWorkoutStore.getState().completedSummary) {
            workoutController.dismissCompletedModal();
          } else {
            const closeBtn = topDialog.querySelector<HTMLElement>(
              '[data-nav-cancel="true"], [aria-label="Schliessen"]',
            );
            closeBtn?.click();
          }
          return;
        }

        const dialogItems = getFocusables(topDialog);
        if (
          action === "MENU_DOWN" ||
          action === "MENU_RIGHT" ||
          action === "MENU_SCROLL_DOWN"
        ) {
          if (dialogItems.length === 0) return;
          const idx = activeEl ? dialogItems.indexOf(activeEl) : -1;
          focusEl(dialogItems[(idx + 1) % dialogItems.length]);
          return;
        }
        if (
          action === "MENU_UP" ||
          action === "MENU_LEFT" ||
          action === "MENU_SCROLL_UP"
        ) {
          if (dialogItems.length === 0) return;
          const idx = activeEl ? dialogItems.indexOf(activeEl) : -1;
          focusEl(
            dialogItems[(idx - 1 + dialogItems.length) % dialogItems.length],
          );
          return;
        }
        if (action === "MENU_SELECT") {
          if (activeEl && topDialog.contains(activeEl)) {
            if (
              activeEl.tagName === "BUTTON" ||
              (activeEl.tagName === "INPUT" &&
                (activeEl as HTMLInputElement).type === "checkbox")
            ) {
              activeEl.click();
            }
          } else if (dialogItems.length > 0) {
            focusEl(dialogItems[0]);
          }
        }
        return;
      }

      // Level 0 — Apple-TV Left Sidebar
      if (app.navZone === "sidebar") {
        clearControllerFocus();
        const currentIdx = VIEW_ORDER.indexOf(app.activeView);
        if (action === "MENU_DOWN" || action === "MENU_SCROLL_DOWN") {
          setActiveView(VIEW_ORDER[(currentIdx + 1) % VIEW_ORDER.length]);
        } else if (action === "MENU_UP" || action === "MENU_SCROLL_UP") {
          setActiveView(
            VIEW_ORDER[(currentIdx - 1 + VIEW_ORDER.length) % VIEW_ORDER.length],
          );
        } else if (action === "MENU_SELECT" || action === "MENU_RIGHT") {
          enterContentView(app.activeView);
        } else if (action === "MENU_BACK") {
          enterContentView("hud");
        }
        return;
      }

      // Level 1 — Screen Content
      if (app.activeView === "workouts") {
        const detailZone = document.querySelector<HTMLElement>(
          '[data-nav-zone="workout-detail"]',
        );
        const listZone = document.querySelector<HTMLElement>(
          '[data-nav-zone="workout-list"]',
        );
        const inDetail = Boolean(
          detailZone && activeEl && detailZone.contains(activeEl),
        );

        if (inDetail && detailZone) {
          const backToList = () => {
            const selectedCard = listZone?.querySelector<HTMLElement>(
              '[data-selected="true"]',
            );
            const firstCard = listZone?.querySelector<HTMLElement>(
              '[data-nav-item="true"]',
            );
            focusEl(selectedCard ?? firstCard);
          };

          if (action === "MENU_BACK") {
            backToList();
            return;
          }

          const rows = getDetailRows(detailZone);
          if (rows.length === 0) {
            backToList();
            return;
          }

          let rowIdx = -1;
          let colIdx = -1;
          for (let r = 0; r < rows.length; r++) {
            const c = activeEl ? rows[r].indexOf(activeEl) : -1;
            if (c >= 0) {
              rowIdx = r;
              colIdx = c;
              break;
            }
          }

          if (rowIdx === -1) {
            focusEl(pickRowDefault(rows[rows.length - 1]));
            return;
          }

          if (action === "MENU_DOWN" || action === "MENU_SCROLL_DOWN") {
            const nextRow = rows[(rowIdx + 1) % rows.length];
            focusEl(pickRowDefault(nextRow));
            return;
          }
          if (action === "MENU_UP" || action === "MENU_SCROLL_UP") {
            const prevRow = rows[(rowIdx - 1 + rows.length) % rows.length];
            focusEl(pickRowDefault(prevRow));
            return;
          }
          if (action === "MENU_RIGHT") {
            const currentRow = rows[rowIdx];
            if (currentRow.length > 1) {
              focusEl(currentRow[(colIdx + 1) % currentRow.length]);
            }
            return;
          }
          if (action === "MENU_LEFT") {
            const currentRow = rows[rowIdx];
            const isPrimaryRow =
              currentRow.length === 1 &&
              currentRow[0].dataset.navPrimary === "true";
            if (isPrimaryRow) {
              backToList();
              return;
            }
            if (currentRow.length > 1) {
              focusEl(
                currentRow[(colIdx - 1 + currentRow.length) % currentRow.length],
              );
            } else {
              backToList();
            }
            return;
          }
          if (action === "MENU_SELECT") {
            if (activeEl && activeEl.tagName === "BUTTON") {
              const targetRef = activeEl;
              targetRef.click();
              window.requestAnimationFrame(() => {
                if (targetRef.isConnected) {
                  focusEl(targetRef);
                }
              });
            }
          }
          return;
        }

        // Workout List
        if (action === "MENU_BACK" || action === "MENU_LEFT") {
          clearControllerFocus();
          activeEl?.blur();
          setNavZone("sidebar");
          return;
        }
        const cards = listZone
          ? Array.from(
              listZone.querySelectorAll<HTMLElement>('[data-nav-item="true"]'),
            )
          : [];
        if (
          action === "MENU_DOWN" ||
          action === "MENU_SCROLL_DOWN" ||
          action === "MENU_UP" ||
          action === "MENU_SCROLL_UP"
        ) {
          if (cards.length === 0) return;
          const idx = activeEl ? cards.indexOf(activeEl) : -1;
          const delta =
            action === "MENU_DOWN" || action === "MENU_SCROLL_DOWN" ? 1 : -1;
          const nextIdx =
            idx === -1
              ? delta > 0
                ? 0
                : cards.length - 1
              : (idx + delta + cards.length) % cards.length;
          const nextCard = cards[nextIdx];
          focusEl(nextCard);
          nextCard.click(); // instant live preview on right panel
          return;
        }
        if (action === "MENU_SELECT" || action === "MENU_RIGHT") {
          if (!detailZone) return;
          const rows = getDetailRows(detailZone);
          if (rows.length === 0) return;
          const primaryBtn = detailZone.querySelector<HTMLElement>(
            '[data-nav-primary="true"]:not(:disabled)',
          );
          if (primaryBtn) {
            focusEl(primaryBtn);
          } else {
            focusEl(pickRowDefault(rows[0]));
          }
        }
        return;
      }

      if (app.activeView === "history") {
        if (app.selectedHistorySessionId !== null) {
          if (action === "MENU_BACK") {
            app.setSelectedHistorySessionId(null);
            window.requestAnimationFrame(() => {
              const firstRow = document.querySelector<HTMLElement>(
                '[data-nav-zone="history-list"] [data-nav-item="true"]',
              );
              focusEl(firstRow);
            });
            return;
          }
          const mainEl = document.querySelector("main");
          if (!mainEl) return;
          const items = getFocusables(mainEl);
          if (
            action === "MENU_DOWN" ||
            action === "MENU_RIGHT" ||
            action === "MENU_SCROLL_DOWN"
          ) {
            if (items.length === 0) return;
            const idx = activeEl ? items.indexOf(activeEl) : -1;
            focusEl(items[(idx + 1) % items.length]);
            return;
          }
          if (
            action === "MENU_UP" ||
            action === "MENU_LEFT" ||
            action === "MENU_SCROLL_UP"
          ) {
            if (items.length === 0) return;
            const idx = activeEl ? items.indexOf(activeEl) : -1;
            focusEl(items[(idx - 1 + items.length) % items.length]);
            return;
          }
          if (action === "MENU_SELECT" && activeEl?.tagName === "BUTTON") {
            activeEl.click();
          }
          return;
        }

        // History Overview
        if (action === "MENU_BACK" || action === "MENU_LEFT") {
          clearControllerFocus();
          activeEl?.blur();
          setNavZone("sidebar");
          return;
        }
        const rows = Array.from(
          document.querySelectorAll<HTMLElement>(
            '[data-nav-zone="history-list"] [data-nav-item="true"]',
          ),
        );
        const mainEl = document.querySelector("main");
        const navItems =
          rows.length > 0 ? rows : mainEl ? getFocusables(mainEl) : [];
        if (
          action === "MENU_DOWN" ||
          action === "MENU_SCROLL_DOWN" ||
          action === "MENU_UP" ||
          action === "MENU_SCROLL_UP"
        ) {
          if (navItems.length === 0) return;
          const idx = activeEl ? navItems.indexOf(activeEl) : -1;
          const delta =
            action === "MENU_DOWN" || action === "MENU_SCROLL_DOWN" ? 1 : -1;
          const nextIdx =
            idx === -1
              ? delta > 0
                ? 0
                : navItems.length - 1
              : (idx + delta + navItems.length) % navItems.length;
          focusEl(navItems[nextIdx]);
          return;
        }
        if (action === "MENU_SELECT" || action === "MENU_RIGHT") {
          if (
            activeEl &&
            (activeEl.tagName === "TR" || activeEl.tagName === "BUTTON")
          ) {
            activeEl.click();
          }
        }
        return;
      }

      if (app.activeView === "settings") {
        if (action === "MENU_BACK") {
          clearControllerFocus();
          activeEl?.blur();
          setNavZone("sidebar");
          return;
        }
        const mainEl = document.querySelector("main");
        if (!mainEl) return;
        const items = getFocusables(mainEl);
        if (
          action === "MENU_DOWN" ||
          action === "MENU_RIGHT" ||
          action === "MENU_SCROLL_DOWN"
        ) {
          if (items.length === 0) return;
          const idx = activeEl ? items.indexOf(activeEl) : -1;
          focusEl(items[(idx + 1) % items.length]);
          return;
        }
        if (
          action === "MENU_UP" ||
          action === "MENU_LEFT" ||
          action === "MENU_SCROLL_UP"
        ) {
          if (items.length === 0) return;
          const idx = activeEl ? items.indexOf(activeEl) : -1;
          focusEl(items[(idx - 1 + items.length) % items.length]);
          return;
        }
        if (
          action === "MENU_SELECT" &&
          activeEl &&
          (activeEl.tagName === "BUTTON" ||
            (activeEl.tagName === "INPUT" &&
              (activeEl as HTMLInputElement).type === "checkbox"))
        ) {
          activeEl.click();
        }
      }
    };

    deviceManager.setMenuHandler(handler);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      deviceManager.setMenuHandler(null);
    };
  }, [pauseMenuIndex, setActiveView, setNavZone]);

  const showFeedback =
    lastActionFeedback && Date.now() - lastActionFeedback.timestamp < 2500;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#141415] text-[#ededed]">
      {!hideSidebar ? (
        <aside className="flex w-60 shrink-0 flex-col border-r border-[#ededed]/[0.08] bg-[#0f0f10]">
          <div className="flex h-14 items-center gap-2.5 border-b border-[#ededed]/[0.08] px-4">
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <circle
                cx="9"
                cy="9"
                r="7.25"
                stroke="#eab308"
                strokeWidth="1.5"
              />
              <circle cx="9" cy="9" r="2.25" fill="#eab308" />
            </svg>
            <span className="text-[16px] leading-none font-medium tracking-[-0.01em] text-[#ededed]">
              Radball Trainer
            </span>
          </div>

          <nav className="flex-1 p-3">
            <div className="px-3 pt-3 pb-2 text-xs text-[#85858b]">
              Navigation
            </div>
            <div className="space-y-1">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const isActive = activeView === id;
                const isSidebarFocused =
                  isActive &&
                  navZone === "sidebar" &&
                  !pauseOverlayOpen &&
                  !pickerVisible &&
                  !completedSummary;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setActiveView(id);
                      setNavZone("content");
                    }}
                    className={`relative flex h-9 w-full items-center gap-2.5 rounded-lg border px-3 text-sm font-medium transition-[background-color,border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isSidebarFocused
                        ? "border-[#eab308]/60 bg-[#232325] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : isActive
                          ? "border-[#ededed]/[0.08] bg-[#232325] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                          : "border-transparent text-[#a1a1a6] hover:bg-[#19191b] hover:text-[#ededed]"
                    }`}
                  >
                    {isActive ? (
                      <span
                        className="absolute left-0 h-4 w-0.5 rounded-r bg-[#eab308]"
                        aria-hidden="true"
                      />
                    ) : null}
                    <Icon
                      strokeWidth={1.5}
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? "text-[#ededed]" : "text-[#85858b]"
                      }`}
                    />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </nav>

          <div className="space-y-2 border-t border-[#ededed]/[0.08] p-4 text-xs text-[#85858b]">
            <div className="flex items-center justify-between">
              <span>Aktive FTP</span>
              <span className="font-mono font-medium tabular-nums text-[#ededed]">
                {settings ? `${settings.ftpWatts} W` : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Pre-Switch</span>
              <span className="font-mono tabular-nums text-[#a1a1a6]">
                {settings ? `${settings.preSwitchSec.toFixed(1)} s` : "—"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 border-t border-[#ededed]/[0.08] pt-3 text-xs text-[#85858b]">
              {navZone === "sidebar" ? (
                <>
                  <Keycap>▲</Keycap>
                  <Keycap>▼</Keycap>
                  <span>wählen</span>
                  <span className="text-[#ededed]/20">·</span>
                  <Keycap>A</Keycap>
                  <span>öffnen</span>
                </>
              ) : (
                <>
                  <Keycap>B</Keycap>
                  <span>Menü</span>
                </>
              )}
            </div>
          </div>
        </aside>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[#ededed]/[0.08] bg-[#141415] px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="shrink-0 text-sm font-medium text-[#a1a1a6]">
              {NAV_ITEMS.find((item) => item.id === activeView)?.label}
            </span>
            {showFeedback ? (
              <span className="inline-flex min-w-0 items-center gap-1.5 truncate rounded-[6px] border border-[#ededed]/[0.1] bg-[#19191b] px-2 py-1 text-xs text-[#ededed]">
                <span className="font-mono text-[#a1a1a6]">
                  {lastActionFeedback.inputLabel}
                </span>
                <span className="text-[#85858b]">→</span>
                <span className="truncate">{lastActionFeedback.label}</span>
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
                    ? "Scannt"
                    : trainer.status === "connecting"
                      ? "Verbindet"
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
                          : "Taste drücken",
                      rideBatteryPct !== null ? `${rideBatteryPct} %` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : ride.status === "scanning"
                    ? "Scannt"
                    : ride.status === "connecting"
                      ? "Verbindet"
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
                    ? "Scannt"
                    : hr.status === "connecting"
                      ? "Verbindet"
                      : hr.status === "error"
                        ? "Fehler"
                        : "Verbinden"
              }
              onClick={() => deviceManager.connectHr()}
            />
          </div>
        </header>

        {picker.active && picker.autoConnecting && !picker.visible ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ededed]/[0.08] bg-[#19191b] px-6 py-2.5 text-xs text-[#ededed]">
            <div className="flex items-center gap-2">
              <BluetoothSearching
                strokeWidth={1.5}
                className="h-4 w-4 shrink-0 text-[#eab308]"
              />
              <span>{picker.hint}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => deviceManager.revealPicker()}
                className="h-8 rounded-lg bg-[#ededed] px-3 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white active:scale-[0.98]"
              >
                Manuell wählen
              </button>
              <button
                type="button"
                onClick={() => deviceManager.cancelPicker()}
                className="h-8 rounded-lg border border-[#ededed]/[0.1] bg-[#232325] px-3 text-xs font-medium text-[#ededed] transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.18]"
              >
                Abbrechen
              </button>
            </div>
          </div>
        ) : null}

        {slaveBanner.visible ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ededed]/[0.08] bg-[#19191b] px-6 py-2.5 text-xs text-[#ededed]">
            <div className="flex items-center gap-2">
              <AlertTriangle
                strokeWidth={1.5}
                className="h-4 w-4 shrink-0 text-[#eab308]"
              />
              <span>
                {slaveBanner.switchCandidateId
                  ? "Rechter Controller (Slave) erkannt — linker Master ist verfügbar"
                  : "Nur rechter Controller (Slave) aktiv (Fallback-Modus, linke Seite aus)"}
              </span>
            </div>
            {slaveBanner.switchCandidateId ? (
              <button
                type="button"
                onClick={() => deviceManager.switchRideToMaster()}
                className="h-8 rounded-lg bg-[#ededed] px-3 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white active:scale-[0.98]"
              >
                Auf Links (Master) wechseln
              </button>
            ) : null}
          </div>
        ) : null}

        {trainerDisconnectedDuringWorkout && isWorkoutActive ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5484d]/30 bg-[#1f1415] px-6 py-2.5 text-xs text-[#f3a3a6]">
            <div className="flex items-center gap-2">
              <AlertTriangle
                strokeWidth={1.5}
                className="h-4 w-4 shrink-0 text-[#e5484d]"
              />
              <span>
                Smart-Trainer getrennt — Workout wurde automatisch pausiert
              </span>
            </div>
            <button
              type="button"
              onClick={() => deviceManager.connectTrainer()}
              className="h-8 rounded-lg bg-[#ededed] px-3 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white active:scale-[0.98]"
            >
              Neu verbinden
            </button>
          </div>
        ) : null}

        <main className="flex-1 overflow-y-auto p-6">
          {error ? (
            <div className="mb-5 rounded-xl border border-[#e5484d]/30 bg-[#e5484d]/10 px-4 py-3 text-sm text-[#f3a3a6]">
              Fehler beim Laden oder Speichern: {error}
            </div>
          ) : null}

          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-[#a1a1a6]">
              Initialisiere lokale Datenbank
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
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#ededed]/[0.1] bg-[#19191b] p-6">
            <h2 className="text-lg font-medium text-[#ededed]">Pausiert</h2>
            <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-[#85858b]">
              <Keycap>▲</Keycap>
              <Keycap>▼</Keycap>
              <span>wählen</span>
              <span className="text-[#ededed]/20">·</span>
              <Keycap>A</Keycap>
              <span>ok</span>
              <span className="text-[#ededed]/20">·</span>
              <Keycap>B</Keycap>
              <span>fortsetzen</span>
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
                      label: "Beenden & speichern",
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
                    className={`flex h-11 w-full items-center gap-3 rounded-lg border px-4 text-sm font-medium transition-[background-color,border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      focused
                        ? item.danger
                          ? "border-[#e5484d]/60 bg-[#e5484d]/[0.12] text-[#f3a3a6]"
                          : "border-[#eab308]/60 bg-[#232325] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : item.danger
                          ? "border-[#ededed]/[0.08] bg-[#141415] text-[#f3a3a6]/80 hover:border-[#e5484d]/40"
                          : "border-[#ededed]/[0.08] bg-[#141415] text-[#a1a1a6] hover:border-[#ededed]/[0.14] hover:text-[#ededed]"
                    }`}
                  >
                    <Icon strokeWidth={1.5} className="h-4 w-4 shrink-0" />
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
  const tone: StatusTone =
    status === "connected"
      ? "positive"
      : status === "scanning" || status === "connecting"
        ? "accent"
        : status === "error"
          ? "negative"
          : "neutral";

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-8 items-center gap-2 rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] px-3 text-xs transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.14] hover:bg-[#232325]"
      title={
        status === "connected"
          ? `${label} trennen`
          : `${label} per BLE verbinden`
      }
    >
      <StatusDot tone={tone} />
      <Icon strokeWidth={1.5} className="h-4 w-4 shrink-0 text-[#85858b]" />
      <span className="font-medium text-[#ededed]">{label}</span>
      <span className="max-w-28 truncate font-mono text-xs text-[#85858b]">
        {detail}
      </span>
    </button>
  );
}
