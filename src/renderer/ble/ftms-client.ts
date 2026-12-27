import {
  BLE_CYCLING_POWER_SERVICE,
  BLE_HRS_SERVICE,
  CHAR_FTMS_CONTROL_POINT,
  CHAR_FTMS_INDOOR_BIKE_DATA,
  CHAR_FTMS_MACHINE_STATUS,
  CHAR_FTMS_SUPPORTED_POWER_RANGE,
  CHAR_FTMS_SUPPORTED_RESISTANCE_RANGE,
  FTMS_CONTROL_OPCODE_LABELS,
  FTMS_CONTROL_OPCODES,
  FTMS_CONTROL_RESULT_CODES,
  FTMS_DEFAULT_SIMULATION,
  FTMS_SERVICE,
} from "@shared/protocol-constants";

export type BleConnectionState =
  | "disconnected"
  | "scanning"
  | "connecting"
  | "connected"
  | "error";

export type BleLogLevel = "info" | "warn" | "error" | "tx" | "rx";

export interface BleDeviceStatus {
  state: BleConnectionState;
  message: string;
  deviceId?: string;
  deviceName?: string;
}

export interface FtmsMetrics {
  speedKmh: number | null;
  cadenceRpm: number | null;
  resistanceLevel: number | null;
  powerWatts: number | null;
  heartRateBpm: number | null;
  torqueNm: number;
}

export interface FtmsRangeCapability {
  min: number;
  max: number;
  increment: number;
}

export interface FtmsCapabilities {
  resistanceRange: FtmsRangeCapability | null;
  powerRange: FtmsRangeCapability | null;
}

export interface FtmsControlAck {
  requestOpcode: number;
  resultCode: number;
  opcodeLabel: string;
  resultLabel: string;
  ok: boolean;
}

export interface FtmsQueueResult {
  coalesced: boolean;
}

export interface FtmsClientCallbacks {
  onMetrics?: (metrics: FtmsMetrics) => void;
  onStatus?: (status: BleDeviceStatus) => void;
  onLog?: (level: BleLogLevel, message: string) => void;
  onCapabilities?: (capabilities: FtmsCapabilities) => void;
  onControlAck?: (ack: FtmsControlAck) => void;
}

export function toHex(bufferOrView: ArrayBufferView | Uint8Array): string {
  const bytes =
    bufferOrView instanceof Uint8Array
      ? bufferOrView
      : new Uint8Array(
          bufferOrView.buffer,
          bufferOrView.byteOffset,
          bufferOrView.byteLength,
        );
  return Array.from(bytes, (b) =>
    b.toString(16).padStart(2, "0").toUpperCase(),
  ).join(" ");
}

/**
 * Parses FTMS Indoor Bike Data (0x2AD2) strictly following Little Endian flag order.
 */
export function parseIndoorBikeData(dataView: DataView): FtmsMetrics {
  const len = dataView.byteLength;
  if (len < 2) {
    return {
      speedKmh: null,
      cadenceRpm: null,
      resistanceLevel: null,
      powerWatts: null,
      heartRateBpm: null,
      torqueNm: 0,
    };
  }

  const flags = dataView.getUint16(0, true);
  let offset = 2;

  let speedKmh: number | null = null;
  let cadenceRpm: number | null = null;
  let resistanceLevel: number | null = null;
  let powerWatts: number | null = null;
  let heartRateBpm: number | null = null;

  // Bit 0: More Data (0 = Instantaneous Speed present, 1 = omitted)
  if ((flags & 0x0001) === 0 && offset + 2 <= len) {
    speedKmh = dataView.getUint16(offset, true) * 0.01;
    offset += 2;
  }
  // Bit 1: Average Speed present (skip 2 bytes)
  if ((flags & 0x0002) !== 0 && offset + 2 <= len) {
    offset += 2;
  }
  // Bit 2: Instantaneous Cadence present (uint16 * 0.5 RPM)
  if ((flags & 0x0004) !== 0 && offset + 2 <= len) {
    cadenceRpm = dataView.getUint16(offset, true) * 0.5;
    offset += 2;
  }
  // Bit 3: Average Cadence present (skip 2 bytes)
  if ((flags & 0x0008) !== 0 && offset + 2 <= len) {
    offset += 2;
  }
  // Bit 4: Total Distance present (uint24 = 3 bytes)
  if ((flags & 0x0010) !== 0 && offset + 3 <= len) {
    offset += 3;
  }
  // Bit 5: Resistance Level present (sint16)
  if ((flags & 0x0020) !== 0 && offset + 2 <= len) {
    resistanceLevel = dataView.getInt16(offset, true);
    offset += 2;
  }
  // Bit 6: Instantaneous Power present (sint16, 1 W)
  if ((flags & 0x0040) !== 0 && offset + 2 <= len) {
    powerWatts = dataView.getInt16(offset, true);
    offset += 2;
  }
  // Bit 7: Average Power present (skip 2 bytes)
  if ((flags & 0x0080) !== 0 && offset + 2 <= len) {
    offset += 2;
  }
  // Bit 8: Expended Energy present (Total uint16 + Hourly uint16 + Minute uint8 = 5 bytes)
  if ((flags & 0x0100) !== 0 && offset + 5 <= len) {
    offset += 5;
  }
  // Bit 9: Heart Rate present (uint8, BPM)
  if ((flags & 0x0200) !== 0 && offset + 1 <= len) {
    heartRateBpm = dataView.getUint8(offset);
  }

  const torqueNm =
    powerWatts !== null && cadenceRpm !== null && cadenceRpm > 0
      ? powerWatts / (2 * Math.PI * (cadenceRpm / 60))
      : 0;

  return {
    speedKmh,
    cadenceRpm,
    resistanceLevel,
    powerWatts,
    heartRateBpm,
    torqueNm,
  };
}

