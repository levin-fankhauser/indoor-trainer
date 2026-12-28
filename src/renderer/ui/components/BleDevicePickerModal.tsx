import { useMemo } from "react";
import { BluetoothSearching, X } from "lucide-react";
import { TRAINER_PICKER_PRIORITY } from "@shared/protocol-constants";
import type { BleDeviceInfo } from "@shared/types";
import { deviceManager } from "../../ble/device-manager";
import { useAppStore } from "../../store/app-store";
import { useBleStore, type BlePickerTarget } from "../../store/ble-store";
import { StatusDot, type StatusTone } from "./Keycap";
import { Modal } from "./Modal";

const RIDE_PRIORITY = ["zwift", "sf2", "click", "play"];
const HR_PRIORITY = [
  "polar",
  "garmin",
  "hrm",
  "tickr",
  "wahoo",
  "coospo",
  "magene",
  "suunto",
  "coros",
  "whoop",
  "heart",
  "hr",
];

function scoreDevice(device: BleDeviceInfo, target: BlePickerTarget | null): number {
  const rawName = (device.deviceName || "").trim();
  const lower = rawName.toLowerCase();
  if (!rawName) return 2;

  const keywords =
    target === "trainer"
      ? TRAINER_PICKER_PRIORITY
      : target === "ride"
        ? RIDE_PRIORITY
        : HR_PRIORITY;

  if (keywords.some((kw) => lower.includes(kw))) return 0;
  return 1;
}

export function BleDevicePickerModal() {
  const picker = useBleStore((s) => s.picker);
  const savedBle = useAppStore((s) => s.settings?.ble);

  const sortedDevices = useMemo(() => {
    return [...picker.devices].sort((a, b) => {
      const diff = scoreDevice(a, picker.target) - scoreDevice(b, picker.target);
      if (diff !== 0) return diff;
      return (a.deviceName || "").localeCompare(b.deviceName || "");
    });
  }, [picker.devices, picker.target]);

  if (!picker.visible) return null;

  return (
    <Modal
      open={picker.visible}
      onClose={() => deviceManager.cancelPicker()}
      labelledBy="ble-picker-title"
      maxWidthClass="max-w-lg"
      zIndexClass="z-50"
    >
      <div className="w-full rounded-2xl border border-ink-primary/12 bg-surface-card">
        <div className="flex items-start justify-between gap-4 border-b border-ink-primary/8 px-6 py-4">
          <div className="flex items-start gap-3">
            <BluetoothSearching
              strokeWidth={1.5}
              className="mt-1 size-4 shrink-0 text-ink-secondary"
            />
            <div>
              <h2
                id="ble-picker-title"
                className="text-base font-medium text-ink-primary"
              >
                {picker.title}
              </h2>
              <p className="mt-0.5 text-xs text-ink-secondary">{picker.hint}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => deviceManager.cancelPicker()}
            className="rounded-lg p-1.5 text-ink-secondary transition-colors duration-150 ease-ui hover:bg-surface-elevated hover:text-ink-primary"
            aria-label="Auswahl abbrechen"
          >
            <X strokeWidth={1.5} className="size-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-3">
          {sortedDevices.length === 0 ? (
            <div className="space-y-2 rounded-xl border border-dashed border-ink-primary/[0.14] px-4 py-10 text-center">
              <div className="text-sm font-medium text-ink-primary">
                Suche nach Bluetooth-LE-Geräten in der Nähe
              </div>
              <div className="text-xs text-ink-secondary">
                Trainer kurz antreten oder Z-Taste am Zwift Ride drücken, damit
                das Gerät sichtbar wird.
              </div>
            </div>
          ) : (
            <ul className="space-y-2">
              {sortedDevices.map((dev) => {
                const isPriority = scoreDevice(dev, picker.target) === 0;
                const badge = getSavedBadge(dev.deviceId, picker.target, savedBle);
                return (
                  <li key={dev.deviceId}>
                    <button
                      type="button"
                      onClick={() => deviceManager.selectPickerDevice(dev.deviceId)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-[background-color,border-color] duration-150 ease-ui ${
                        isPriority
                          ? "border-accent/35 bg-surface-elevated hover:border-accent/60"
                          : "border-ink-primary/8 bg-surface-canvas hover:border-ink-primary/16 hover:bg-surface-elevated"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-ink-primary">
                          {dev.deviceName?.trim() || "Unbekanntes Gerät"}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-xs text-ink-muted">
                          {dev.deviceId}
                        </div>
                      </div>
                      {badge ? (
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-ink-secondary">
                          <StatusDot tone={badge.tone} />
                          <span>{badge.label}</span>
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-ink-primary/8 px-6 py-3">
          <span className="text-xs text-ink-muted">
            Nicht in den macOS-Systemeinstellungen koppeln
          </span>
          <button
            type="button"
            onClick={() => deviceManager.cancelPicker()}
            className="h-8 rounded-lg border border-ink-primary/10 bg-surface-canvas px-3 text-xs font-medium text-ink-primary transition-[border-color,background-color] duration-150 ease-ui hover:border-ink-primary/20 hover:bg-surface-elevated"
          >
            Abbrechen
          </button>
        </div>
      </div>
    </Modal>
  );
}

function getSavedBadge(
  deviceId: string,
  target: BlePickerTarget | null,
  savedBle:
    | {
        trainer: { deviceId: string | null };
        zwiftRide: { masterId: string | null; slaveId: string | null };
        hr: { deviceId: string | null };
      }
    | undefined,
): { label: string; tone: StatusTone } | null {
  if (!savedBle) return null;
  if (target === "ride") {
    if (deviceId === savedBle.zwiftRide.masterId) {
      return { label: "Links (Master)", tone: "positive" };
    }
    if (deviceId === savedBle.zwiftRide.slaveId) {
      return { label: "Rechts (Slave)", tone: "accent" };
    }
  }
  if (target === "trainer" && deviceId === savedBle.trainer.deviceId) {
    return { label: "Gespeichert", tone: "positive" };
  }
  if (target === "hr" && deviceId === savedBle.hr.deviceId) {
    return { label: "Gespeichert", tone: "positive" };
  }
  return null;
}
