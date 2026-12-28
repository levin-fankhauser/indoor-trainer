import {
  ACTION_LABELS,
  DEFAULT_GEAR_PROFILE,
  INPUT_LABELS,
} from "@shared/default-mappings";
import { AUTO_CONNECT_TIMEOUT_MS } from "@shared/protocol-constants";
import type {
  AppAction,
  AppSettings,
  BleDeviceInfo,
  BleSavedDevices,
  ControllerMappingRecord,
  DigitalButtonId,
  GearProfile,
  MappingContext,
  MenuAction,
  RideAction,
  RideInputId,
} from "@shared/types";
import { useAppStore } from "../store/app-store";
import { useBleStore, type BlePickerTarget } from "../store/ble-store";
import { audioCues } from "../engine/audio-cues";
import { InputMapper, type MappedActionEvent } from "../engine/input-mapper";
import { VirtualShifter } from "../engine/virtual-shifter";
import { FtmsClient } from "./ftms-client";
import { HeartRateClient } from "./hr-client";
import { ZwiftRideClient, type AnalogButtonReading } from "./zwift-ride-client";

const MENU_ACTION_SET = new Set<string>([
  "MENU_UP",
  "MENU_DOWN",
  "MENU_LEFT",
  "MENU_RIGHT",
  "MENU_SELECT",
  "MENU_BACK",
  "PAUSE_RESUME",
  "MENU_SCROLL_UP",
  "MENU_SCROLL_DOWN",
]);

/**
 * Always prefer Electron `select-bluetooth-device`'s canonical `deviceId` over
 * Chromium Web Bluetooth's opaque `device.id`, which does not match on reconnect.
 */
export function resolveCanonicalDeviceId(
  pickerDeviceId: string | null,
  webBluetoothDeviceId?: string | null,
): string | null {
  return pickerDeviceId ?? webBluetoothDeviceId ?? null;
}

export interface WorkoutActionResult {
  handled: boolean;
  feedbackLabel?: string;
}

class DeviceManager {
  private initialized = false;
  private unsubscribeDeviceList: (() => void) | null = null;
  private autoConnectTimer: number | null = null;
  private pendingAutoSelectId: string | null = null;
  private lastScannedZwiftIds: string[] = [];

  private currentTrainerDeviceId: string | null = null;
  private currentTrainerDeviceName: string | null = null;
  private currentRideDeviceId: string | null = null;
  private currentRideDeviceName: string | null = null;
  private currentHrDeviceId: string | null = null;
  private currentHrDeviceName: string | null = null;

  private menuHandler: ((action: MenuAction) => void) | null = null;
  private idleHudBackHandler: (() => void) | null = null;
  private workoutActionHandler: ((action: RideAction) => WorkoutActionResult) | null = null;
  private trainerDisconnectHandler: (() => void) | null = null;

  private readonly inputMapper: InputMapper;
  private readonly shifter: VirtualShifter;
  private readonly ftmsClient: FtmsClient;
  private readonly rideClient: ZwiftRideClient;
  private readonly hrClient: HeartRateClient;

