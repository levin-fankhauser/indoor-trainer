import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Database, RotateCcw, Save } from "lucide-react";
import { ACTION_LABELS, INPUT_LABELS } from "@shared/default-mappings";
import type { AppAction, MappingContext, RideInputId } from "@shared/types";
import { useAppStore } from "../../store/app-store";

export function SettingsView() {
  const settings = useAppStore((s) => s.settings);
  const gearProfiles = useAppStore((s) => s.gearProfiles);
  const mappings = useAppStore((s) => s.mappings);
  const dbInfo = useAppStore((s) => s.dbInfo);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const resetMappings = useAppStore((s) => s.resetMappings);

  const [ftpWatts, setFtpWatts] = useState(String(settings?.ftpWatts ?? 250));
  const [weightKg, setWeightKg] = useState(String(settings?.weightKg ?? 78));
  const [preSwitchSec, setPreSwitchSec] = useState(
    String(settings?.preSwitchSec ?? 2.5),
  );
  const [audioEnabled, setAudioEnabled] = useState(settings?.audioEnabled ?? true);
  const [speechEnabled, setSpeechEnabled] = useState(settings?.speechEnabled ?? true);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [mappingTab, setMappingTab] = useState<MappingContext>("ride");

  useEffect(() => {
    if (!settings) return;
    setFtpWatts(String(settings.ftpWatts));
    setWeightKg(String(settings.weightKg));
    setPreSwitchSec(String(settings.preSwitchSec));
    setAudioEnabled(settings.audioEnabled);
    setSpeechEnabled(settings.speechEnabled);
  }, [settings]);

  const activeGearProfile =
    gearProfiles.find((p) => p.id === settings?.activeGearProfileId) ??
    gearProfiles[0];

  const groupedMappings = useMemo(() => {
    const filtered = mappings.filter((m) => m.context === mappingTab);
    const byAction = new Map<AppAction, RideInputId[]>();
    for (const item of filtered) {
      const list = byAction.get(item.action) ?? [];
      list.push(item.inputId);
      byAction.set(item.action, list);
    }
    return Array.from(byAction.entries());
  }, [mappings, mappingTab]);

  const handleSaveSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaveMessage(null);
    await updateSettings({
      ftpWatts: Number(ftpWatts),
      weightKg: Number(weightKg),
      preSwitchSec: Number(preSwitchSec),
      audioEnabled,
      speechEnabled,
    });
    setSaveMessage("Einstellungen in SQLite gespeichert.");
    window.setTimeout(() => setSaveMessage(null), 3000);
  };

  const handleResetMappings = async () => {
    await resetMappings(mappingTab);
    setSaveMessage(
      `Belegung (${mappingTab === "ride" ? "Während der Fahrt" : "Im Menü"}) auf Standard zurückgesetzt.`,
    );
    window.setTimeout(() => setSaveMessage(null), 3000);
  };

  const bleBridgeReady = typeof window !== "undefined" && Boolean(window.bleBridge);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">Einstellungen</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Athletenwerte, virtuelles Gangprofil, Controller-Belegung und SQLite-Status.
          </p>
        </div>

        {saveMessage ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            <span>{saveMessage}</span>
          </div>
        ) : null}
      </div>

      <form
        onSubmit={(e) => void handleSaveSettings(e)}
        className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5"
      >
        <h2 className="text-sm font-semibold text-zinc-100">Athlet &amp; Training</h2>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="block">
            <span className="text-xs font-medium text-zinc-400">FTP (Watt)</span>
            <input
              type="number"
              min={50}
              max={1000}
              value={ftpWatts}
              onChange={(e) => setFtpWatts(e.target.value)}
              className="tabular-nums mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-zinc-400">Gewicht (kg)</span>
            <input
              type="number"
              min={30}
              max={250}
              step="0.5"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              className="tabular-nums mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-zinc-400">
              Pre-Switch ERG → Slope (Sek.)
            </span>
            <input
              type="number"
              min={0}
              max={10}
              step="0.5"
              value={preSwitchSec}
              onChange={(e) => setPreSwitchSec(e.target.value)}
              className="tabular-nums mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-6">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={audioEnabled}
              onChange={(e) => setAudioEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-700 bg-zinc-950 accent-amber-500"
            />
            <span>Audio-Cues aktiv (3-2-1-Go, Moduswechsel)</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={speechEnabled}
              onChange={(e) => setSpeechEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-700 bg-zinc-950 accent-amber-500"
            />
            <span>Sprachausgabe für reaktive Kommandos</span>
          </label>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            className="flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            <Save className="h-4 w-4" />
            <span>Speichern</span>
          </button>
        </div>
      </form>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-100">
            Virtuelles Gangprofil
          </h2>
          <span className="text-xs text-zinc-400">
            {activeGearProfile?.name ?? "Kein Profil"}
          </span>
        </div>

        {activeGearProfile ? (
          <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-7">
            {activeGearProfile.grades.map((grade, index) => {
              const isRecovery = index === activeGearProfile.recoveryGearIndex;
              const isSprint = index === activeGearProfile.sprintGearIndex;
              return (
                <div
                  key={`${activeGearProfile.id}-${index}`}
                  className={`rounded-lg border px-2.5 py-2 text-center ${
                    isSprint
                      ? "border-amber-500/60 bg-amber-500/15"
                      : isRecovery
                        ? "border-emerald-500/50 bg-emerald-500/10"
                        : "border-zinc-800 bg-zinc-950/60"
                  }`}
                >
                  <div className="text-[10px] font-medium uppercase text-zinc-500">
                    G{index + 1}
                    {isSprint ? " · Sprint" : isRecovery ? " · Roll" : ""}
                  </div>
                  <div className="tabular-nums mt-0.5 text-sm font-semibold text-zinc-100">
                    {grade > 0 ? `+${grade.toFixed(1)}` : grade.toFixed(1)} %
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Zwift-Ride Controller-Belegung
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Der interaktive „Learn“-Modus wird in Phase 2 aktiviert. PowerUp (L/R) ist
              standardmässig frei.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleResetMappings()}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-900"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Auf Standard zurücksetzen</span>
          </button>
        </div>

        <div className="mt-4 flex gap-2 border-b border-zinc-800 pb-3">
          <button
            type="button"
            onClick={() => setMappingTab("ride")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mappingTab === "ride"
                ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            }`}
          >
            Während der Fahrt (ride)
          </button>
          <button
            type="button"
            onClick={() => setMappingTab("menu")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mappingTab === "menu"
                ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            }`}
          >
            Im Menü (menu)
          </button>
        </div>

        <div className="mt-3 divide-y divide-zinc-800/70">
          {groupedMappings.map(([action, inputIds]) => (
            <div
              key={action}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5"
            >
              <div>
                <div className="text-sm font-medium text-zinc-200">
                  {ACTION_LABELS[action]}
                </div>
                <div className="font-mono text-[11px] text-zinc-500">{action}</div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {inputIds.map((inputId) => (
                  <span
                    key={`${action}-${inputId}`}
                    className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs font-medium text-zinc-200"
                  >
                    {INPUT_LABELS[inputId]}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <Database className="h-4 w-4 text-emerald-400" />
          <span>System &amp; Persistenz</span>
        </div>

        <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <StatusItem label="SQLite-Datei" value={dbInfo?.path ?? "—"} mono />
          <StatusItem
            label="Journal Mode"
            value={dbInfo ? dbInfo.journalMode.toUpperCase() : "—"}
            highlight={dbInfo?.journalMode.toLowerCase() === "wal"}
          />
          <StatusItem
            label="Foreign Keys"
            value={dbInfo ? (dbInfo.foreignKeys ? "ON" : "OFF") : "—"}
            highlight={dbInfo?.foreignKeys === true}
          />
          <StatusItem
            label="BLE-Bridge (select-bluetooth-device)"
            value={bleBridgeReady ? "Bereit" : "Fehlt"}
            highlight={bleBridgeReady}
          />
          <StatusItem
            label="Trainer-ID (gespeichert)"
            value={settings?.ble.trainer.deviceId ?? "Noch nicht gekoppelt"}
            mono
          />
          <StatusItem
            label="Zwift Ride Master / Slave"
            value={
              settings?.ble.zwiftRide.masterId || settings?.ble.zwiftRide.slaveId
                ? `${settings.ble.zwiftRide.masterId ?? "—"} / ${settings.ble.zwiftRide.slaveId ?? "—"}`
                : "Noch nicht gekoppelt"
            }
            mono
          />
        </dl>
      </section>
    </div>
  );
}

function StatusItem({
  label,
  value,
  mono = false,
  highlight = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-lg border border-zinc-800/90 bg-zinc-950/60 px-3 py-2.5">
      <dt className="text-[11px] font-medium text-zinc-500">{label}</dt>
      <dd
        className={`mt-1 break-all text-xs font-medium ${
          highlight ? "text-emerald-400" : "text-zinc-200"
        } ${mono ? "font-mono" : ""}`}
      >
        {value}
      </dd>
    </div>
  );
}
