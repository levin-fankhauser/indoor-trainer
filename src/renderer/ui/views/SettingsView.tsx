import { useEffect, useMemo, useState } from "react";
import {
  Bluetooth,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Gamepad2,
  HeartPulse,
  Plus,
  Radio,
  RotateCcw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import {
  ACTION_LABELS,
  DEFAULT_GEAR_PROFILE,
  INPUT_LABELS,
} from "@shared/default-mappings";
import {
  ANALOG_LEVER_HYSTERESIS,
  ZWIFT_RIDE_BUTTONS,
} from "@shared/protocol-constants";
import type {
  AppAction,
  MappingContext,
  MenuAction,
  RideAction,
  RideInputId,
} from "@shared/types";
import { deviceManager } from "../../ble/device-manager";
import { useAppStore } from "../../store/app-store";
import { useBleStore } from "../../store/ble-store";

const RIDE_ACTIONS: RideAction[] = [
  "GEAR_UP",
  "GEAR_DOWN",
  "SPRINT_MACRO_TOGGLE",
  "ERG_OFFSET_UP",
  "ERG_OFFSET_DOWN",
  "SKIP_INTERVAL",
  "PREV_INTERVAL",
  "PAUSE_RESUME",
  "TOGGLE_HUD_MODE",
  "TOGGLE_ERG_SLOPE",
  "TOGGLE_MUTE",
  "MARK_LAP",
];

const MENU_ACTIONS: MenuAction[] = [
  "MENU_UP",
  "MENU_DOWN",
  "MENU_LEFT",
  "MENU_RIGHT",
  "MENU_SELECT",
  "MENU_BACK",
  "PAUSE_RESUME",
  "MENU_SCROLL_UP",
  "MENU_SCROLL_DOWN",
];

const ALL_INPUT_IDS: RideInputId[] = [
  ...ZWIFT_RIDE_BUTTONS.map((b) => b.id),
  "LEVER_L_NEG",
  "LEVER_L_POS",
  "LEVER_R_NEG",
  "LEVER_R_POS",
];

export function SettingsView() {
  const settings = useAppStore((s) => s.settings);
  const gearProfiles = useAppStore((s) => s.gearProfiles);
  const mappings = useAppStore((s) => s.mappings);
  const dbInfo = useAppStore((s) => s.dbInfo);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const replaceActionMappings = useAppStore((s) => s.replaceActionMappings);
  const resetMappings = useAppStore((s) => s.resetMappings);
  const upsertGearProfile = useAppStore((s) => s.upsertGearProfile);

  const trainer = useBleStore((s) => s.trainer);
  const ride = useBleStore((s) => s.ride);
  const hr = useBleStore((s) => s.hr);
  const capabilities = useBleStore((s) => s.capabilities);
  const rideRole = useBleStore((s) => s.rideRole);
  const rideHandshake = useBleStore((s) => s.rideHandshake);
  const rideBatteryPct = useBleStore((s) => s.rideBatteryPct);
  const rideIdleCount = useBleStore((s) => s.rideIdleCount);
  const ridePressedIds = useBleStore((s) => s.ridePressedIds);
  const rideAnalogLeft = useBleStore((s) => s.rideAnalogLeft);
  const rideAnalogRight = useBleStore((s) => s.rideAnalogRight);
  const hrBpm = useBleStore((s) => s.hrBpm);
  const hrBatteryPct = useBleStore((s) => s.hrBatteryPct);
  const picker = useBleStore((s) => s.picker);
  const learnTarget = useBleStore((s) => s.learnTarget);
  const learnMessage = useBleStore((s) => s.learnMessage);
  const logs = useBleStore((s) => s.logs);
  const clearLogs = useBleStore((s) => s.clearLogs);

  const [ftpWatts, setFtpWatts] = useState(String(settings?.ftpWatts ?? 250));
  const [weightKg, setWeightKg] = useState(String(settings?.weightKg ?? 78));
  const [preSwitchSec, setPreSwitchSec] = useState(
    String(settings?.preSwitchSec ?? 2.5),
  );
  const [audioEnabled, setAudioEnabled] = useState(settings?.audioEnabled ?? true);
  const [speechEnabled, setSpeechEnabled] = useState(
    settings?.speechEnabled ?? true,
  );
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [mappingTab, setMappingTab] = useState<MappingContext>("ride");
  const [logOpen, setLogOpen] = useState(false);

  const activeGearProfile =
    gearProfiles.find((p) => p.id === settings?.activeGearProfileId) ??
    gearProfiles[0];

  const [draftGrades, setDraftGrades] = useState<string[]>(
    activeGearProfile?.grades.map((g) => g.toFixed(1)) ?? [],
  );
  const [draftRecoveryIdx, setDraftRecoveryIdx] = useState(
    activeGearProfile?.recoveryGearIndex ?? 0,
  );
  const [draftSprintIdx, setDraftSprintIdx] = useState(
    activeGearProfile?.sprintGearIndex ?? 0,
  );

  useEffect(() => {
    if (!settings) return;
    setFtpWatts(String(settings.ftpWatts));
    setWeightKg(String(settings.weightKg));
    setPreSwitchSec(String(settings.preSwitchSec));
    setAudioEnabled(settings.audioEnabled);
    setSpeechEnabled(settings.speechEnabled);
  }, [settings]);

  useEffect(() => {
    if (!activeGearProfile) return;
    setDraftGrades(activeGearProfile.grades.map((g) => g.toFixed(1)));
    setDraftRecoveryIdx(activeGearProfile.recoveryGearIndex);
    setDraftSprintIdx(activeGearProfile.sprintGearIndex);
  }, [activeGearProfile]);

  useEffect(() => {
    if (!learnTarget) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        deviceManager.cancelLearn();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [learnTarget]);

  const showToast = (msg: string) => {
    setSaveMessage(msg);
    window.setTimeout(() => setSaveMessage(null), 3500);
  };

  const mappingsByAction = useMemo(() => {
    const map = new Map<AppAction, RideInputId[]>();
    for (const m of mappings) {
      if (m.context !== mappingTab) continue;
      const list = map.get(m.action) ?? [];
      list.push(m.inputId);
      map.set(m.action, list);
    }
    return map;
  }, [mappings, mappingTab]);

  const actionsForTab: AppAction[] =
    mappingTab === "ride" ? RIDE_ACTIONS : MENU_ACTIONS;

  const pressedSet = useMemo(() => new Set(ridePressedIds), [ridePressedIds]);

  const handleSaveSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    await updateSettings({
      ftpWatts: Number(ftpWatts),
      weightKg: Number(weightKg),
      preSwitchSec: Number(preSwitchSec),
      audioEnabled,
      speechEnabled,
    });
    showToast("Einstellungen in SQLite gespeichert.");
  };

  const handleSaveGearProfile = async () => {
    if (!activeGearProfile) return;
    const parsed = draftGrades.map((v) => Number(v.replace(",", ".")));
    if (parsed.some((n) => !Number.isFinite(n) || n < -20 || n > 25)) {
      showToast("Ungültige Steigungswerte (−20 % bis +25 % erlaubt).");
      return;
    }
    const maxIdx = parsed.length - 1;
    await upsertGearProfile({
      ...activeGearProfile,
      grades: parsed,
      recoveryGearIndex: Math.max(0, Math.min(maxIdx, draftRecoveryIdx)),
      sprintGearIndex: Math.max(0, Math.min(maxIdx, draftSprintIdx)),
    });
    showToast("Gangprofil in SQLite gespeichert.");
  };

  const handleResetGearProfile = async () => {
    const profileToSave = activeGearProfile
      ? {
          ...DEFAULT_GEAR_PROFILE,
          id: activeGearProfile.id,
        }
      : DEFAULT_GEAR_PROFILE;
    setDraftGrades(profileToSave.grades.map((g) => String(g)));
    setDraftRecoveryIdx(profileToSave.recoveryGearIndex);
    setDraftSprintIdx(profileToSave.sprintGearIndex);
    await upsertGearProfile(profileToSave);
    showToast("Standard-Gangprofil (42/14 Zwift Ride) geladen.");
  };

  const handleAddGear = () => {
    if (draftGrades.length >= 24) return;
    const last = Number(draftGrades[draftGrades.length - 1] ?? "0");
    const next = Math.min(25, Number.isFinite(last) ? last + 1.5 : 0);
    setDraftGrades([...draftGrades, next.toFixed(1)]);
  };

  const handleRemoveGear = (index: number) => {
    if (draftGrades.length <= 2) return;
    const next = draftGrades.filter((_, i) => i !== index);
    setDraftGrades(next);
    setDraftRecoveryIdx((prev) =>
      Math.max(0, Math.min(next.length - 1, index < prev ? prev - 1 : prev)),
    );
    setDraftSprintIdx((prev) =>
      Math.max(0, Math.min(next.length - 1, index < prev ? prev - 1 : prev)),
    );
  };

  const handleRemoveInput = async (action: AppAction, inputId: RideInputId) => {
    const current = mappingsByAction.get(action) ?? [];
    await replaceActionMappings(
      mappingTab,
      action,
      current.filter((id) => id !== inputId),
    );
  };

  const handleAddInput = async (action: AppAction, inputId: RideInputId) => {
    const current = mappingsByAction.get(action) ?? [];
    if (current.includes(inputId)) return;
    await replaceActionMappings(mappingTab, action, [...current, inputId]);
    showToast(`${INPUT_LABELS[inputId]} → ${ACTION_LABELS[action]}`);
  };

  const handleResetMappings = async () => {
    deviceManager.cancelLearn();
    await resetMappings(mappingTab);
    showToast(
      `Belegung (${mappingTab === "ride" ? "Während der Fahrt" : "Im Menü"}) zurückgesetzt.`,
    );
  };

  const bleBridgeReady = typeof window !== "undefined" && Boolean(window.bleBridge);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">Einstellungen</h1>
          <p className="mt-1 text-sm text-zinc-400">
            BLE-Geräte, virtuelles Gangprofil, Controller-Mapping (Learn-Modus) und
            Athletenwerte.
          </p>
        </div>

        {saveMessage ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            <span>{saveMessage}</span>
          </div>
        ) : null}
      </div>

      {/* BLE Devices */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="flex items-center gap-2">
          <Bluetooth className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-zinc-100">
            Geräte-Verwaltung (Web Bluetooth)
          </h2>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <DeviceCard
            icon={Bluetooth}
            title="Smart-Trainer (FTMS)"
            status={trainer.status}
            connectedName={trainer.deviceName}
            savedLabel={
              settings?.ble.trainer.deviceName || settings?.ble.trainer.deviceId
            }
            savedTitle={settings?.ble.trainer.deviceId ?? undefined}
            error={trainer.error}
            meta={[
              capabilities.powerRange
                ? `Leistung: ${capabilities.powerRange.min}–${capabilities.powerRange.max} W`
                : null,
              capabilities.resistanceRange
                ? `Widerstand: ${capabilities.resistanceRange.min.toFixed(1)}–${capabilities.resistanceRange.max.toFixed(1)}`
                : null,
            ].filter((x): x is string => Boolean(x))}
            onConnect={() => deviceManager.connectTrainer()}
            onSwitch={() => deviceManager.connectTrainer({ manual: true })}
            onManualDuringAuto={
              picker.active &&
              picker.autoConnecting &&
              picker.target === "trainer"
                ? () => deviceManager.revealPicker()
                : undefined
            }
            onForget={() => void deviceManager.forgetTrainer()}
            canForget={Boolean(settings?.ble.trainer.deviceId)}
          />

          <DeviceCard
            icon={Gamepad2}
            title="Zwift Ride Controller"
            status={ride.status}
            connectedName={ride.deviceName}
            savedLabel={
              settings?.ble.zwiftRide.masterId
                ? "Links (Master) gespeichert"
                : settings?.ble.zwiftRide.slaveId
                  ? "Rechts (Slave) gespeichert"
                  : null
            }
            savedTitle={
              settings?.ble.zwiftRide.masterId ??
              settings?.ble.zwiftRide.slaveId ??
              undefined
            }
            error={ride.error}
            meta={
              ride.status === "connected"
                ? [
                    `Rolle: ${
                      rideRole === "master"
                        ? "Links (Master)"
                        : rideRole === "slave"
                          ? "Rechts (Slave)"
                          : "Noch nicht erkannt"
                    }`,
                    `Handshake: ${rideHandshake ? "OK" : "—"}`,
                    rideBatteryPct !== null ? `Akku: ${rideBatteryPct}%` : null,
                    `Idle: ${rideIdleCount}`,
                  ].filter((x): x is string => Boolean(x))
                : ["Vor dem Koppeln kurz Z-Taste drücken"]
            }
            hintWarning={
              ride.status === "connected" && rideRole === null
                ? "Kurz beliebige Taste drücken, um Master zu speichern"
                : null
            }
            onConnect={() => deviceManager.connectRide()}
            onSwitch={() => deviceManager.connectRide({ manual: true })}
            onManualDuringAuto={
              picker.active && picker.autoConnecting && picker.target === "ride"
                ? () => deviceManager.revealPicker()
                : undefined
            }
            onForget={() => void deviceManager.forgetRide()}
            canForget={Boolean(
              settings?.ble.zwiftRide.masterId || settings?.ble.zwiftRide.slaveId,
            )}
          />

          <DeviceCard
            icon={HeartPulse}
            title="Herzfrequenzsensor"
            status={hr.status}
            connectedName={hr.deviceName}
            savedLabel={settings?.ble.hr.deviceName || settings?.ble.hr.deviceId}
            savedTitle={settings?.ble.hr.deviceId ?? undefined}
            error={hr.error}
            meta={
              hr.status === "connected"
                ? [
                    hrBpm !== null ? `Puls: ${hrBpm} BPM` : "Warte auf Messwert…",
                    hrBatteryPct !== null ? `Akku: ${hrBatteryPct}%` : null,
                  ].filter((x): x is string => Boolean(x))
                : ["Fallback: HR aus FTMS 0x2AD2"]
            }
            onConnect={() => deviceManager.connectHr()}
            onSwitch={() => deviceManager.connectHr({ manual: true })}
            onManualDuringAuto={
              picker.active && picker.autoConnecting && picker.target === "hr"
                ? () => deviceManager.revealPicker()
                : undefined
            }
            onForget={() => void deviceManager.forgetHr()}
            canForget={Boolean(settings?.ble.hr.deviceId)}
          />
        </div>

        {/* Live Zwift Ride Tester */}
        {ride.status === "connected" ? (
          <div className="mt-4 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Live Zwift-Ride Test
              </span>
              <span className="font-mono text-[11px] text-zinc-500">
                Hysterese: ±{ANALOG_LEVER_HYSTERESIS.ACTIVATE} aktiv / ±
                {ANALOG_LEVER_HYSTERESIS.RELEASE} reset
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="grid grid-cols-4 gap-1.5">
                {ZWIFT_RIDE_BUTTONS.filter((b) => b.side === "left").map((btn) => (
                  <div
                    key={btn.id}
                    className={`rounded-md border px-2 py-1.5 text-center text-[11px] font-medium transition ${
                      pressedSet.has(btn.id)
                        ? "border-amber-400 bg-amber-500/30 text-amber-100"
                        : "border-zinc-800 bg-zinc-900/70 text-zinc-400"
                    }`}
                  >
                    {INPUT_LABELS[btn.id]}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {ZWIFT_RIDE_BUTTONS.filter((b) => b.side === "right").map((btn) => (
                  <div
                    key={btn.id}
                    className={`rounded-md border px-2 py-1.5 text-center text-[11px] font-medium transition ${
                      pressedSet.has(btn.id)
                        ? "border-amber-400 bg-amber-500/30 text-amber-100"
                        : "border-zinc-800 bg-zinc-900/70 text-zinc-400"
                    }`}
                  >
                    {INPUT_LABELS[btn.id]}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <LeverBar label="Hebel Links (Loc 0)" value={rideAnalogLeft} />
              <LeverBar label="Hebel Rechts (Loc 1)" value={rideAnalogRight} />
            </div>
          </div>
        ) : null}
      </section>

      {/* Editable Controller Mapping + Learn Mode */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Zwift-Ride Controller-Belegung (Learn-Modus)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Klicke auf „Lernen“ und drücke eine Taste oder einen Hebel am Zwift Ride.
              PowerUp (L/R) ist standardmässig frei.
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

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                deviceManager.cancelLearn();
                setMappingTab("ride");
              }}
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
              onClick={() => {
                deviceManager.cancelLearn();
                setMappingTab("menu");
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mappingTab === "menu"
                  ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                  : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              }`}
            >
              Im Menü (menu)
            </button>
          </div>

          {learnMessage ? (
            <span className="text-xs font-medium text-emerald-300">
              {learnMessage}
            </span>
          ) : null}
        </div>

        {learnTarget && learnTarget.context === mappingTab ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/50 bg-amber-500/15 px-4 py-2.5 text-xs text-amber-100">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 animate-pulse text-amber-400" />
              <span>
                Taste oder Hebel am Zwift Ride für{" "}
                <strong>{ACTION_LABELS[learnTarget.action]}</strong> drücken… (Esc
                zum Abbrechen)
              </span>
            </div>
            <button
              type="button"
              onClick={() => deviceManager.cancelLearn()}
              className="rounded-md border border-amber-400/50 bg-zinc-950/60 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-zinc-900"
            >
              Abbrechen
            </button>
          </div>
        ) : null}

        <div className="mt-3 divide-y divide-zinc-800/70">
          {actionsForTab.map((action) => {
            const inputIds = mappingsByAction.get(action) ?? [];
            const isLearningThis =
              learnTarget?.context === mappingTab &&
              learnTarget.action === action;
            const availableInputs = ALL_INPUT_IDS.filter(
              (id) => !inputIds.includes(id),
            );

            return (
              <div
                key={action}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-44">
                  <div className="text-sm font-medium text-zinc-200">
                    {ACTION_LABELS[action]}
                  </div>
                  <div className="font-mono text-[11px] text-zinc-500">
                    {action}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {inputIds.length === 0 ? (
                    <span className="text-xs italic text-zinc-500">Nicht belegt</span>
                  ) : (
                    inputIds.map((inputId) => (
                      <span
                        key={`${action}-${inputId}`}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs font-medium text-zinc-200"
                      >
                        <span>{INPUT_LABELS[inputId]}</span>
                        <button
                          type="button"
                          onClick={() => void handleRemoveInput(action, inputId)}
                          className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                          aria-label={`${INPUT_LABELS[inputId]} entfernen`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))
                  )}

                  <div className="relative">
                    <select
                      value=""
                      onChange={(e) => {
                        const val = e.target.value as RideInputId;
                        if (val) void handleAddInput(action, val);
                      }}
                      aria-label={`Eingang manuell hinzufügen für ${ACTION_LABELS[action]}`}
                      className="appearance-none rounded-md border border-zinc-700 bg-zinc-950 pl-2.5 pr-7 py-1 text-xs text-zinc-300 focus:border-amber-500 focus:outline-none"
                    >
                      <option value="" className="bg-zinc-900 text-zinc-100">
                        + Manuell
                      </option>
                      {availableInputs.map((id) => (
                        <option
                          key={id}
                          value={id}
                          className="bg-zinc-900 text-zinc-100"
                        >
                          {INPUT_LABELS[id]}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      isLearningThis
                        ? deviceManager.cancelLearn()
                        : deviceManager.startLearn(mappingTab, action)
                    }
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      isLearningThis
                        ? "bg-amber-500 text-zinc-950"
                        : "border border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                    }`}
                  >
                    {isLearningThis ? "Warte…" : "Lernen"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Editable Virtual Gear Profile */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Virtuelles Gangprofil (bearbeitbar)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              {activeGearProfile?.name ?? "Kein Profil"} · Roll- &amp; Sprintgang
              direkt festlegen.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleResetGearProfile()}
              className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-900"
              title="Auf Standardprofil zurücksetzen (G3 = 0 %, G10 = +7 %)"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Standard</span>
            </button>
            <button
              type="button"
              onClick={handleAddGear}
              disabled={draftGrades.length >= 24}
              className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-900 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Gang</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSaveGearProfile()}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Profil speichern</span>
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-7">
          {draftGrades.map((grade, index) => {
            const isRecovery = index === draftRecoveryIdx;
            const isSprint = index === draftSprintIdx;
            return (
              <div
                key={`gear-${index}`}
                className={`rounded-lg border p-2.5 ${
                  isSprint
                    ? "border-amber-500/60 bg-amber-500/15"
                    : isRecovery
                      ? "border-emerald-500/50 bg-emerald-500/10"
                      : "border-zinc-800 bg-zinc-950/60"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase text-zinc-400">
                    G{index + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveGear(index)}
                    disabled={draftGrades.length <= 2}
                    className="rounded p-0.5 text-zinc-600 hover:text-red-400 disabled:opacity-30"
                    aria-label={`Gang ${index + 1} entfernen`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>

                <div className="mt-1.5 flex items-center gap-1">
                  <input
                    type="number"
                    step="0.5"
                    min={-20}
                    max={25}
                    value={grade}
                    onChange={(e) => {
                      const copy = [...draftGrades];
                      copy[index] = e.target.value;
                      setDraftGrades(copy);
                    }}
                    className="tabular-nums w-full rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-center text-xs font-semibold text-white focus:border-amber-500 focus:outline-none"
                  />
                  <span className="text-[11px] text-zinc-500">%</span>
                </div>

                <div className="mt-2 flex gap-1">
                  <button
                    type="button"
                    onClick={() => setDraftRecoveryIdx(index)}
                    className={`flex-1 rounded py-0.5 text-[10px] font-semibold ${
                      isRecovery
                        ? "bg-emerald-500 text-zinc-950"
                        : "bg-zinc-900 text-zinc-500 hover:text-emerald-300"
                    }`}
                  >
                    Roll
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftSprintIdx(index)}
                    className={`flex-1 rounded py-0.5 text-[10px] font-semibold ${
                      isSprint
                        ? "bg-amber-500 text-zinc-950"
                        : "bg-zinc-900 text-zinc-500 hover:text-amber-300"
                    }`}
                  >
                    Sprint
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Athlete & Training Settings */}
      <form
        onSubmit={(e) => void handleSaveSettings(e)}
        className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5"
      >
        <h2 className="text-sm font-semibold text-zinc-100">
          Athlet &amp; Training
        </h2>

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
            <span className="text-xs font-medium text-zinc-400">
              Gewicht (kg)
            </span>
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

      {/* Collapsible BLE Diagnostic Log */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50">
        <div className="flex items-center justify-between px-5 py-3.5">
          <button
            type="button"
            onClick={() => setLogOpen((v) => !v)}
            className="flex items-center gap-2 text-sm font-semibold text-zinc-100"
          >
            {logOpen ? (
              <ChevronUp className="h-4 w-4 text-zinc-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-400" />
            )}
            <span>BLE-Diagnose-Log ({logs.length})</span>
          </button>
          {logs.length > 0 ? (
            <button
              type="button"
              onClick={clearLogs}
              className="text-xs text-zinc-400 hover:text-zinc-200"
            >
              Log leeren
            </button>
          ) : null}
        </div>
        {logOpen ? (
          <div className="max-h-60 overflow-y-auto border-t border-zinc-800 bg-zinc-950/80 p-4 font-mono text-[11px] leading-relaxed">
            {logs.length === 0 ? (
              <div className="text-zinc-500">Noch keine BLE-Ereignisse.</div>
            ) : (
              logs.map((entry) => (
                <div
                  key={entry.id}
                  className={
                    entry.level === "error"
                      ? "text-red-400"
                      : entry.level === "warn"
                        ? "text-amber-300"
                        : entry.level === "tx"
                          ? "text-sky-300"
                          : entry.level === "rx"
                            ? "text-emerald-300"
                            : "text-zinc-300"
                  }
                >
                  [{entry.ts}] {entry.message}
                </div>
              ))
            )}
          </div>
        ) : null}
      </section>

      {/* System & Persistence */}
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
        </dl>
      </section>
    </div>
  );
}

function DeviceCard({
  icon: Icon,
  title,
  status,
  connectedName,
  savedLabel,
  savedTitle,
  error,
  hintWarning,
  meta,
  onConnect,
  onSwitch,
  onManualDuringAuto,
  onForget,
  canForget,
}: {
  icon: typeof Bluetooth;
  title: string;
  status: "disconnected" | "scanning" | "connecting" | "connected" | "error";
  connectedName: string | null;
  savedLabel: string | null | undefined;
  savedTitle?: string;
  error: string | null;
  hintWarning?: string | null;
  meta: string[];
  onConnect: () => void;
  onSwitch?: () => void;
  onManualDuringAuto?: () => void;
  onForget: () => void;
  canForget: boolean;
}) {
  const isConnected = status === "connected";
  const isBusy = status === "scanning" || status === "connecting";

  return (
    <div className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <Icon className="h-4 w-4 text-zinc-400" />
            <span>{title}</span>
          </div>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              isConnected
                ? "bg-emerald-500/20 text-emerald-300"
                : isBusy
                  ? "bg-amber-500/20 text-amber-300"
                  : status === "error"
                    ? "bg-red-500/20 text-red-300"
                    : "bg-zinc-800 text-zinc-400"
            }`}
          >
            {isConnected
              ? "Verbunden"
              : status === "scanning"
                ? "Scannt"
                : status === "connecting"
                  ? "Verbindet"
                  : status === "error"
                    ? "Fehler"
                    : "Getrennt"}
          </span>
        </div>

        <div
          className="mt-2 truncate text-xs text-zinc-300"
          title={!isConnected ? savedTitle : undefined}
        >
          {isConnected
            ? connectedName || "Verbunden"
            : savedLabel
              ? savedLabel
              : "Noch nicht gekoppelt"}
        </div>

        {hintWarning ? (
          <div className="mt-1.5 text-[11px] font-medium text-amber-300">
            {hintWarning}
          </div>
        ) : null}

        {error ? (
          <div className="mt-1.5 text-[11px] text-red-400">{error}</div>
        ) : null}

        {meta.length > 0 ? (
          <div className="mt-2.5 space-y-1 text-[11px] text-zinc-500">
            {meta.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onConnect}
          disabled={isBusy && !onManualDuringAuto}
          className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
            isConnected
              ? "border border-red-500/40 bg-red-500/15 text-red-200 hover:bg-red-500/25"
              : "bg-amber-500 text-zinc-950 hover:bg-amber-400"
          }`}
        >
          {isConnected ? "Trennen" : isBusy ? "Suche…" : "Verbinden"}
        </button>
        {isBusy && onManualDuringAuto ? (
          <button
            type="button"
            onClick={onManualDuringAuto}
            className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
          >
            Manuell
          </button>
        ) : null}
        {!isConnected && !isBusy && canForget && onSwitch ? (
          <button
            type="button"
            onClick={onSwitch}
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:border-zinc-500 hover:text-white"
            title="Anderes Gerät manuell auswählen"
          >
            Wechseln
          </button>
        ) : null}
        {canForget ? (
          <button
            type="button"
            onClick={onForget}
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-400 hover:border-zinc-500 hover:text-zinc-200"
            title="Gespeicherte Geräte-ID vergessen"
          >
            Vergessen
          </button>
        ) : null}
      </div>
    </div>
  );
}

function LeverBar({ label, value }: { label: string; value: number }) {
  const clamped = Math.max(-100, Math.min(100, value));
  const pctWidth = Math.abs(clamped) / 2;
  const isLeft = clamped < 0;
  const active = Math.abs(clamped) >= ANALOG_LEVER_HYSTERESIS.ACTIVATE;

  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[11px]">
        <span className="text-zinc-400">{label}</span>
        <span
          className={`tabular-nums font-mono font-semibold ${
            active ? "text-amber-300" : "text-zinc-300"
          }`}
        >
          {clamped > 0 ? `+${clamped}` : clamped}
        </span>
      </div>
      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
        <div className="absolute inset-y-0 left-1/2 w-px bg-zinc-600" />
        <div
          className={`absolute inset-y-0 rounded-full transition-all ${
            active ? "bg-amber-400" : "bg-sky-400"
          }`}
          style={{
            left: isLeft ? `${50 - pctWidth}%` : "50%",
            width: `${pctWidth}%`,
          }}
        />
      </div>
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