export function buildTargetPowerPayload(watts: number): Uint8Array {
  const clamped = Math.max(0, Math.min(2500, Math.round(Number(watts) || 0)));
  const buf = new ArrayBuffer(3);
  const view = new DataView(buf);
  view.setUint8(0, FTMS_CONTROL_OPCODES.SET_TARGET_POWER);
  view.setInt16(1, clamped, true);
  return new Uint8Array(buf);
}

export function buildResistanceLevelPayload(level: number): Uint8Array {
  const clamped = Math.max(0, Math.min(25, Number(level) || 0));
  const scaled = Math.round(clamped * 10);
  return new Uint8Array([
    FTMS_CONTROL_OPCODES.SET_TARGET_RESISTANCE_LEVEL,
    scaled,
  ]);
}

export function buildSimulationGradePayload(gradePercent: number): Uint8Array {
  const clampedGrade = Math.max(-20, Math.min(25, Number(gradePercent) || 0));
  const gradeRaw = Math.round(clampedGrade * 100);
  const buf = new ArrayBuffer(7);
  const view = new DataView(buf);
  view.setUint8(0, FTMS_CONTROL_OPCODES.SET_INDOOR_BIKE_SIMULATION);
  view.setInt16(1, FTMS_DEFAULT_SIMULATION.WIND_SPEED_MMS, true);
  view.setInt16(3, gradeRaw, true);
  view.setUint8(5, FTMS_DEFAULT_SIMULATION.CRR_RAW);
  view.setUint8(6, FTMS_DEFAULT_SIMULATION.CW_RAW);
  return new Uint8Array(buf);
}

export function parseControlPointResponse(
  dataView: DataView,
): FtmsControlAck | null {
  if (dataView.byteLength < 3 || dataView.getUint8(0) !== 0x80) {
    return null;
  }
  const requestOpcode = dataView.getUint8(1);
  const resultCode = dataView.getUint8(2);
  const opcodeLabel =
    FTMS_CONTROL_OPCODE_LABELS[requestOpcode] ??
    `0x${requestOpcode.toString(16).padStart(2, "0")}`;
  const resultLabel =
    FTMS_CONTROL_RESULT_CODES[resultCode] ??
    `Code 0x${resultCode.toString(16).padStart(2, "0")}`;
  return {
    requestOpcode,
    resultCode,
    opcodeLabel,
    resultLabel,
    ok: resultCode === 0x01,
  };
}

interface QueuedCommand {
  bytes: Uint8Array;
  label: string;
  coalesceKey?: string;
  resolve: (result: FtmsQueueResult) => void;
  reject: (err: unknown) => void;
}

/**
 * Serializes BLE GATT Control Point writes and coalesces queued target commands
 * so rapid virtual shifting only sends the latest pending command.
 */
export class FtmsControlQueue {
  private readonly executor: (bytes: Uint8Array, label: string) => Promise<void>;
  private readonly queue: QueuedCommand[] = [];
  private processing = false;