  constructor() {
    this.shifter = new VirtualShifter(DEFAULT_GEAR_PROFILE, 250);

    this.inputMapper = new InputMapper({
      onAction: (event) => this.handleMappedAction(event),
    });

    this.ftmsClient = new FtmsClient({
      onLog: (level, message) => useBleStore.getState().appendLog(level, message),
      onStatus: (status) => {
        const ble = useBleStore.getState();
        if (status.state === "connected") {
          const deviceId = resolveCanonicalDeviceId(
            this.currentTrainerDeviceId,
            status.deviceId,
          );
          const deviceName =
            status.deviceName || this.currentTrainerDeviceName || "FTMS-Trainer";
          this.currentTrainerDeviceId = deviceId;
          this.currentTrainerDeviceName = deviceName;
          ble.setTrainerSlot({
            status: "connected",
            deviceId,
            deviceName,
            error: null,
          });
          if (deviceId) {
            void this.saveBleSettings((prev) => ({
              ...prev,
              trainer: { deviceId, deviceName },
            }));
          }
        } else if (status.state === "scanning" || status.state === "connecting") {
          ble.setTrainerSlot({
            status: status.state,
            deviceName: status.deviceName ?? ble.trainer.deviceName,
            error: null,
          });
        } else {
          const wasConnected = this.currentTrainerDeviceId !== null;
          this.currentTrainerDeviceId = null;
          this.currentTrainerDeviceName = null;
          ble.setTrainerSlot({
            status: status.state === "error" ? "error" : "disconnected",
            deviceId: null,
            deviceName: null,
            error: status.state === "error" ? status.message : null,
          });
          ble.resetTrainerMetrics();
          if (wasConnected) {
            this.trainerDisconnectHandler?.();
          }
        }
      },
      onCapabilities: (capabilities) => {
        useBleStore.getState().setCapabilities(capabilities);
      },
      onMetrics: (metrics) => {
        useBleStore.getState().setTrainerMetrics(metrics);
      },
    });

    this.rideClient = new ZwiftRideClient({
      onLog: (level, message) => useBleStore.getState().appendLog(level, message),
      onStatus: (status) => {
        const ble = useBleStore.getState();
        if (status.state === "connected") {
          const deviceId = resolveCanonicalDeviceId(
            this.currentRideDeviceId,
            status.deviceId,
          );
          const deviceName =
            status.deviceName || this.currentRideDeviceName || "Zwift Ride";
          this.currentRideDeviceId = deviceId;
          this.currentRideDeviceName = deviceName;
          ble.setRideSlot({
            status: "connected",
            deviceId,
            deviceName,
            error: null,
          });

          const savedRide = useAppStore.getState().settings?.ble.zwiftRide;
          if (deviceId && savedRide?.masterId && deviceId === savedRide.masterId) {
            ble.setRideMeta({
              rideRole: "master",
              slaveBanner: { visible: false, switchCandidateId: null },
            });
          } else if (deviceId && savedRide?.slaveId && deviceId === savedRide.slaveId) {
            ble.setRideMeta({
              rideRole: "slave",
            });
          }
        } else if (status.state === "scanning" || status.state === "connecting") {
          ble.setRideSlot({
            status: status.state,
            deviceName: status.deviceName ?? ble.ride.deviceName,
            error: null,
          });
        } else {
          this.currentRideDeviceId = null;
          this.currentRideDeviceName = null;
          this.inputMapper.reset();
          ble.setLearnTarget(null);
          ble.setRideSlot({
            status: status.state === "error" ? "error" : "disconnected",
            deviceId: null,
            deviceName: null,
            error: status.state === "error" ? status.message : null,
          });
          ble.resetRideState();
        }
      },
      onHandshake: (ok) => {
        useBleStore.getState().setRideMeta({ rideHandshake: ok });
      },
      onBattery: (pct) => {
        useBleStore.getState().setRideMeta({ rideBatteryPct: pct });
      },
      onIdle: (count) => {
        useBleStore.getState().setRideMeta({ rideIdleCount: count });
      },
      onFirmwareLock: (locked) => {
        useBleStore.getState().setRideMeta({ rideFirmwareLocked: locked });
      },
      onRole: (role) => {
        const ble = useBleStore.getState();
        const deviceId = this.currentRideDeviceId;

        if (role === "master") {
          ble.setRideMeta({
            rideRole: "master",
            slaveBanner: { visible: false, switchCandidateId: null },
          });
          if (deviceId) {
            void this.saveBleSettings((prev) => ({
              ...prev,
              zwiftRide: {
                masterId: deviceId,
                slaveId:
                  prev.zwiftRide.slaveId === deviceId
                    ? null
                    : prev.zwiftRide.slaveId,
              },
            }));
          }
        } else {
          const savedMaster =
            useAppStore.getState().settings?.ble.zwiftRide.masterId ?? null;
          const candidateFromSaved =
            savedMaster && savedMaster !== deviceId ? savedMaster : null;
          const candidateFromScan =
            this.lastScannedZwiftIds.find((id) => id !== deviceId) ?? null;
          const switchCandidateId = candidateFromSaved ?? candidateFromScan;

          ble.setRideMeta({
            rideRole: "slave",
            slaveBanner: {
              visible: true,
              switchCandidateId,
            },
          });
          if (deviceId) {
            void this.saveBleSettings((prev) => ({
              ...prev,
              zwiftRide: {
                masterId:
                  prev.zwiftRide.masterId === deviceId
                    ? null
                    : prev.zwiftRide.masterId,
                slaveId: deviceId,
              },
            }));
          }
        }
      },
      onState: (state) => {
        let analogLeft = 0;
        let analogRight = 0;
        for (const a of state.analogButtons) {
          if (a.location === 0) analogLeft = a.analogValue ?? 0;
          if (a.location === 1) analogRight = a.analogValue ?? 0;
        }
        useBleStore.getState().setRideStateSnapshot({
          pressedIds: state.pressedIds,
          analogLeft,
          analogRight,
        });
        this.inputMapper.processRideState({
          pressedIds: state.pressedIds,
          analogButtons: state.analogButtons,
        });
      },
    });

    this.hrClient = new HeartRateClient({
      onLog: (level, message) => useBleStore.getState().appendLog(level, message),
      onStatus: (status) => {
        const ble = useBleStore.getState();
        if (status.state === "connected") {
          const deviceId = resolveCanonicalDeviceId(
            this.currentHrDeviceId,
            status.deviceId,
          );
          const deviceName =
            status.deviceName || this.currentHrDeviceName || "Herzfrequenzsensor";
          this.currentHrDeviceId = deviceId;
          this.currentHrDeviceName = deviceName;
          ble.setHrSlot({
            status: "connected",
            deviceId,
            deviceName,
            error: null,
          });
          if (deviceId) {
            void this.saveBleSettings((prev) => ({
              ...prev,
              hr: { deviceId, deviceName },
            }));
          }
        } else if (status.state === "scanning" || status.state === "connecting") {
          ble.setHrSlot({
            status: status.state,
            deviceName: status.deviceName ?? ble.hr.deviceName,
            error: null,
          });
        } else {
          this.currentHrDeviceId = null;
          this.currentHrDeviceName = null;
          ble.setHrSlot({
            status: status.state === "error" ? "error" : "disconnected",
            deviceId: null,
            deviceName: null,
            error: status.state === "error" ? status.message : null,
          });
          ble.resetHrMetrics();
        }
      },
      onHeartRate: (bpm) => {
        useBleStore.getState().setHrsMeasurement(bpm);
      },
      onBattery: (pct) => {
        useBleStore.getState().setHrBattery(pct);
      },
    });
  }

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    if (typeof window !== "undefined" && window.bleBridge) {
      this.unsubscribeDeviceList = window.bleBridge.onDeviceList((devices) => {
        this.handleDeviceList(devices);
      });
    } else {
      useBleStore
        .getState()
        .appendLog("error", "[BLE] window.bleBridge nicht verfügbar.");
    }

