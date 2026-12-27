import { useEffect, useMemo } from "react";
import { BluetoothSearching, X } from "lucide-react";
import { TRAINER_PICKER_PRIORITY } from "@shared/protocol-constants";
import type { BleDeviceInfo } from "@shared/types";
import { deviceManager } from "../../ble/device-manager";
import { useAppStore } from "../../store/app-store";
import { useBleStore, type BlePickerTarget } from "../../store/ble-store";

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

  useEffect(() => {
    if (!picker.visible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        deviceManager.cancelPicker();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [picker.visible]);

  const sortedDevices = useMemo(() => {
    return [...picker.devices].sort((a, b) => {
      const diff = scoreDevice(a, picker.target) - scoreDevice(b, picker.target);
      if (diff !== 0) return diff;
      return (a.deviceName || "").localeCompare(b.deviceName || "");
    });
  }, [picker.devices, picker.target]);

  if (!picker.visible) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ble-picker-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <BluetoothSearching className="h-4 w-4 animate-pulse" />
            </div>
            <div>
              <h2
                id="ble-picker-title"
                className="text-base font-semibold text-white"
              >
                {picker.title}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">{picker.hint}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => deviceManager.cancelPicker()}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
            aria-label="Auswahl abbrechen"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-3">
          {sortedDevices.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 px-4 py-10 text-center text-sm text-zinc-400">
              Suche nach Bluetooth-LE-Geräten in der Nähe…
            </div>
          ) : (
            <ul className="space-y-1.5">
              {sortedDevices.map((dev) => {
                const isPriority = scoreDevice(dev, picker.target) === 0;
                const badge = getSavedBadge(dev.deviceId, picker.target, savedBle);
                return (
                  <li key={dev.deviceId}>
                    <button
                      type="button"
                      onClick={() => deviceManager.selectPickerDevice(dev.deviceId)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                        isPriority
                          ? "border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20"
                          : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-600 hover:bg-zinc-800/80"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-zinc-100">
                          {dev.deviceName?.trim() || "Unbekanntes Gerät"}
                        </div>
                        <div className="truncate font-mono text-[11px] text-zinc-500">
                          {dev.deviceId}
                        </div>
                      </div>
                      {badge ? (
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800 px-5 py-3">
          <span className="text-[11px] text-zinc-500">
            Nicht in den macOS-Systemeinstellungen koppeln.
          </span>
          <button
            type="button"
            onClick={() => deviceManager.cancelPicker()}
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
          >
            Abbrechen
          </button>
        </div>
      </div>
    </div>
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
): { label: string; className: string } | null {
  if (!savedBle) return null;
  if (target === "ride") {
    if (deviceId === savedBle.zwiftRide.masterId) {
      return {
        label: "Links (Master)",
        className: "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40",
      };
    }
    if (deviceId === savedBle.zwiftRide.slaveId) {
      return {
        label: "Rechts (Slave)",
        className: "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40",
      };
    }
  }
  if (target === "trainer" && deviceId === savedBle.trainer.deviceId) {
    return {
      label: "Gespeichert",
      className: "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40",
    };
  }
  if (target === "hr" && deviceId === savedBle.hr.deviceId) {
    return {
      label: "Gespeichert",
      className: "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40",
    };
  }
  return null;
}