  constructor(executor: (bytes: Uint8Array, label: string) => Promise<void>) {
    this.executor = executor;
  }

  get pendingCount(): number {
    return this.queue.length;
  }

  get isBusy(): boolean {
    return this.processing;
  }

  enqueue(
    bytes: Uint8Array,
    label: string,
    options?: { coalesceKey?: string },
  ): Promise<FtmsQueueResult> {
    const coalesceKey = options?.coalesceKey;
    if (coalesceKey) {
      for (let i = this.queue.length - 1; i >= 0; i -= 1) {
        if (this.queue[i].coalesceKey === coalesceKey) {
          const [dropped] = this.queue.splice(i, 1);
          dropped.resolve({ coalesced: true });
        }
      }
    }

    return new Promise<FtmsQueueResult>((resolve, reject) => {
      this.queue.push({ bytes, label, coalesceKey, resolve, reject });
      void this.drain();
    });
  }

  clear(reason = "Trainer getrennt"): void {
    const pending = this.queue.splice(0, this.queue.length);
    const err = new Error(reason);
    for (const item of pending) {
      item.reject(err);
    }
  }

  private async drain(): Promise<void> {
    if (this.processing) return;
    this.processing = true;

    try {
      while (this.queue.length > 0) {
        const next = this.queue.shift()!;
        try {
          await this.executor(next.bytes, next.label);
          next.resolve({ coalesced: false });
        } catch (err) {
          next.reject(err);
        }
      }
    } finally {
      this.processing = false;
    }
  }
}

export class FtmsClient {
  private readonly onMetrics: (metrics: FtmsMetrics) => void;
  private readonly onStatus: (status: BleDeviceStatus) => void;
  private readonly onLog: (level: BleLogLevel, message: string) => void;
  private readonly onCapabilities: (capabilities: FtmsCapabilities) => void;
  private readonly onControlAck: (ack: FtmsControlAck) => void;

  private device: BluetoothDevice | null = null;
  private server: BluetoothRemoteGATTServer | null = null;
  private service: BluetoothRemoteGATTService | null = null;
  private bikeDataChar: BluetoothRemoteGATTCharacteristic | null = null;
  private controlPointChar: BluetoothRemoteGATTCharacteristic | null = null;
  private machineStatusChar: BluetoothRemoteGATTCharacteristic | null = null;

  private readonly controlQueue: FtmsControlQueue;
  private readonly onDisconnectedBound: () => void;
  private readonly onBikeDataBound: (event: Event) => void;
  private readonly onControlResponseBound: (event: Event) => void;
  private readonly onMachineStatusBound: (event: Event) => void;

  constructor(callbacks: FtmsClientCallbacks = {}) {
    this.onMetrics = callbacks.onMetrics ?? (() => {});
    this.onStatus = callbacks.onStatus ?? (() => {});
    this.onLog = callbacks.onLog ?? (() => {});
    this.onCapabilities = callbacks.onCapabilities ?? (() => {});
    this.onControlAck = callbacks.onControlAck ?? (() => {});

    this.controlQueue = new FtmsControlQueue((bytes, label) =>
      this.writeControlPoint(bytes, label),
    );

    this.onDisconnectedBound = () => this.handleDisconnected();
    this.onBikeDataBound = (event) => this.handleBikeData(event);
    this.onControlResponseBound = (event) => this.handleControlResponse(event);
    this.onMachineStatusBound = (event) => this.handleMachineStatus(event);
  }

  get isConnected(): boolean {
    return Boolean(this.device?.gatt?.connected);
  }

  get deviceId(): string | null {
    return this.device?.id ?? null;
  }

  get deviceName(): string | null {
    return this.device?.name ?? null;
  }

