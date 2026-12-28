import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  BluetoothSearching,
  Dumbbell,
  History,
  Play,
  Save,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import type { MenuAction } from "@shared/types";
import { deviceManager } from "../ble/device-manager";
import { workoutController } from "../engine/workout-controller";
import { useAppStore, type ActiveView } from "../store/app-store";
import { useBleStore } from "../store/ble-store";
import { useWorkoutStore } from "../store/workout-store";
import { BleDevicePickerModal } from "./components/BleDevicePickerModal";
import {
  ActionFeedbackPill,
  HeaderDeviceStatus,
} from "./components/HeaderDeviceStatus";
import { getMappedInputId, Keycap } from "./components/Keycap";
import { Modal } from "./components/Modal";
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

function findNextEnabledIndex(
  items: ReadonlyArray<{ disabled: boolean }>,
  current: number,
  delta: 1 | -1,
): number {
  if (items.length === 0) return current;
  for (let step = 1; step <= items.length; step++) {
    const next = (current + delta * step + items.length * step) % items.length;
    if (!items[next]?.disabled) {
      return next;
    }
  }
  return current;
}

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
  const isFullScreen = useAppStore((s) => s.isFullScreen);

  const trainer = useBleStore((s) => s.trainer);
  const ride = useBleStore((s) => s.ride);
  const hr = useBleStore((s) => s.hr);
  const rideFirmwareLocked = useBleStore((s) => s.rideFirmwareLocked);
  const slaveBanner = useBleStore((s) => s.slaveBanner);
  const picker = useBleStore((s) => s.picker);
  const pickerVisible = picker.visible;
  const learnTarget = useBleStore((s) => s.learnTarget);
  const pauseOverlayOpen = useBleStore((s) => s.pauseOverlayOpen);
  const pauseOverlayIntent = useBleStore((s) => s.pauseOverlayIntent);
  const setPauseOverlayOpen = useBleStore((s) => s.setPauseOverlayOpen);
  const hudCompact = useBleStore((s) => s.hudCompact);

  const workoutStatus = useWorkoutStore((s) => s.status);
  const completedSummary = useWorkoutStore((s) => s.completedSummary);
  const trainerDisconnectedDuringWorkout = useWorkoutStore(
    (s) => s.trainerDisconnectedDuringWorkout,
  );
  const isWorkoutActive =
    workoutStatus === "running" || workoutStatus === "paused";
  const hideCockpitChrome =
    activeView === "hud" && hudCompact && navZone !== "sidebar";
  const trainerNeedsReconnect =
    isWorkoutActive &&
    trainerDisconnectedDuringWorkout &&
    trainer.status !== "connected";

  const [pauseMenuIndex, setPauseMenuIndex] = useState(0);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [dismissedErrors, setDismissedErrors] = useState<Record<string, string>>(
    {},
  );
  const [dismissedFirmwareLock, setDismissedFirmwareLock] = useState(false);

  useEffect(() => {
    if (!rideFirmwareLocked) {
      setDismissedFirmwareLock(false);
    }
  }, [rideFirmwareLocked]);

  const pauseMenuItems = useMemo(() => {
    if (confirmDiscard) {
      return [
        {
          id: "cancel-discard",
          label: "Abbrechen",
          icon: Play,
          onSelect: () => {
            setConfirmDiscard(false);
            setPauseMenuIndex(0);
          },
          danger: false,
          disabled: false,
          primary: false,
        },
        {
          id: "confirm-discard",
          label: "Endgültig verwerfen",
          icon: Trash2,
          onSelect: () => {
            setConfirmDiscard(false);
            void workoutController.discard();
          },
          danger: true,
          disabled: false,
          primary: false,
        },
      ];
    }

    if (isWorkoutActive) {
      const items: Array<{
        id: string;
        label: string;
        icon: typeof Play;
        onSelect: () => void;
        danger: boolean;
        disabled: boolean;
        primary: boolean;
      }> = [];

      if (trainerNeedsReconnect) {
        items.push({
          id: "reconnect",
          label:
            trainer.status === "scanning" || trainer.status === "connecting"
              ? "Verbinde Trainer..."
              : "Trainer neu verbinden",
          icon: Bluetooth,
          onSelect: () => deviceManager.connectTrainer(),
          danger: false,
          disabled:
            trainer.status === "scanning" || trainer.status === "connecting",
          primary: true,
        });
      }

      items.push(
        {
          id: "resume",
          label: "Fortsetzen",
          icon: Play,
          onSelect: () => {
            if (trainerNeedsReconnect) return;
            workoutController.resume();
          },
          danger: false,
          disabled: trainerNeedsReconnect,
          primary: false,
        },
        {
          id: "finish",
          label: "Beenden & speichern",
          icon: Save,
          onSelect: () => workoutController.finishAndSave(),
          danger: false,
          disabled: false,
          primary: false,
        },
        {
          id: "discard",
          label: "Verwerfen",
          icon: Trash2,
          onSelect: () => {
            setConfirmDiscard(true);
            setPauseMenuIndex(0);
          },
          danger: true,
          disabled: false,
          primary: false,
        },
      );
      return items;
    }

    return [
      {
        id: "resume-idle",
        label: "Fortsetzen",
        icon: Play,
        onSelect: () => setPauseOverlayOpen(false),
        danger: false,
        disabled: false,
        primary: false,
      },
      {
        id: "settings",
        label: "Zu den Einstellungen",
        icon: Settings,
        onSelect: () => {
          setPauseOverlayOpen(false);
          setActiveView("settings");
          setNavZone("content");
        },
        danger: false,
        disabled: false,
        primary: false,
      },
      {
        id: "workouts",
        label: "Zu den Workouts",
        icon: Dumbbell,
        onSelect: () => {
          setPauseOverlayOpen(false);
          setActiveView("workouts");
          setNavZone("content");
        },
        danger: false,
        disabled: false,
        primary: false,
      },
    ];
  }, [
    confirmDiscard,
    isWorkoutActive,
    trainerNeedsReconnect,
    trainer.status,
    setPauseOverlayOpen,
    setActiveView,
    setNavZone,
  ]);

  const pauseMenuIndexRef = useRef(pauseMenuIndex);
  const confirmDiscardRef = useRef(confirmDiscard);
  const pauseMenuItemsRef = useRef(pauseMenuItems);
  const trainerNeedsReconnectRef = useRef(trainerNeedsReconnect);

  useEffect(() => {
    pauseMenuIndexRef.current = pauseMenuIndex;
  }, [pauseMenuIndex]);

  useEffect(() => {
    confirmDiscardRef.current = confirmDiscard;
  }, [confirmDiscard]);

  useEffect(() => {
    pauseMenuItemsRef.current = pauseMenuItems;
  }, [pauseMenuItems]);

  useEffect(() => {
    trainerNeedsReconnectRef.current = trainerNeedsReconnect;
  }, [trainerNeedsReconnect]);

  useEffect(() => {
    if (!pauseOverlayOpen) return;
    setConfirmDiscard(false);
    if (trainerNeedsReconnect) {
      setPauseMenuIndex(0);
    } else if (isWorkoutActive && pauseOverlayIntent === "finish") {
      setPauseMenuIndex(1);
    } else {
      setPauseMenuIndex(0);
    }
    // Reset focus when opening the pause modal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pauseOverlayOpen, pauseOverlayIntent]);

  const handleClosePauseModal = () => {
    if (confirmDiscard) {
      setConfirmDiscard(false);
      setPauseMenuIndex(0);
      return;
    }
    if (workoutController.isWorkoutActive()) {
      if (trainerNeedsReconnect) return;
      workoutController.resume();
    } else {
      setPauseOverlayOpen(false);
    }
  };

  useEffect(() => {
    void hydrate();
    deviceManager.init();
    workoutController.init();

    const api = window.windowApi;
    if (api) {
      void api
        .getState()
        .then((state) => useAppStore.getState().setWindowNativeState(state))
        .catch(() => {});
    }
    const unsubState = api?.onStateChange((state) => {
      useAppStore.getState().setWindowNativeState(state);
    });
    const unsubClose = api?.onCloseAction((action) => {
      void (async () => {
        try {
          if (action === "save") {
            await workoutController.finishAndSaveAsync();
          } else {
            await workoutController.discard();
          }
        } finally {
          api.confirmClose();
        }
      })();
    });

    return () => {
      unsubState?.();
      unsubClose?.();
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
        const items = pauseMenuItemsRef.current;
        const active = workoutController.isWorkoutActive();
        if (action === "MENU_BACK") {
          if (confirmDiscardRef.current) {
            setConfirmDiscard(false);
            setPauseMenuIndex(0);
          } else if (active) {
            if (!trainerNeedsReconnectRef.current) {
              workoutController.resume();
            }
          } else {
            ble.setPauseOverlayOpen(false);
          }
          return;
        }
        if (action === "PAUSE_RESUME") {
          if (confirmDiscardRef.current) {
            setConfirmDiscard(false);
            setPauseMenuIndex(0);
          } else if (active) {
            if (!trainerNeedsReconnectRef.current) {
              workoutController.resume();
            }
          } else {
            ble.setPauseOverlayOpen(false);
          }
          return;
        }
        if (action === "MENU_UP" || action === "MENU_SCROLL_UP") {
          if (items.length === 0) return;
          setPauseMenuIndex((prev) => findNextEnabledIndex(items, prev, -1));
          return;
        }
        if (action === "MENU_DOWN" || action === "MENU_SCROLL_DOWN") {
          if (items.length === 0) return;
          setPauseMenuIndex((prev) => findNextEnabledIndex(items, prev, 1));
          return;
        }
        if (action === "MENU_SELECT") {
          const current = items[pauseMenuIndexRef.current];
          if (current && !current.disabled) {
            current.onSelect();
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
          const primaryBtn = detailZone.querySelector<HTMLElement>(
            '[data-nav-primary="true"]:not(:disabled)',
          );
          if (primaryBtn) {
            focusEl(primaryBtn);
            return;
          }
          const connectBtn = document.querySelector<HTMLElement>(
            '[data-nav-connect="true"]:not(:disabled)',
          );
          if (connectBtn) {
            focusEl(connectBtn);
            return;
          }
          if (rows.length > 0) {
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
        const tagged = Array.from(
          mainEl.querySelectorAll<HTMLElement>(
            '[data-nav-item="true"]:not(:disabled)',
          ),
        );
        const items = tagged.length > 0 ? tagged : getFocusables(mainEl);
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
  }, [setActiveView, setNavZone]);

  const menuUpInput = getMappedInputId(mappings, "menu", "MENU_UP", "UP");
  const menuDownInput = getMappedInputId(mappings, "menu", "MENU_DOWN", "DOWN");
  const menuSelectInput = getMappedInputId(mappings, "menu", "MENU_SELECT", "A");
  const menuBackInput = getMappedInputId(mappings, "menu", "MENU_BACK", "B");

  const activeBleError = (
    [
      {
        key: "trainer",
        label: "Smart-Trainer (FTMS)",
        slot: trainer,
        retry: () => deviceManager.connectTrainer(),
        manual: () => deviceManager.connectTrainer({ manual: true }),
      },
      {
        key: "ride",
        label: "Zwift Ride",
        slot: ride,
        retry: () => deviceManager.connectRide(),
        manual: () => deviceManager.connectRide({ manual: true }),
      },
      {
        key: "hr",
        label: "Herzfrequenzsensor",
        slot: hr,
        retry: () => deviceManager.connectHr(),
        manual: () => deviceManager.connectHr({ manual: true }),
      },
    ] as const
  ).find(
    (entry) =>
      entry.slot.status === "error" &&
      Boolean(entry.slot.error) &&
      dismissedErrors[entry.key] !== entry.slot.error,
  );

  const platform =
    typeof window !== "undefined" ? (window.appInfo?.platform ?? "") : "";
  const isMac = platform === "darwin";
  const isWin = platform === "win32";
  const showMacTrafficLightSpacer = isMac && !isFullScreen;
  const showWinOverlayInset = isWin && !isFullScreen;
  const cockpitBannerInset = hideCockpitChrome
    ? showMacTrafficLightSpacer
      ? "pl-22"
      : showWinOverlayInset
        ? "pr-40"
        : ""
    : "";

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-surface-canvas text-ink-primary">
      {!hideCockpitChrome ? (
        <aside className="flex w-52 shrink-0 flex-col border-r border-ink-primary/8 bg-surface-sunken lg:w-60">
          {showMacTrafficLightSpacer ? (
            <div className="app-drag h-14 shrink-0" aria-hidden="true" />
          ) : (
            <div className="app-drag flex h-14 shrink-0 items-center gap-2.5 border-b border-ink-primary/8 px-4">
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
              <span className="truncate text-[16px] leading-none font-medium text-ink-primary">
                Indoor Trainer
              </span>
            </div>
          )}

          <nav
            className={`flex-1 px-3 pb-3 ${showMacTrafficLightSpacer ? "" : "pt-2"}`}
            aria-label="Hauptnavigation"
          >
            <div className="px-3 pt-1 pb-2 text-xs text-ink-muted">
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
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => {
                      setActiveView(id);
                      setNavZone("content");
                    }}
                    className={`relative flex h-9 w-full items-center gap-2.5 rounded-lg border px-3 text-sm font-medium transition-[background-color,border-color,color] duration-150 ease-ui ${
                      isSidebarFocused
                        ? "border-accent/60 bg-surface-elevated text-ink-primary"
                        : isActive
                          ? "border-ink-primary/8 bg-surface-elevated text-ink-primary"
                          : "border-transparent text-ink-secondary hover:bg-surface-card hover:text-ink-primary"
                    }`}
                  >
                    <Icon
                      strokeWidth={1.5}
                      className={`size-4 shrink-0 ${
                        isActive ? "text-accent" : "text-ink-muted"
                      }`}
                    />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </nav>

          <div className="space-y-2 border-t border-ink-primary/8 p-4 text-xs text-ink-muted">
            <div className="flex items-center justify-between">
              <span>Aktive FTP</span>
              <span className="font-mono font-medium tabular-nums text-ink-primary">
                {settings ? `${settings.ftpWatts} W` : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Pre-Switch</span>
              <span className="font-mono tabular-nums text-ink-secondary">
                {settings ? `${settings.preSwitchSec.toFixed(1)} s` : "—"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 border-t border-ink-primary/8 pt-3 text-[11px] font-medium tracking-wide text-ink-muted uppercase">
              {navZone === "sidebar" ? (
                <>
                  <Keycap inputId={menuUpInput} />
                  <Keycap inputId={menuDownInput} />
                  <span>Wählen</span>
                  <span className="text-ink-primary/20">·</span>
                  <Keycap inputId={menuSelectInput} />
                  <span>Öffnen</span>
                </>
              ) : (
                <>
                  <Keycap inputId={menuBackInput} />
                  <span>Menü</span>
                </>
              )}
            </div>
          </div>
        </aside>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        {!hideCockpitChrome ? (
          <header
            className={`app-drag flex h-14 shrink-0 items-center justify-between gap-4 border-b border-ink-primary/8 bg-surface-canvas px-6 ${
              showWinOverlayInset ? "pr-40" : ""
            }`}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="shrink-0 text-sm font-medium text-ink-secondary">
                {NAV_ITEMS.find((item) => item.id === activeView)?.label}
              </span>
              <ActionFeedbackPill />
            </div>

            <HeaderDeviceStatus />
          </header>
        ) : null}

        {activeBleError ? (
          <div
            role="alert"
            className={`flex flex-wrap items-center justify-between gap-3 border-b border-[#e5484d]/35 bg-[#e5484d]/10 px-6 py-2.5 text-xs text-[#f3a3a6] ${cockpitBannerInset}`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <AlertTriangle
                strokeWidth={1.5}
                className="size-4 shrink-0 text-danger-text"
              />
              <span className="min-w-0 truncate">
                <span className="font-medium text-ink-primary">
                  {activeBleError.label}:
                </span>{" "}
                {activeBleError.slot.error}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={activeBleError.retry}
                className="h-7 rounded-lg bg-ink-primary px-3 text-xs font-medium text-surface-sunken transition-[background-color] duration-150 hover:bg-white"
              >
                Erneut versuchen
              </button>
              <button
                type="button"
                onClick={activeBleError.manual}
                className="h-7 rounded-lg border border-ink-primary/[0.14] bg-surface-elevated px-3 text-xs font-medium text-ink-primary hover:border-ink-primary/24"
              >
                Manuell wählen
              </button>
              <button
                type="button"
                onClick={() =>
                  setDismissedErrors((prev) => ({
                    ...prev,
                    [activeBleError.key]: activeBleError.slot.error ?? "",
                  }))
                }
                aria-label="Fehlermeldung schliessen"
                className="flex size-7 items-center justify-center rounded-lg text-[#f3a3a6] hover:bg-[#e5484d]/20 hover:text-ink-primary"
              >
                <X strokeWidth={1.5} className="size-4" />
              </button>
            </div>
          </div>
        ) : null}

        {picker.active && picker.autoConnecting && !picker.visible ? (
          <div
            role="status"
            aria-live="polite"
            className={`flex flex-wrap items-center justify-between gap-3 border-b border-ink-primary/8 bg-surface-card px-6 py-3 text-xs text-ink-primary ${cockpitBannerInset}`}
          >
            <div className="flex items-center gap-2">
              <BluetoothSearching
                strokeWidth={1.5}
                className="size-4 shrink-0 text-ink-secondary"
              />
              <span>{picker.hint}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => deviceManager.revealPicker()}
                className="h-8 rounded-lg bg-ink-primary px-3 text-xs font-medium text-surface-sunken transition-[background-color,transform] duration-150 ease-ui hover:bg-white active:scale-[0.98]"
              >
                Manuell wählen
              </button>
              <button
                type="button"
                onClick={() => deviceManager.cancelPicker()}
                className="h-8 rounded-lg border border-ink-primary/10 bg-surface-elevated px-3 text-xs font-medium text-ink-primary transition-[background-color,border-color] duration-150 ease-ui hover:border-ink-primary/18"
              >
                Abbrechen
              </button>
            </div>
          </div>
        ) : null}

        {ride.status === "connected" &&
        rideFirmwareLocked &&
        !dismissedFirmwareLock ? (
          <div
            role="alert"
            className={`flex flex-wrap items-center justify-between gap-3 border-b border-[#e5484d]/35 bg-[#e5484d]/10 px-6 py-2.5 text-xs text-[#f3a3a6] ${cockpitBannerInset}`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <AlertTriangle
                strokeWidth={1.5}
                className="size-4 shrink-0 text-danger-text"
              />
              <span className="min-w-0">
                <span className="font-medium text-ink-primary">
                  Zwift Ride Firmware-Sperre aktiv:
                </span>{" "}
                Controller hat den Tasten-Stream beendet. Kurz in ROUVY oder
                der Zwift-App koppeln (vorher hier trennen).
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => deviceManager.disconnectRide()}
                className="h-7 rounded-lg bg-ink-primary px-3 text-xs font-medium text-surface-sunken transition-[background-color] duration-150 hover:bg-white"
              >
                Trennen
              </button>
              <button
                type="button"
                onClick={() => setDismissedFirmwareLock(true)}
                aria-label="Hinweis schliessen"
                className="flex size-7 items-center justify-center rounded-lg text-[#f3a3a6] hover:bg-[#e5484d]/20 hover:text-ink-primary"
              >
                <X strokeWidth={1.5} className="size-4" />
              </button>
            </div>
          </div>
        ) : null}

        {slaveBanner.visible ? (
          <div
            role="status"
            aria-live="polite"
            className={`flex flex-wrap items-center justify-between gap-3 border-b border-ink-primary/8 bg-surface-card px-6 py-3 text-xs text-ink-primary ${cockpitBannerInset}`}
          >
            <div className="flex items-center gap-2">
              <AlertTriangle
                strokeWidth={1.5}
                className="size-4 shrink-0 text-accent"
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
                className="h-8 rounded-lg bg-ink-primary px-3 text-xs font-medium text-surface-sunken transition-[background-color,transform] duration-150 ease-ui hover:bg-white active:scale-[0.98]"
              >
                Auf Links (Master) wechseln
              </button>
            ) : null}
          </div>
        ) : null}

        {trainerDisconnectedDuringWorkout && isWorkoutActive && !pauseOverlayOpen ? (
          <div
            role="alert"
            className={`flex flex-wrap items-center justify-between gap-3 border-b border-[#e5484d]/30 bg-[#e5484d]/10 px-6 py-3 text-xs text-[#f3a3a6] ${cockpitBannerInset}`}
          >
            <div className="flex items-center gap-2">
              <AlertTriangle
                strokeWidth={1.5}
                className="size-4 shrink-0 text-danger-text"
              />
              <span>
                Smart-Trainer getrennt — Workout wurde automatisch pausiert
              </span>
            </div>
            <button
              type="button"
              onClick={() => deviceManager.connectTrainer()}
              className="h-8 rounded-lg bg-ink-primary px-3 text-xs font-medium text-surface-sunken transition-[background-color,transform] duration-150 ease-ui hover:bg-white active:scale-[0.98]"
            >
              Neu verbinden
            </button>
          </div>
        ) : null}

        <main
          className={`flex-1 overflow-y-auto ${
            hideCockpitChrome ? "p-4 xl:p-6" : "p-6"
          }`}
        >
          {error ? (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-[#e5484d]/30 bg-[#e5484d]/10 px-4 py-3 text-sm text-[#f3a3a6]"
            >
              Fehler beim Laden oder Speichern: {error}
            </div>
          ) : null}

          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-ink-secondary">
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

      <Modal
        open={pauseOverlayOpen}
        onClose={handleClosePauseModal}
        labelledBy="pause-modal-title"
        maxWidthClass="max-w-sm"
        zIndexClass="z-40"
        closeOnEscape={!trainerNeedsReconnect || confirmDiscard}
      >
        <div
          className="rounded-2xl border border-ink-primary/12 bg-surface-card p-6"
          onKeyDown={(e) => {
            const items = pauseMenuItems;
            if (items.length === 0) return;
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setPauseMenuIndex((prev) => findNextEnabledIndex(items, prev, -1));
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              setPauseMenuIndex((prev) => findNextEnabledIndex(items, prev, 1));
            } else if (e.key === "Enter") {
              const target = e.target as HTMLElement;
              if (target.tagName === "BUTTON") return;
              const current = items[pauseMenuIndex];
              if (current && !current.disabled) {
                e.preventDefault();
                current.onSelect();
              }
            }
          }}
        >
          <h2
            id="pause-modal-title"
            className="text-lg font-medium text-ink-primary"
          >
            {confirmDiscard
              ? "Training wirklich verwerfen?"
              : trainerNeedsReconnect
                ? "Trainer getrennt"
                : isWorkoutActive && pauseOverlayIntent === "finish"
                  ? "Workout beenden?"
                  : "Pausiert"}
          </h2>

          {confirmDiscard ? (
            <p className="mt-2 text-xs/relaxed text-ink-secondary">
              Alle aufgezeichneten Daten dieser Einheit werden unwiderruflich
              gelöscht.
            </p>
          ) : trainerNeedsReconnect ? (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#e5484d]/35 bg-[#e5484d]/10 px-3.5 py-2.5 text-xs text-[#f3a3a6]"
            >
              <AlertTriangle
                strokeWidth={1.5}
                className="mt-0.5 size-4 shrink-0 text-danger-text"
              />
              <span>
                Die Bluetooth-Verbindung zum Smart-Trainer wurde unterbrochen.
                Verbinde ihn erneut, um fortzufahren, oder speichere den
                bisherigen Stand.
              </span>
            </div>
          ) : (
            <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-medium tracking-wide text-ink-muted uppercase">
              <Keycap inputId={menuUpInput} />
              <Keycap inputId={menuDownInput} />
              <span>Wählen</span>
              <span className="text-ink-primary/20">·</span>
              <Keycap inputId={menuSelectInput} />
              <span>OK</span>
              <span className="text-ink-primary/20">·</span>
              <Keycap inputId={menuBackInput} />
              <span>Zurück</span>
            </p>
          )}

          <div className="mt-5 space-y-2">
            {pauseMenuItems.map((item, idx) => {
              const Icon = item.icon;
              const focused = pauseMenuIndex === idx && !item.disabled;
              const isConfirmDanger = confirmDiscard && item.danger;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onClick={item.onSelect}
                  onMouseEnter={() => {
                    if (!item.disabled) setPauseMenuIndex(idx);
                  }}
                  className={`flex h-11 w-full items-center gap-3 rounded-lg border px-4 text-sm font-medium transition-[background-color,border-color,color] duration-150 ease-ui disabled:cursor-not-allowed disabled:opacity-45 ${
                    isConfirmDanger
                      ? focused
                        ? "border-danger bg-danger text-white"
                        : "border-danger/70 bg-danger/85 text-white hover:bg-danger"
                      : item.primary
                        ? "border-ink-primary bg-ink-primary text-surface-sunken hover:bg-white"
                        : focused
                          ? item.danger
                            ? "border-[#e5484d]/60 bg-[#e5484d]/[0.14] text-[#f3a3a6]"
                            : "border-accent/60 bg-surface-elevated text-ink-primary"
                          : item.danger
                            ? "border-ink-primary/10 bg-surface-canvas text-[#f3a3a6] hover:border-[#e5484d]/45"
                            : "border-ink-primary/10 bg-surface-canvas text-ink-secondary hover:border-ink-primary/18 hover:text-ink-primary"
                  }`}
                >
                  <Icon strokeWidth={1.5} className="size-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Modal>
    </div>
  );
}