    useBleStore.getState().setShifter(this.shifter.getState());

    if (typeof window !== "undefined") {
      const sim = {
        state: (
          pressedIds: DigitalButtonId[],
          analogButtons: AnalogButtonReading[] = [],
        ) => this.simulateRideState(pressedIds, analogButtons),
        press: async (buttonId: DigitalButtonId, holdMs = 80) => {
          this.simulateRideState([buttonId], []);
          await new Promise((r) => window.setTimeout(r, holdMs));
          this.simulateRideState([], []);
          await new Promise((r) => window.setTimeout(r, 80));
        },
        getContext: () => this.getInputContext(),
        setMockTrainerConnected: (connected: boolean) => {
          useBleStore.getState().setTrainerSlot({
            status: connected ? "connected" : "disconnected",
            deviceId: connected ? "mock-trainer" : null,
            deviceName: connected ? "Mock Trainer" : null,
            error: null,
          });
        },
        getState: () => {
          const app = useAppStore.getState();
          const ble = useBleStore.getState();
          const navFocusEl = document.querySelector<HTMLElement>(
            '[data-nav-focus="true"]',
          );
          const el = navFocusEl ?? (document.activeElement as HTMLElement | null);
          let activeElementInfo: Record<string, unknown> | null = null;
          if (el && el !== document.body) {
            const rect = el.getBoundingClientRect();
            const cs = window.getComputedStyle(el);
            const inViewport =
              rect.top >= 0 &&
              rect.bottom <= window.innerHeight &&
              rect.left >= 0 &&
              rect.right <= window.innerWidth;
            activeElementInfo = {
              tag: el.tagName,
              text: (el.textContent || el.getAttribute("aria-label") || "")
                .trim()
                .replace(/\s+/g, " ")
                .slice(0, 60),
              inViewport,
              outlineStyle: cs.outlineStyle,
              outlineWidth: cs.outlineWidth,
              outlineColor: cs.outlineColor,
              boxShadow: cs.boxShadow,
              hasFocusVisibleMatch: el.matches(":focus-visible"),
              hasControllerFocusAttr: el.getAttribute("data-nav-focus") === "true",
              isActiveParamOpt: el.getAttribute("data-active") === "true",
              insideDialog: Boolean(el.closest('[role="dialog"]')),
            };
          }
          return {
            activeView: app.activeView,
            navZone: app.navZone,
            context: this.getInputContext(),
            pauseOverlayOpen: ble.pauseOverlayOpen,
            hudCompact: ble.hudCompact,
            gradePercent: ble.shifter.gradePercent,
            gearIndex: ble.shifter.gearIndex,
            feedback: ble.lastActionFeedback,
            activeElementInfo,
            dialogOpen: Boolean(document.querySelector('[role="dialog"]')),
            dialogTitle:
              document.querySelector('[role="dialog"] h2')?.textContent?.trim() ??
              null,
          };
        },
      };
      (window as unknown as Record<string, unknown>).__zwiftSim = sim;
    }
  }

  dispose(): void {
    this.clearAutoConnectTimer();
    if (this.unsubscribeDeviceList) {
      this.unsubscribeDeviceList();
      this.unsubscribeDeviceList = null;
    }
    this.ftmsClient.disconnect();
    this.rideClient.disconnect();
    this.hrClient.disconnect();
    this.initialized = false;
  }

  syncSettings(
    settings: AppSettings | null,
    gearProfiles: GearProfile[],
    mappings: ControllerMappingRecord[],
  ): void {
    this.inputMapper.setMappings(mappings);

    const activeProfile =
      gearProfiles.find((p) => p.id === settings?.activeGearProfileId) ??
      gearProfiles[0] ??
      DEFAULT_GEAR_PROFILE;
    const nextShifter = this.shifter.setProfile(activeProfile);
    useBleStore.getState().setShifter(nextShifter);
  }

  setInputContext(context: MappingContext): void {
    this.inputMapper.setContext(context);
  }

  getInputContext(): MappingContext {
    return this.inputMapper.getContext();
  }

  simulateRideState(
    pressedIds: DigitalButtonId[],
    analogButtons: AnalogButtonReading[] = [],
  ): void {
    let analogLeft = 0;
    let analogRight = 0;
    for (const a of analogButtons) {
      if (a.location === 0) analogLeft = a.analogValue ?? 0;
      if (a.location === 1) analogRight = a.analogValue ?? 0;
    }
    useBleStore.getState().setRideStateSnapshot({
      pressedIds,
      analogLeft,
      analogRight,
    });
    this.inputMapper.processRideState({
      pressedIds,
      analogButtons,
    });
  }

  setMenuHandler(handler: ((action: MenuAction) => void) | null): void {
    this.menuHandler = handler;
  }

  setIdleHudBackHandler(handler: (() => void) | null): void {
    this.idleHudBackHandler = handler;
  }

  // --- BLE Connect / Disconnect ---

  connectTrainer(options?: { manual?: boolean }): void {
    if (this.ftmsClient.isConnected) {
      this.ftmsClient.disconnect();
      return;
    }
    const picker = useBleStore.getState().picker;
    if (picker.active) {
      if (picker.target === "trainer" && !options?.manual) {
        if (picker.autoConnecting) {
          this.revealPicker();
        } else {
          this.cancelPicker();
        }
        return;
      }
      this.cancelPicker();
    }

    const saved = useAppStore.getState().settings?.ble.trainer;
    const autoId = options?.manual ? null : (saved?.deviceId ?? null);
    this.beginScan(
      "trainer",
      "Smart-Trainer (FTMS) auswählen",
      autoId
        ? `Suche gespeicherten Trainer (${saved?.deviceName || autoId})…`
        : "Wähle deinen FTMS-Smart-Trainer aus der Liste.",
      autoId,
      "Gespeicherter Trainer nicht gefunden – bitte manuell auswählen.",
    );

    void this.ftmsClient.connect().catch((err) => {
      this.finishPicker();
      this.currentTrainerDeviceId = null;
      this.currentTrainerDeviceName = null;
      this.handleConnectError("trainer", "FTMS", err);
    });
  }

  connectRide(options?: { manual?: boolean; overrideAutoSelectId?: string }): void {
    if (this.rideClient.isConnected) {
      this.rideClient.disconnect();
      return;
    }
    const picker = useBleStore.getState().picker;
    if (picker.active) {
      if (
        picker.target === "ride" &&
        !options?.manual &&
        !options?.overrideAutoSelectId
      ) {
        if (picker.autoConnecting) {
          this.revealPicker();
        } else {
          this.cancelPicker();
        }
        return;
      }
      this.cancelPicker();
    }

    this.lastScannedZwiftIds = [];
    const savedMasterId =
      useAppStore.getState().settings?.ble.zwiftRide.masterId ?? null;
    const autoId = options?.manual
      ? null
      : (options?.overrideAutoSelectId ?? savedMasterId);

    this.beginScan(
      "ride",
      "Zwift Ride auswählen",
      autoId
        ? "Suche gespeicherten linken Master-Controller…"
        : "Drücke kurz Z zum Aufwecken und wähle den linken Zwift Ride (Master).",
      autoId,
      "Gespeicherter linker Controller nicht gefunden – du kannst unten auch den rechten als Fallback wählen.",
    );

    void this.rideClient.connect().catch((err) => {
      this.finishPicker();
      this.currentRideDeviceId = null;
      this.currentRideDeviceName = null;
      this.handleConnectError("ride", "Ride", err);
    });
  }

  /**
   * Must be invoked directly from a click handler so Chromium preserves
   * user-gesture activation across synchronous disconnect + requestDevice.
   */
  switchRideToMaster(): void {
    const candidateId = useBleStore.getState().slaveBanner.switchCandidateId;
    this.rideClient.disconnect();
    this.connectRide({ overrideAutoSelectId: candidateId ?? undefined });
  }

  connectHr(options?: { manual?: boolean }): void {
    if (this.hrClient.isConnected) {
      this.hrClient.disconnect();
      return;
    }
    const picker = useBleStore.getState().picker;
    if (picker.active) {
      if (picker.target === "hr" && !options?.manual) {
        if (picker.autoConnecting) {
          this.revealPicker();
        } else {
          this.cancelPicker();
        }
        return;
      }
      this.cancelPicker();
    }

    const saved = useAppStore.getState().settings?.ble.hr;
    const autoId = options?.manual ? null : (saved?.deviceId ?? null);
    this.beginScan(
      "hr",
      "Herzfrequenzsensor auswählen",
      autoId
        ? `Suche gespeicherten HR-Sensor (${saved?.deviceName || autoId})…`
        : "Wähle deinen BLE-Herzfrequenzgurt (Service 0x180D).",
      autoId,
      "Gespeicherter HR-Sensor nicht gefunden – bitte manuell auswählen.",
    );

    void this.hrClient.connect().catch((err) => {
      this.finishPicker();
      this.currentHrDeviceId = null;
      this.currentHrDeviceName = null;
      this.handleConnectError("hr", "HRS", err);
    });
  }

  disconnectTrainer(): void {
    this.ftmsClient.disconnect();
  }

  disconnectRide(): void {
    this.rideClient.disconnect();
  }

  disconnectHr(): void {
    this.hrClient.disconnect();
  }

  async forgetTrainer(): Promise<void> {
    await this.saveBleSettings((prev) => ({
      ...prev,
      trainer: { deviceId: null, deviceName: null },
    }));
  }

  async forgetRide(): Promise<void> {
    await this.saveBleSettings((prev) => ({
      ...prev,
      zwiftRide: { masterId: null, slaveId: null },
    }));
  }

  async forgetHr(): Promise<void> {
    await this.saveBleSettings((prev) => ({
      ...prev,
      hr: { deviceId: null, deviceName: null },
    }));
  }

  selectPickerDevice(deviceId: string): void {
    const picker = useBleStore.getState().picker;
    const matchedName =
      picker.devices.find((d) => d.deviceId === deviceId)?.deviceName?.trim() ||
      null;
    if (picker.target === "trainer") {
      this.currentTrainerDeviceId = deviceId;
      this.currentTrainerDeviceName = matchedName;
    }
    if (picker.target === "ride") {
      this.currentRideDeviceId = deviceId;
      this.currentRideDeviceName = matchedName;
    }
    if (picker.target === "hr") {
      this.currentHrDeviceId = deviceId;
      this.currentHrDeviceName = matchedName;
    }
    this.finishPicker();
    window.bleBridge?.selectDevice(deviceId);
  }

  revealPicker(): void {
    const picker = useBleStore.getState().picker;
    if (!picker.active) return;
    this.clearAutoConnectTimer();
    this.pendingAutoSelectId = null;
    useBleStore.getState().setPicker({
      visible: true,
      autoConnecting: false,
      hint: "Gerät manuell aus der Liste auswählen.",
    });
  }

  cancelPicker(): void {
    if (!useBleStore.getState().picker.active) return;
    this.finishPicker();
    window.bleBridge?.cancelSelection();
  }

  // --- Virtual Shifting & Trainer Controls ---

  shiftUp(): void {
    const prevGear = this.shifter.getState().gearIndex;
    const next = this.shifter.shiftUp();
    useBleStore.getState().setShifter(next);
    this.sendGradeIfConnected(next.gradePercent);
    if (next.gearIndex !== prevGear) {
      const settings = useAppStore.getState().settings;
      audioCues.playShiftClick(
        "up",
        settings?.audioEnabled ?? true,
        settings?.audioVolume ?? 80,
      );
    }
  }

  shiftDown(): void {
    const prevGear = this.shifter.getState().gearIndex;
    const next = this.shifter.shiftDown();
    useBleStore.getState().setShifter(next);
    this.sendGradeIfConnected(next.gradePercent);
    if (next.gearIndex !== prevGear) {
      const settings = useAppStore.getState().settings;
      audioCues.playShiftClick(
        "down",
        settings?.audioEnabled ?? true,
        settings?.audioVolume ?? 80,
      );
    }
  }

  setGearIndex(index: number): void {
    const next = this.shifter.setGearIndex(index);
    useBleStore.getState().setShifter(next);
    this.sendGradeIfConnected(next.gradePercent);
  }

  toggleSprintMacro(): void {
    const next = this.shifter.toggleSprintMacro();
    useBleStore.getState().setShifter(next);
    this.sendGradeIfConnected(next.gradePercent);
  }

  toggleMode(): void {
    const next = this.shifter.toggleMode();
    useBleStore.getState().setShifter(next);
    if (next.mode === "erg") {
      this.sendPowerIfConnected(next.ergTargetWatts);
    } else {
      this.sendGradeIfConnected(next.gradePercent);
    }
  }

  setMode(mode: "slope" | "erg"): void {
    const next = this.shifter.setMode(mode);
    useBleStore.getState().setShifter(next);
    if (mode === "erg") {
      this.sendPowerIfConnected(next.ergTargetWatts);
    } else {
      this.sendGradeIfConnected(next.gradePercent);
    }
  }

  adjustErgWatts(delta: number): void {
    const next = this.shifter.adjustErgWatts(delta);
    useBleStore.getState().setShifter(next);
    if (next.mode === "erg") {
      this.sendPowerIfConnected(next.ergTargetWatts);
    }
  }

  setErgWatts(watts: number): void {
    const next = this.shifter.setErgWatts(watts);
    useBleStore.getState().setShifter(next);
    this.sendPowerIfConnected(next.ergTargetWatts);
  }

  applyWorkoutErg(watts: number): void {
    const nextMode = this.shifter.setMode("erg");
    useBleStore.getState().setShifter(nextMode);
    const next = this.shifter.setErgWatts(watts);
    useBleStore.getState().setShifter(next);
    this.sendPowerIfConnected(next.ergTargetWatts);
  }

  applyWorkoutSlope(gradePercent: number, sprintActive?: boolean): void {
    const next = this.shifter.setSlopeGrade(gradePercent, sprintActive);
    useBleStore.getState().setShifter(next);
    this.sendGradeIfConnected(next.gradePercent);
  }

  setWorkoutActionHandler(
    handler: ((action: RideAction) => WorkoutActionResult) | null,
  ): void {
    this.workoutActionHandler = handler;
  }

  setTrainerDisconnectHandler(handler: (() => void) | null): void {
    this.trainerDisconnectHandler = handler;
  }

  // --- Learn Mode ---

  startLearn(context: MappingContext, action: AppAction): void {
    const ble = useBleStore.getState();
    ble.setLearnTarget({ context, action });
    ble.setLearnMessage(null);

    this.inputMapper.startLearn((inputId) => {
      void this.commitLearnedInput(context, action, inputId);
    });
  }

  cancelLearn(): void {
    this.inputMapper.cancelLearn();
    useBleStore.getState().setLearnTarget(null);
  }

  private async commitLearnedInput(
    context: MappingContext,
    action: AppAction,
    inputId: RideInputId,
  ): Promise<void> {
    const app = useAppStore.getState();
    const ble = useBleStore.getState();
    const contextMappings = app.mappings.filter((m) => m.context === context);

    const reassignedFrom: string[] = [];

    // Remove inputId from any other action in the same context
    const otherActions = new Map<AppAction, RideInputId[]>();
    for (const m of contextMappings) {
      if (m.action === action) continue;
      const list = otherActions.get(m.action) ?? [];
      list.push(m.inputId);
      otherActions.set(m.action, list);
    }

    for (const [otherAction, ids] of otherActions.entries()) {
      if (ids.includes(inputId)) {
        const filtered = ids.filter((id) => id !== inputId);
        await app.replaceActionMappings(context, otherAction, filtered);
        reassignedFrom.push(ACTION_LABELS[otherAction]);
      }
    }

    const currentForTarget = contextMappings
      .filter((m) => m.action === action)
      .map((m) => m.inputId);
    if (!currentForTarget.includes(inputId)) {
      await app.replaceActionMappings(context, action, [
        ...currentForTarget,
        inputId,
      ]);
    }

    ble.setLearnTarget(null);
    const suffix =
      reassignedFrom.length > 0
        ? ` (entfernt von: ${reassignedFrom.join(", ")})`
        : "";
    ble.setLearnMessage(
      `${INPUT_LABELS[inputId]} → ${ACTION_LABELS[action]}${suffix}`,
    );
  }

  // --- Internals ---

  private beginScan(
    target: BlePickerTarget,
    title: string,
    hint: string,
    autoSelectId: string | null,
    fallbackHint: string,
  ): void {
    this.clearAutoConnectTimer();
    this.pendingAutoSelectId = autoSelectId;

    useBleStore.getState().setPicker({
      active: true,
      visible: !autoSelectId,
      target,
      title,
      hint,
      devices: [],
      autoConnecting: Boolean(autoSelectId),
    });

    if (autoSelectId) {
      this.autoConnectTimer = window.setTimeout(() => {
        this.autoConnectTimer = null;
        const picker = useBleStore.getState().picker;
        if (this.pendingAutoSelectId && picker.active && picker.target === target) {
          this.pendingAutoSelectId = null;
          useBleStore.getState().setPicker({
            visible: true,
            autoConnecting: false,
            hint: fallbackHint,
          });
          useBleStore
            .getState()
            .appendLog(
              "warn",
              `[BLE] Gespeichertes Gerät (${autoSelectId}) nicht in ${AUTO_CONNECT_TIMEOUT_MS / 1000} s gefunden – manuelle Auswahl offen.`,
            );
        }
      }, AUTO_CONNECT_TIMEOUT_MS);
    }
  }

  private handleDeviceList(devices: BleDeviceInfo[]): void {
    const picker = useBleStore.getState().picker;
    if (!picker.active || !picker.target) return;

    if (picker.target === "ride") {
      this.lastScannedZwiftIds = devices
        .filter((d) => /zwift|sf2/i.test(d.deviceName || ""))
        .map((d) => d.deviceId);
    }

    if (this.pendingAutoSelectId) {
      const match = devices.find((d) => d.deviceId === this.pendingAutoSelectId);
      if (match) {
        const id = match.deviceId;
        const name = match.deviceName?.trim() || null;
        if (picker.target === "trainer") {
          this.currentTrainerDeviceId = id;
          this.currentTrainerDeviceName = name;
        }
        if (picker.target === "ride") {
          this.currentRideDeviceId = id;
          this.currentRideDeviceName = name;
        }
        if (picker.target === "hr") {
          this.currentHrDeviceId = id;
          this.currentHrDeviceName = name;
        }
        useBleStore
          .getState()
          .appendLog(
            "info",
            `[BLE] Auto-Connect auf ${name || picker.target} (${id})`,
          );
        this.finishPicker();
        window.bleBridge?.selectDevice(id);
        return;
      }
    }

    useBleStore.getState().setPicker({ devices });
  }

  private finishPicker(): void {
    this.clearAutoConnectTimer();
    this.pendingAutoSelectId = null;
    useBleStore.getState().resetPicker();
  }

  private clearAutoConnectTimer(): void {
    if (this.autoConnectTimer !== null) {
      window.clearTimeout(this.autoConnectTimer);
      this.autoConnectTimer = null;
    }
  }

  private handleConnectError(
    target: BlePickerTarget,
    tag: string,
    err: unknown,
  ): void {
    const ble = useBleStore.getState();
    const errorObj = err as { name?: string; message?: string };
    const isCancel = errorObj?.name === "NotFoundError";

    const slotUpdate = {
      status: isCancel ? ("disconnected" as const) : ("error" as const),
      deviceId: null,
      deviceName: null,
      error: isCancel ? null : errorObj?.message || String(err),
    };

    if (target === "trainer") ble.setTrainerSlot(slotUpdate);
    if (target === "ride") ble.setRideSlot(slotUpdate);
    if (target === "hr") ble.setHrSlot(slotUpdate);

    if (isCancel) {
      ble.appendLog("info", `[${tag}] Geräteauswahl abgebrochen.`);
    } else {
      ble.appendLog("error", `[${tag} Fehler] ${errorObj?.message || String(err)}`);
    }
  }

  private handleMappedAction(event: MappedActionEvent): void {
    const ble = useBleStore.getState();
    const inputLabel = INPUT_LABELS[event.inputId];

    if (event.context === "menu") {
      if (MENU_ACTION_SET.has(event.action) && this.menuHandler) {
        this.menuHandler(event.action as MenuAction);
      }
      ble.setLastActionFeedback({
        label: ACTION_LABELS[event.action],
        inputLabel,
        timestamp: Date.now(),
      });
      return;
    }

    // ride context — let active workout controller intercept workout actions first
    if (
      event.action !== "TOGGLE_HUD_MODE" &&
      event.action !== "TOGGLE_MUTE"
    ) {
      const result = this.workoutActionHandler?.(event.action as RideAction);
      if (result?.handled) {
        ble.setLastActionFeedback({
          label: result.feedbackLabel ?? ACTION_LABELS[event.action],
          inputLabel,
          timestamp: Date.now(),
        });
        return;
      }
    }

    switch (event.action) {
      case "GEAR_UP":
        this.shiftUp();
        break;
      case "GEAR_DOWN":
        this.shiftDown();
        break;
      case "SPRINT_MACRO_TOGGLE":
        this.toggleSprintMacro();
        break;
      case "ERG_OFFSET_UP":
        if (this.shifter.getState().mode !== "erg") {
          ble.setLastActionFeedback({
            label: "Im Slope-Modus (B für ERG)",
            inputLabel,
            timestamp: Date.now(),
          });
          return;
        }
        this.adjustErgWatts(5);
        break;
      case "ERG_OFFSET_DOWN":
        if (this.shifter.getState().mode !== "erg") {
          ble.setLastActionFeedback({
            label: "Im Slope-Modus (B für ERG)",
            inputLabel,
            timestamp: Date.now(),
          });
          return;
        }
        this.adjustErgWatts(-5);
        break;
      case "TOGGLE_ERG_SLOPE":
        this.toggleMode();
        break;
      case "TOGGLE_HUD_MODE":
        ble.toggleHudCompact();
        break;
      case "TOGGLE_MUTE": {
        const current = useAppStore.getState().settings?.audioEnabled ?? true;
        void useAppStore.getState().updateSettings({ audioEnabled: !current });
        break;
      }
      case "MARK_LAP":
        ble.incrementLapCount();
        break;
      case "PAUSE_RESUME":
        ble.setPauseOverlayOpen(true);
        break;
      case "PREV_INTERVAL":
        if (this.idleHudBackHandler) {
          this.idleHudBackHandler();
          ble.setLastActionFeedback({
            label: "Hauptmenü (Sidebar)",
            inputLabel,
            timestamp: Date.now(),
          });
          return;
        }
        ble.setLastActionFeedback({
          label: `${ACTION_LABELS[event.action]} (kein aktives Workout)`,
          inputLabel,
          timestamp: Date.now(),
        });
        return;
      case "SKIP_INTERVAL":
        ble.setLastActionFeedback({
          label: `${ACTION_LABELS[event.action]} (kein aktives Workout)`,
          inputLabel,
          timestamp: Date.now(),
        });
        return;
      default:
        break;
    }

    ble.setLastActionFeedback({
      label: ACTION_LABELS[event.action],
      inputLabel,
      timestamp: Date.now(),
    });
  }

  private sendGradeIfConnected(gradePercent: number): void {
    if (!this.ftmsClient.isConnected) return;
    void this.ftmsClient.setSimulationGrade(gradePercent).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      useBleStore.getState().appendLog("warn", `[FTMS] Grade fehlgeschlagen: ${msg}`);
    });
  }

  private sendPowerIfConnected(watts: number): void {
    if (!this.ftmsClient.isConnected) return;
    void this.ftmsClient.setTargetPower(watts).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      useBleStore.getState().appendLog("warn", `[FTMS] ERG fehlgeschlagen: ${msg}`);
    });
  }

  private async saveBleSettings(
    updater: (prev: BleSavedDevices) => BleSavedDevices,
  ): Promise<void> {
    const app = useAppStore.getState();
    const prev: BleSavedDevices = app.settings?.ble ?? {
      trainer: { deviceId: null, deviceName: null },
      zwiftRide: { masterId: null, slaveId: null },
      hr: { deviceId: null, deviceName: null },
    };
    const next = updater(prev);
    try {
      await app.updateSettings({ ble: next });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      useBleStore
        .getState()
        .appendLog("error", `[DB] BLE-Einstellungen speichern fehlgeschlagen: ${msg}`);
    }
  }
}

export const deviceManager = new DeviceManager();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    deviceManager.dispose();
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  });
}