  async connect(): Promise<void> {
    if (!navigator.bluetooth) {
      throw new Error("Web Bluetooth ist in dieser Umgebung nicht verfügbar.");
    }

    this.emitStatus("scanning", "Suche nach FTMS-Trainer...");
    this.onLog("info", "[FTMS] Starte BLE-Gerätesuche...");

    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: [
        FTMS_SERVICE,
        BLE_CYCLING_POWER_SERVICE,
        BLE_HRS_SERVICE,
      ],
    });

    this.device = device;
    this.device.addEventListener(
      "gattserverdisconnected",
      this.onDisconnectedBound,
    );

    const deviceName = device.name || "Unbekannter Trainer";
    this.emitStatus(
      "connecting",
      `Verbinde mit ${deviceName}...`,
      device.id,
      deviceName,
    );
    this.onLog("info", `[FTMS] Verbinde GATT mit "${deviceName}"...`);

    if (!device.gatt) {
      this.disconnect();
      throw new Error(`Gerät "${deviceName}" stellt keinen GATT-Server bereit.`);
    }

    this.server = await device.gatt.connect();

    try {
      this.service = await this.server.getPrimaryService(FTMS_SERVICE);
    } catch {
      this.disconnect();
      throw new Error(
        `Das gewählte Gerät "${deviceName}" unterstützt keinen FTMS-Service (0x1826).`,
      );
    }

    await this.readCapabilities();

    this.bikeDataChar = await this.service.getCharacteristic(
      CHAR_FTMS_INDOOR_BIKE_DATA,
    );
    this.bikeDataChar.addEventListener(
      "characteristicvaluechanged",
      this.onBikeDataBound,
    );
    await this.bikeDataChar.startNotifications();
    this.onLog("info", "[FTMS] Indoor Bike Data (0x2AD2) abonniert.");

    try {
      this.machineStatusChar = await this.service.getCharacteristic(
        CHAR_FTMS_MACHINE_STATUS,
      );
      this.machineStatusChar.addEventListener(
        "characteristicvaluechanged",
        this.onMachineStatusBound,
      );
      await this.machineStatusChar.startNotifications();
      this.onLog("info", "[FTMS] Machine Status (0x2ADA) abonniert.");
    } catch {
      this.machineStatusChar = null;
    }

    this.controlPointChar = await this.service.getCharacteristic(
      CHAR_FTMS_CONTROL_POINT,
    );
    this.controlPointChar.addEventListener(
      "characteristicvaluechanged",
      this.onControlResponseBound,
    );
    await this.controlPointChar.startNotifications();
    this.onLog("info", "[FTMS] Control Point (0x2AD9) Indications aktiviert.");

    this.emitStatus(
      "connected",
      `Verbunden: ${deviceName}`,
      device.id,
      deviceName,
    );

    // Lifecycle opcodes must NOT be coalesced
    await this.controlQueue.enqueue(
      new Uint8Array([FTMS_CONTROL_OPCODES.REQUEST_CONTROL]),
      "Request Control (0x00)",
    );
    await this.controlQueue.enqueue(
      new Uint8Array([FTMS_CONTROL_OPCODES.START_OR_RESUME]),
      "Start / Resume (0x07)",
    );
  }

  private async readCapabilities(): Promise<void> {
    if (!this.service) return;
    const capabilities: FtmsCapabilities = {
      resistanceRange: null,
      powerRange: null,
    };

    try {
      const resChar = await this.service.getCharacteristic(
        CHAR_FTMS_SUPPORTED_RESISTANCE_RANGE,
      );
      const view = await resChar.readValue();
      if (view.byteLength >= 6) {
        capabilities.resistanceRange = {
          min: view.getInt16(0, true) * 0.1,
          max: view.getInt16(2, true) * 0.1,
          increment: view.getUint16(4, true) * 0.1,
        };
        this.onLog(
          "info",
          `[FTMS] Widerstandsbereich (0x2AD6): ${capabilities.resistanceRange.min.toFixed(1)}–${capabilities.resistanceRange.max.toFixed(1)} (Schritt ${capabilities.resistanceRange.increment.toFixed(1)})`,
        );
      }
    } catch {
      // Optional characteristic
    }

    try {
      const powChar = await this.service.getCharacteristic(
        CHAR_FTMS_SUPPORTED_POWER_RANGE,
      );
      const view = await powChar.readValue();
      if (view.byteLength >= 6) {
        capabilities.powerRange = {
          min: view.getInt16(0, true),
          max: view.getInt16(2, true),
          increment: view.getUint16(4, true),
        };
        this.onLog(
          "info",
          `[FTMS] Leistungsbereich (0x2AD8): ${capabilities.powerRange.min}–${capabilities.powerRange.max} W (Schritt ${capabilities.powerRange.increment} W)`,
        );
      }
    } catch {
      // Optional characteristic
    }

    this.onCapabilities(capabilities);
  }

  setTargetPower(watts: number): Promise<FtmsQueueResult> {
    const clamped = Math.max(0, Math.min(2500, Math.round(Number(watts) || 0)));
    return this.controlQueue.enqueue(
      buildTargetPowerPayload(clamped),
      `ERG Target Power: ${clamped} W`,
      { coalesceKey: "target" },
    );
  }

  setResistanceLevel(level: number): Promise<FtmsQueueResult> {
    const clamped = Math.max(0, Math.min(25, Number(level) || 0));
    return this.controlQueue.enqueue(
      buildResistanceLevelPayload(clamped),
      `Resistance Level: ${clamped.toFixed(1)}`,
      { coalesceKey: "target" },
    );
  }

  setSimulationGrade(gradePercent: number): Promise<FtmsQueueResult> {
    const clamped = Math.max(-20, Math.min(25, Number(gradePercent) || 0));
    return this.controlQueue.enqueue(
      buildSimulationGradePayload(clamped),
      `Simulation Grade: ${clamped.toFixed(1)} %`,
      { coalesceKey: "target" },
    );
  }

  private async writeControlPoint(
    bytes: Uint8Array,
    label: string,
  ): Promise<void> {
    if (!this.controlPointChar || !this.isConnected) {
      throw new Error("Trainer nicht verbunden.");
    }
    const payload = new Uint8Array(bytes);
    this.onLog("tx", `[FTMS TX] ${label} -> ${toHex(payload)}`);
    if (typeof this.controlPointChar.writeValueWithResponse === "function") {
      await this.controlPointChar.writeValueWithResponse(payload);
    } else if (typeof this.controlPointChar.writeValue === "function") {
      await this.controlPointChar.writeValue(payload);
    } else {
      throw new Error("FTMS Control Point unterstützt kein Write.");
    }
  }

  private handleBikeData(event: Event): void {
    const target = event.target as BluetoothRemoteGATTCharacteristic;
    if (!target.value) return;
    this.onMetrics(parseIndoorBikeData(target.value));
  }

  private handleControlResponse(event: Event): void {
    const target = event.target as BluetoothRemoteGATTCharacteristic;
    if (!target.value) return;
    const hex = toHex(target.value);
    const ack = parseControlPointResponse(target.value);
    if (ack) {
      this.onLog(
        ack.ok ? "info" : "warn",
        `[FTMS ACK] ${ack.opcodeLabel} -> ${ack.resultLabel} (${hex})`,
      );
      this.onControlAck(ack);
    } else {
      this.onLog("rx", `[FTMS Control RX] ${hex}`);
    }
  }

  private handleMachineStatus(event: Event): void {
    const target = event.target as BluetoothRemoteGATTCharacteristic;
    if (!target.value) return;
    this.onLog("rx", `[FTMS Status 0x2ADA] ${toHex(target.value)}`);
  }

  private handleDisconnected(): void {
    this.controlQueue.clear("Verbindung zum Trainer getrennt.");
    this.cleanupListeners();
    this.emitStatus("disconnected", "Verbindung getrennt");
    this.onLog("warn", "[FTMS] Verbindung zum Trainer getrennt.");
  }

  private cleanupListeners(): void {
    if (this.bikeDataChar) {
      this.bikeDataChar.removeEventListener(
        "characteristicvaluechanged",
        this.onBikeDataBound,
      );
      this.bikeDataChar = null;
    }
    if (this.controlPointChar) {
      this.controlPointChar.removeEventListener(
        "characteristicvaluechanged",
        this.onControlResponseBound,
      );
      this.controlPointChar = null;
    }
    if (this.machineStatusChar) {
      this.machineStatusChar.removeEventListener(
        "characteristicvaluechanged",
        this.onMachineStatusBound,
      );
      this.machineStatusChar = null;
    }
    if (this.device) {
      this.device.removeEventListener(
        "gattserverdisconnected",
        this.onDisconnectedBound,
      );
    }
    this.service = null;
    this.server = null;
  }

  /**
   * Synchronous disconnect preserves Chromium user-gesture activation
   * when immediately reconnecting in the same click handler.
   */
  disconnect(): void {
    const device = this.device;
    this.controlQueue.clear("Trainer getrennt.");
    this.cleanupListeners();
    this.device = null;
    if (device?.gatt?.connected) {
      device.gatt.disconnect();
    }
    this.emitStatus("disconnected", "Getrennt");
  }

  private emitStatus(
    state: BleConnectionState,
    message: string,
    deviceId?: string,
    deviceName?: string,
  ): void {
    this.onStatus({ state, message, deviceId, deviceName });
  }
}
