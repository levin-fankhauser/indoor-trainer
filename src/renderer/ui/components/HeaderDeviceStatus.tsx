import { useEffect, useRef, useState } from "react";
import { Bluetooth, Gamepad2, HeartPulse, Power, RefreshCw } from "lucide-react";
import { deviceManager } from "../../ble/device-manager";
import type { BleConnectionState } from "../../ble/ftms-client";
import { useBleStore } from "../../store/ble-store";
import { useWorkoutStore } from "../../store/workout-store";
import { StatusDot, type StatusTone } from "./Keycap";

type DeviceTarget = "trainer" | "ride" | "hr";

export function ActionFeedbackPill() {
  const lastActionFeedback = useBleStore((s) => s.lastActionFeedback);
  const setLastActionFeedback = useBleStore((s) => s.setLastActionFeedback);

  useEffect(() => {
    if (!lastActionFeedback) return;
    const elapsed = Date.now() - lastActionFeedback.timestamp;
    const remaining = Math.max(0, 2500 - elapsed);
    const timer = window.setTimeout(() => {
      const current = useBleStore.getState().lastActionFeedback;
      if (current && current.timestamp === lastActionFeedback.timestamp) {
        setLastActionFeedback(null);
      }
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [lastActionFeedback, setLastActionFeedback]);

  if (!lastActionFeedback) return null;

  return (
    <span
      role="status"
      aria-live="polite"
      className="inline-flex min-w-0 items-center gap-1.5 truncate rounded-md border border-ink-primary/10 bg-surface-card px-2 py-1 text-xs text-ink-primary"
    >
      <span className="font-mono text-ink-secondary">
        {lastActionFeedback.inputLabel}
      </span>
      <span className="text-ink-muted" aria-hidden="true">
        →
      </span>
      <span className="truncate">{lastActionFeedback.label}</span>
    </span>
  );
}

export function HeaderDeviceStatus() {
  const trainer = useBleStore((s) => s.trainer);
  const ride = useBleStore((s) => s.ride);
  const hr = useBleStore((s) => s.hr);
  const hrBpm = useBleStore((s) => s.hrBpm);
  const rideRole = useBleStore((s) => s.rideRole);
  const rideBatteryPct = useBleStore((s) => s.rideBatteryPct);
  const rideFirmwareLocked = useBleStore((s) => s.rideFirmwareLocked);
  const workoutStatus = useWorkoutStore((s) => s.status);

  const isWorkoutActive =
    workoutStatus === "running" || workoutStatus === "paused";

  const [openMenu, setOpenMenu] = useState<DeviceTarget | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    "disconnect" | "switch" | null
  >(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;

    const onPointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpenMenu(null);
        setConfirmAction(null);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenMenu(null);
        setConfirmAction(null);
      }
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [openMenu]);

  const handleChipClick = (
    target: DeviceTarget,
    status: BleConnectionState,
    connectFn: () => void,
  ) => {
    if (status !== "connected") {
      setOpenMenu(null);
      setConfirmAction(null);
      connectFn();
      return;
    }
    setConfirmAction(null);
    setOpenMenu((prev) => (prev === target ? null : target));
  };

  const handleDisconnect = (target: DeviceTarget) => {
    if (target === "trainer" && isWorkoutActive && confirmAction !== "disconnect") {
      setConfirmAction("disconnect");
      return;
    }
    setOpenMenu(null);
    setConfirmAction(null);
    if (target === "trainer") deviceManager.disconnectTrainer();
    else if (target === "ride") deviceManager.disconnectRide();
    else deviceManager.disconnectHr();
  };

  const handleSwitchDevice = (target: DeviceTarget) => {
    if (target === "trainer" && isWorkoutActive && confirmAction !== "switch") {
      setConfirmAction("switch");
      return;
    }
    setOpenMenu(null);
    setConfirmAction(null);
    if (target === "trainer") {
      deviceManager.disconnectTrainer();
      deviceManager.connectTrainer({ manual: true });
    } else if (target === "ride") {
      deviceManager.disconnectRide();
      deviceManager.connectRide({ manual: true });
    } else {
      deviceManager.disconnectHr();
      deviceManager.connectHr({ manual: true });
    }
  };

  const closeMenu = () => {
    setOpenMenu(null);
    setConfirmAction(null);
  };

  return (
    <div
      ref={containerRef}
      className="app-no-drag relative flex shrink-0 items-center gap-2"
    >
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
        expanded={openMenu === "trainer"}
        onClick={() =>
          handleChipClick("trainer", trainer.status, () =>
            deviceManager.connectTrainer(),
          )
        }
      />

      <DeviceChip
        icon={Gamepad2}
        label="Zwift Ride"
        status={ride.status}
        toneOverride={
          ride.status === "connected" && rideFirmwareLocked
            ? "negative"
            : undefined
        }
        detail={
          ride.status === "connected"
            ? rideFirmwareLocked
              ? "Gesperrt"
              : [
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
        expanded={openMenu === "ride"}
        onClick={() =>
          handleChipClick("ride", ride.status, () => deviceManager.connectRide())
        }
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
        expanded={openMenu === "hr"}
        onClick={() =>
          handleChipClick("hr", hr.status, () => deviceManager.connectHr())
        }
      />

      {openMenu ? (
        <div
          role="region"
          aria-label="Gerätestatus"
          className="absolute top-10 right-0 z-30 w-64 rounded-xl border border-ink-primary/[0.14] bg-surface-card p-3 shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
        >
          <div className="border-b border-ink-primary/8 pb-2.5">
            <div className="text-xs text-ink-secondary">
              {openMenu === "trainer"
                ? "Smart-Trainer (FTMS)"
                : openMenu === "ride"
                  ? "Zwift Ride Controller"
                  : "Herzfrequenzsensor"}
            </div>
            <div className="mt-1 truncate text-sm font-medium text-ink-primary">
              {openMenu === "trainer"
                ? trainer.deviceName || "FTMS Trainer"
                : openMenu === "ride"
                  ? ride.deviceName || "Zwift Ride"
                  : hr.deviceName || "HR-Sensor"}
            </div>
            {openMenu === "ride" ? (
              rideFirmwareLocked ? (
                <div className="mt-1 text-xs text-danger-text">
                  Firmware-Sperre aktiv (0xFF 05 00)
                </div>
              ) : (
                <div className="mt-1 font-mono text-xs tabular-nums text-ink-secondary">
                  {rideRole === "master"
                    ? "Links (Master)"
                    : rideRole === "slave"
                      ? "Rechts (Slave)"
                      : "Taste drücken für Rolle"}
                  {rideBatteryPct !== null ? ` · Akku ${rideBatteryPct} %` : ""}
                </div>
              )
            ) : openMenu === "hr" && hrBpm !== null ? (
              <div className="mt-1 font-mono text-xs tabular-nums text-ink-secondary">
                Aktuell {hrBpm} BPM
              </div>
            ) : null}
          </div>

          {confirmAction && openMenu === "trainer" ? (
            <div className="mt-3 space-y-2.5">
              <p className="text-xs text-[#f3a3a6]">
                {confirmAction === "switch"
                  ? "Während aktivem Training Trainer wechseln? Das Workout wird pausiert."
                  : "Während aktivem Training trennen? Das Workout wird pausiert."}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    confirmAction === "switch"
                      ? handleSwitchDevice("trainer")
                      : handleDisconnect("trainer")
                  }
                  className="h-8 flex-1 rounded-lg bg-danger px-3 text-xs font-medium text-white transition-opacity duration-150 hover:opacity-90"
                >
                  {confirmAction === "switch" ? "Ja, wechseln" : "Ja, trennen"}
                </button>
                <button
                  type="button"
                  onClick={closeMenu}
                  className="h-8 flex-1 rounded-lg border border-ink-primary/[0.14] bg-surface-elevated px-3 text-xs font-medium text-ink-primary hover:bg-[#2c2c2f]"
                >
                  Abbrechen
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3 space-y-1.5">
              <button
                type="button"
                onClick={() => handleSwitchDevice(openMenu)}
                className="flex h-8 w-full items-center gap-2 rounded-lg border border-ink-primary/10 bg-surface-elevated px-3 text-xs font-medium text-ink-primary transition-[border-color] duration-150 hover:border-ink-primary/20"
              >
                <RefreshCw strokeWidth={1.5} className="size-3.5 text-ink-secondary" />
                <span>Anderes Gerät wählen</span>
              </button>
              <button
                type="button"
                onClick={() => handleDisconnect(openMenu)}
                className="flex h-8 w-full items-center gap-2 rounded-lg border border-[#e5484d]/35 bg-[#e5484d]/10 px-3 text-xs font-medium text-[#f3a3a6] transition-[background-color] duration-150 hover:bg-[#e5484d]/20"
              >
                <Power strokeWidth={1.5} className="size-3.5" />
                <span>Trennen</span>
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function DeviceChip({
  icon: Icon,
  label,
  status,
  toneOverride,
  detail,
  expanded,
  onClick,
}: {
  icon: typeof Bluetooth;
  label: string;
  status: BleConnectionState;
  toneOverride?: StatusTone;
  detail: string;
  expanded: boolean;
  onClick: () => void;
}) {
  const tone: StatusTone =
    toneOverride ??
    (status === "connected"
      ? "positive"
      : status === "scanning" || status === "connecting"
        ? "accent"
        : status === "error"
          ? "negative"
          : "neutral");

  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={status === "connected" ? expanded : undefined}
      className="flex h-8 items-center gap-2 rounded-lg border border-ink-primary/10 bg-surface-card px-3 text-xs transition-[background-color,border-color] duration-150 ease-ui hover:border-ink-primary/20 hover:bg-surface-elevated"
      title={
        status === "connected"
          ? `${label} verwalten`
          : `${label} per BLE verbinden`
      }
    >
      <StatusDot tone={tone} />
      <Icon strokeWidth={1.5} className="size-4 shrink-0 text-ink-secondary" />
      <span className="font-medium text-ink-primary">{label}</span>
      <span className="hidden max-w-28 truncate font-mono text-xs text-ink-secondary xl:inline">
        {detail}
      </span>
    </button>
  );
}
