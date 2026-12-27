import { useEffect, useMemo, useState } from "react";
import {
  Bluetooth,
  ChevronDown,
  ChevronUp,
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
import { Keycap, StatusDot, type StatusTone } from "../components/Keycap";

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
    showToast("Einstellungen gespeichert");
  };

  const handleSaveGearProfile = async () => {
    if (!activeGearProfile) return;
    const parsed = draftGrades.map((v) => Number(v.replace(",", ".")));
    if (parsed.some((n) => !Number.isFinite(n) || n < -20 || n > 25)) {
      showToast("Ungültige Steigungswerte (−20 % bis +25 % erlaubt)");
      return;
    }
    const maxIdx = parsed.length - 1;
    await upsertGearProfile({
      ...activeGearProfile,
      grades: parsed,
      recoveryGearIndex: Math.max(0, Math.min(maxIdx, draftRecoveryIdx)),
      sprintGearIndex: Math.max(0, Math.min(maxIdx, draftSprintIdx)),
    });
    showToast("Gangprofil gespeichert");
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
    showToast("Standard-Gangprofil geladen");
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
      `Belegung (${mappingTab === "ride" ? "Während der Fahrt" : "Im Menü"}) zurückgesetzt`,
    );
  };

  const bleBridgeReady = typeof window !== "undefined" && Boolean(window.bleBridge);

  return (
    <div className="mx-auto max-w-[1120px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-[#ededed]">
            Einstellungen
          </h1>
          <p className="mt-1 text-sm text-[#a1a1a6]">
            Geräte, Gangprofil, Controller-Belegung und Athletenwerte
          </p>
        </div>

        {saveMessage ? (
          <div className="inline-flex h-8 items-center gap-2 rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] px-3 text-xs font-medium text-[#ededed]">
            <StatusDot tone="positive" />
            <span>{saveMessage}</span>
          </div>
        ) : null}
      </div>

      {/* BLE Devices */}
      <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6">
        <h2 className="text-sm font-medium text-[#ededed]">
          Geräte-Verwaltung
        </h2>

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
                    rideBatteryPct !== null ? `Akku: ${rideBatteryPct} %` : null,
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
                    hrBpm !== null ? `Puls: ${hrBpm} BPM` : "Warte auf Messwert",
                    hrBatteryPct !== null ? `Akku: ${hrBatteryPct} %` : null,
                  ].filter((x): x is string => Boolean(x))
                : ["Fallback: HR über Trainer-Bridge"]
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
          <div className="mt-4 rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#a1a1a6]">
                Live-Test Zwift Ride
              </span>
              <span className="font-mono text-xs tabular-nums text-[#85858b]">
                Hysterese: ±{ANALOG_LEVER_HYSTERESIS.ACTIVATE} aktiv / ±
                {ANALOG_LEVER_HYSTERESIS.RELEASE} reset
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="grid grid-cols-4 gap-2">
                {ZWIFT_RIDE_BUTTONS.filter((b) => b.side === "left").map((btn) => (
                  <div
                    key={btn.id}
                    className={`rounded-[6px] border py-1.5 text-center font-mono text-xs transition-[background-color,border-color,color] duration-100 ${
                      pressedSet.has(btn.id)
                        ? "border-[#eab308]/60 bg-[#eab308]/15 text-[#eab308]"
                        : "border-[#ededed]/[0.08] bg-[#19191b] text-[#85858b]"
                    }`}
                  >
                    {INPUT_LABELS[btn.id]}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {ZWIFT_RIDE_BUTTONS.filter((b) => b.side === "right").map((btn) => (
                  <div
                    key={btn.id}
                    className={`rounded-[6px] border py-1.5 text-center font-mono text-xs transition-[background-color,border-color,color] duration-100 ${
                      pressedSet.has(btn.id)
                        ? "border-[#eab308]/60 bg-[#eab308]/15 text-[#eab308]"
                        : "border-[#ededed]/[0.08] bg-[#19191b] text-[#85858b]"
                    }`}
                  >
                    {INPUT_LABELS[btn.id]}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <LeverBar label="Hebel links" value={rideAnalogLeft} />
              <LeverBar label="Hebel rechts" value={rideAnalogRight} />
            </div>
          </div>
        ) : null}
      </section>

      {/* Editable Controller Mapping + Learn Mode */}
      <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium text-[#ededed]">
              Controller-Belegung
            </h2>
            <p className="mt-1 text-xs text-[#85858b]">
              Klicke auf „Lernen“ und drücke eine Taste oder einen Hebel am
              Zwift Ride
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleResetMappings()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#141415] px-3 text-xs font-medium text-[#a1a1a6] transition-[border-color,color] duration-150 hover:border-[#ededed]/[0.16] hover:text-[#ededed]"
          >
            <RotateCcw strokeWidth={1.5} className="h-4 w-4" />
            <span>Standard wiederherstellen</span>
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#ededed]/[0.08] pb-4">
          <div className="flex rounded-lg border border-[#ededed]/[0.08] bg-[#0f0f10] p-1 text-xs">
            <button
              type="button"
              onClick={() => {
                deviceManager.cancelLearn();
                setMappingTab("ride");
              }}
              className={`rounded-[4px] px-3 py-1 font-medium transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                mappingTab === "ride"
                  ? "bg-[#232325] text-[#ededed]"
                  : "text-[#a1a1a6] hover:text-[#ededed]"
              }`}
            >
              Während der Fahrt
            </button>
            <button
              type="button"
              onClick={() => {
                deviceManager.cancelLearn();
                setMappingTab("menu");
              }}
              className={`rounded-[4px] px-3 py-1 font-medium transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                mappingTab === "menu"
                  ? "bg-[#232325] text-[#ededed]"
                  : "text-[#a1a1a6] hover:text-[#ededed]"
              }`}
            >
              Im Menü
            </button>
          </div>

          {learnMessage ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#4cc38a]">
              <StatusDot tone="positive" />
              <span>{learnMessage}</span>
            </span>
          ) : null}
        </div>

        {learnTarget && learnTarget.context === mappingTab ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#eab308]/40 bg-[#221d12] px-4 py-3 text-xs text-[#ededed]">
            <div className="flex flex-wrap items-center gap-2">
              <Radio
                strokeWidth={1.5}
                className="h-4 w-4 shrink-0 text-[#eab308]"
              />
              <span>
                Taste oder Hebel für{" "}
                <span className="font-medium text-[#eab308]">
                  {ACTION_LABELS[learnTarget.action]}
                </span>{" "}
                drücken
              </span>
              <span className="inline-flex items-center gap-1 text-[#85858b]">
                <Keycap>Esc</Keycap>
                <span>zum Abbrechen</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => deviceManager.cancelLearn()}
              className="h-8 rounded-lg border border-[#ededed]/[0.12] bg-[#141415] px-3 text-xs font-medium text-[#ededed] hover:bg-[#232325]"
            >
              Abbrechen
            </button>
          </div>
        ) : null}

        <div className="mt-2 divide-y divide-[#ededed]/[0.06]">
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
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-44 text-sm text-[#ededed]">
                  {ACTION_LABELS[action]}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {inputIds.length === 0 ? (
                    <span className="text-xs text-[#85858b]">Nicht belegt</span>
                  ) : (
                    inputIds.map((inputId) => (
                      <span
                        key={`${action}-${inputId}`}
                        className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-[#ededed]/[0.12] bg-[#232325] px-2 font-mono text-xs text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                      >
                        <span>{INPUT_LABELS[inputId]}</span>
                        <button
                          type="button"
                          onClick={() => void handleRemoveInput(action, inputId)}
                          className="rounded p-0.5 text-[#85858b] transition-colors hover:text-[#ededed]"
                          aria-label={`${INPUT_LABELS[inputId]} entfernen`}
                        >
                          <X strokeWidth={1.5} className="h-3.5 w-3.5" />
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
                      className="h-8 appearance-none rounded-lg border border-[#ededed]/[0.08] bg-[#141415] pr-7 pl-2.5 text-xs text-[#a1a1a6] focus:border-[#ededed]/30 focus:outline-none"
                    >
                      <option value="" className="bg-[#19191b] text-[#ededed]">
                        Hinzufügen
                      </option>
                      {availableInputs.map((id) => (
                        <option
                          key={id}
                          value={id}
                          className="bg-[#19191b] text-[#ededed]"
                        >
                          {INPUT_LABELS[id]}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      strokeWidth={1.5}
                      className="pointer-events-none absolute top-1/2 right-2 h-3.5 w-3.5 -translate-y-1/2 text-[#85858b]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      isLearningThis
                        ? deviceManager.cancelLearn()
                        : deviceManager.startLearn(mappingTab, action)
                    }
                    className={`h-8 rounded-lg border px-3 text-xs font-medium transition-[background-color,border-color,color] duration-150 ${
                      isLearningThis
                        ? "border-[#eab308]/60 bg-[#eab308]/15 text-[#eab308]"
                        : "border-[#ededed]/[0.08] bg-[#232325] text-[#ededed] hover:border-[#ededed]/[0.18]"
                    }`}
                  >
                    {isLearningThis ? "Warte" : "Lernen"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Editable Virtual Gear Profile */}
      <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium text-[#ededed]">
              Virtuelles Gangprofil
            </h2>
            <p className="mt-1 text-xs text-[#85858b]">
              {activeGearProfile?.name ?? "Kein Profil"} · Roll- und Sprintgang
              direkt festlegen
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleResetGearProfile()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#141415] px-3 text-xs font-medium text-[#a1a1a6] transition-[border-color,color] duration-150 hover:border-[#ededed]/[0.16] hover:text-[#ededed]"
              title="Auf Standardprofil zurücksetzen"
            >
              <RotateCcw strokeWidth={1.5} className="h-4 w-4" />
              <span>Standard</span>
            </button>
            <button
              type="button"
              onClick={handleAddGear}
              disabled={draftGrades.length >= 24}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.08] bg-[#232325] px-3 text-xs font-medium text-[#ededed] transition-[border-color] duration-150 hover:border-[#ededed]/[0.18] disabled:opacity-50"
            >
              <Plus strokeWidth={1.5} className="h-4 w-4" />
              <span>Gang</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSaveGearProfile()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#ededed] px-3 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 hover:bg-white active:scale-[0.98]"
            >
              <Save strokeWidth={1.5} className="h-4 w-4" />
              <span>Profil speichern</span>
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-7">
          {draftGrades.map((grade, index) => {
            const isRecovery = index === draftRecoveryIdx;
            const isSprint = index === draftSprintIdx;
            return (
              <div
                key={`gear-${index}`}
                className={`rounded-lg border bg-[#141415] p-3 ${
                  isSprint
                    ? "border-[#eab308]/50"
                    : isRecovery
                      ? "border-[#4cc38a]/40"
                      : "border-[#ededed]/[0.08]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-[#85858b]">
                    G{index + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveGear(index)}
                    disabled={draftGrades.length <= 2}
                    className="rounded p-0.5 text-[#85858b] transition-colors hover:text-[#e5484d] disabled:opacity-30"
                    aria-label={`Gang ${index + 1} entfernen`}
                  >
                    <Trash2 strokeWidth={1.5} className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2 flex items-center gap-1">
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
                    className="h-8 w-full rounded-[6px] border border-[#ededed]/[0.1] bg-[#0f0f10] px-1.5 text-center font-mono text-xs font-medium tabular-nums text-[#ededed] focus:border-[#ededed]/30 focus:outline-none"
                  />
                  <span className="font-mono text-xs text-[#85858b]">%</span>
                </div>

                <div className="mt-2 flex gap-1">
                  <button
                    type="button"
                    onClick={() => setDraftRecoveryIdx(index)}
                    className={`h-6 flex-1 rounded-[4px] text-xs font-medium transition-[background-color,color] duration-150 ${
                      isRecovery
                        ? "bg-[#4cc38a]/20 text-[#4cc38a]"
                        : "bg-[#19191b] text-[#85858b] hover:text-[#ededed]"
                    }`}
                  >
                    Roll
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftSprintIdx(index)}
                    className={`h-6 flex-1 rounded-[4px] text-xs font-medium transition-[background-color,color] duration-150 ${
                      isSprint
                        ? "bg-[#eab308]/20 text-[#eab308]"
                        : "bg-[#19191b] text-[#85858b] hover:text-[#ededed]"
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
        className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6"
      >
        <h2 className="text-sm font-medium text-[#ededed]">
          Athlet &amp; Training
        </h2>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="block">
            <span className="text-xs text-[#a1a1a6]">FTP (Watt)</span>
            <input
              type="number"
              min={50}
              max={1000}
              value={ftpWatts}
              onChange={(e) => setFtpWatts(e.target.value)}
              className="mt-2 h-10 w-full rounded-lg border border-[#ededed]/[0.1] bg-[#141415] px-3 font-mono text-sm tabular-nums text-[#ededed] focus:border-[#ededed]/30 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs text-[#a1a1a6]">Gewicht (kg)</span>
            <input
              type="number"
              min={30}
              max={250}
              step="0.5"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              className="mt-2 h-10 w-full rounded-lg border border-[#ededed]/[0.1] bg-[#141415] px-3 font-mono text-sm tabular-nums text-[#ededed] focus:border-[#ededed]/30 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs text-[#a1a1a6]">
              Pre-Switch ERG → Slope (s)
            </span>
            <input
              type="number"
              min={0}
              max={10}
              step="0.5"
              value={preSwitchSec}
              onChange={(e) => setPreSwitchSec(e.target.value)}
              className="mt-2 h-10 w-full rounded-lg border border-[#ededed]/[0.1] bg-[#141415] px-3 font-mono text-sm tabular-nums text-[#ededed] focus:border-[#ededed]/30 focus:outline-none"
            />
          </label>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-6">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#a1a1a6]">
            <input
              type="checkbox"
              checked={audioEnabled}
              onChange={(e) => setAudioEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-[#ededed]/20 bg-[#141415] accent-[#eab308]"
            />
            <span>Audio-Cues aktiv (3-2-1-Go, Moduswechsel)</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#a1a1a6]">
            <input
              type="checkbox"
              checked={speechEnabled}
              onChange={(e) => setSpeechEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-[#ededed]/20 bg-[#141415] accent-[#eab308]"
            />
            <span>Sprachausgabe für reaktive Kommandos</span>
          </label>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#ededed] px-4 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white active:scale-[0.98]"
          >
            <Save strokeWidth={1.5} className="h-4 w-4" />
            <span>Speichern</span>
          </button>
        </div>
      </form>

      {/* Collapsible BLE Diagnostic Log */}
      <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b]">
        <div className="flex items-center justify-between px-6 py-4">
          <button
            type="button"
            onClick={() => setLogOpen((v) => !v)}
            className="flex items-center gap-2 text-sm font-medium text-[#ededed]"
          >
            {logOpen ? (
              <ChevronUp strokeWidth={1.5} className="h-4 w-4 text-[#85858b]" />
            ) : (
              <ChevronDown
                strokeWidth={1.5}
                className="h-4 w-4 text-[#85858b]"
              />
            )}
            <span>BLE-Diagnose-Log</span>
            <span className="font-mono text-xs tabular-nums text-[#85858b]">
              {logs.length}
            </span>
          </button>
          {logs.length > 0 ? (
            <button
              type="button"
              onClick={clearLogs}
              className="text-xs text-[#85858b] transition-colors hover:text-[#ededed]"
            >
              Leeren
            </button>
          ) : null}
        </div>
        {logOpen ? (
          <div className="max-h-60 overflow-y-auto border-t border-[#ededed]/[0.08] bg-[#0f0f10] p-4 font-mono text-xs leading-relaxed">
            {logs.length === 0 ? (
              <div className="text-[#85858b]">Noch keine BLE-Ereignisse</div>
            ) : (
              logs.map((entry) => (
                <div
                  key={entry.id}
                  className={
                    entry.level === "error"
                      ? "text-[#e5484d]"
                      : entry.level === "warn"
                        ? "text-[#eab308]"
                        : entry.level === "tx"
                          ? "text-[#569cd6]"
                          : entry.level === "rx"
                            ? "text-[#4cc38a]"
                            : "text-[#a1a1a6]"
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
      <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6">
        <h2 className="mb-4 text-sm font-medium text-[#ededed]">
          System &amp; Persistenz
        </h2>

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
            label="BLE-Bridge"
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

  const tone: StatusTone = isConnected
    ? "positive"
    : isBusy
      ? "accent"
      : status === "error"
        ? "negative"
        : "neutral";

  const statusText = isConnected
    ? "Verbunden"
    : status === "scanning"
      ? "Scannt"
      : status === "connecting"
        ? "Verbindet"
        : status === "error"
          ? "Fehler"
          : "Getrennt";

  return (
    <div className="flex flex-col justify-between rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-[#ededed]">
            <Icon strokeWidth={1.5} className="h-4 w-4 text-[#85858b]" />
            <span>{title}</span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-[#a1a1a6]">
            <StatusDot tone={tone} />
            <span>{statusText}</span>
          </span>
        </div>

        <div
          className="mt-3 truncate text-sm text-[#ededed]"
          title={!isConnected ? savedTitle : undefined}
        >
          {isConnected
            ? connectedName || "Verbunden"
            : savedLabel
              ? savedLabel
              : "Noch nicht gekoppelt"}
        </div>

        {hintWarning ? (
          <div className="mt-2 text-xs text-[#eab308]">{hintWarning}</div>
        ) : null}

        {error ? (
          <div className="mt-2 text-xs text-[#e5484d]">{error}</div>
        ) : null}

        {meta.length > 0 ? (
          <div className="mt-3 space-y-1 font-mono text-xs tabular-nums text-[#85858b]">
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
          className={`h-8 flex-1 rounded-lg px-3 text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] disabled:opacity-50 ${
            isConnected
              ? "border border-[#e5484d]/30 bg-[#e5484d]/10 text-[#f3a3a6] hover:bg-[#e5484d]/20"
              : "bg-[#ededed] text-[#0f0f10] hover:bg-white"
          }`}
        >
          {isConnected ? "Trennen" : isBusy ? "Suche" : "Verbinden"}
        </button>
        {isBusy && onManualDuringAuto ? (
          <button
            type="button"
            onClick={onManualDuringAuto}
            className="h-8 rounded-lg border border-[#ededed]/[0.1] bg-[#232325] px-3 text-xs font-medium text-[#ededed] hover:border-[#ededed]/[0.18]"
          >
            Manuell
          </button>
        ) : null}
        {!isConnected && !isBusy && canForget && onSwitch ? (
          <button
            type="button"
            onClick={onSwitch}
            className="h-8 rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] px-3 text-xs text-[#a1a1a6] transition-[border-color,color] duration-150 hover:border-[#ededed]/[0.16] hover:text-[#ededed]"
            title="Anderes Gerät manuell auswählen"
          >
            Wechseln
          </button>
        ) : null}
        {canForget ? (
          <button
            type="button"
            onClick={onForget}
            className="h-8 rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] px-3 text-xs text-[#85858b] transition-[border-color,color] duration-150 hover:border-[#ededed]/[0.16] hover:text-[#ededed]"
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
  const leftScale = clamped < 0 ? Math.abs(clamped) / 100 : 0;
  const rightScale = clamped > 0 ? clamped / 100 : 0;
  const active = Math.abs(clamped) >= ANALOG_LEVER_HYSTERESIS.ACTIVATE;

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <span className="text-[#a1a1a6]">{label}</span>
        <span
          className={`font-mono font-medium tabular-nums ${
            active ? "text-[#eab308]" : "text-[#ededed]"
          }`}
        >
          {clamped > 0 ? `+${clamped}` : clamped}
        </span>
      </div>
      <div className="relative flex h-2 w-full overflow-hidden rounded-[4px] bg-[#232325]">
        <div className="h-full w-1/2 overflow-hidden">
          <div
            className={`h-full w-full origin-right transition-transform duration-75 ${
              active ? "bg-[#eab308]" : "bg-[#ededed]/60"
            }`}
            style={{ transform: `scaleX(${leftScale})` }}
          />
        </div>
        <div className="w-px shrink-0 bg-[#ededed]/20" />
        <div className="h-full w-1/2 overflow-hidden">
          <div
            className={`h-full w-full origin-left transition-transform duration-75 ${
              active ? "bg-[#eab308]" : "bg-[#ededed]/60"
            }`}
            style={{ transform: `scaleX(${rightScale})` }}
          />
        </div>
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
    <div className="rounded-xl border border-[#ededed]/[0.08] bg-[#141415] px-4 py-3">
      <dt className="text-xs text-[#85858b]">{label}</dt>
      <dd
        className={`mt-1 break-all text-xs font-medium ${
          highlight ? "text-[#4cc38a]" : "text-[#ededed]"
        } ${mono ? "font-mono" : ""}`}
      >
        {value}
      </dd>
    </div>
  );
}
