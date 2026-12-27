import {
  BLE_BATTERY_SERVICE,
  BLE_HRS_SERVICE,
  CHAR_BATTERY_LEVEL,
  CHAR_HRS_MEASUREMENT,
} from "@shared/protocol-constants";
import type { BleConnectionState, BleDeviceStatus, BleLogLevel } from "./ftms-client";

export interface HeartRateClientCallbacks {
  onHeartRate?: (bpm: number) => void;
  onBattery?: (pct: number) => void;
  onStatus?: (status: BleDeviceStatus) => void;
  onLog?: (level: BleLogLevel, message: string) => void;
}

/**
 * Parses BLE Heart Rate Measurement (0x2A37).
 * Bit 0 of flags: 0 => uint8 BPM, 1 => uint16 LE BPM.
 */
export function parseHeartRateMeasurement(dataView: DataView): number | null {
  if (dataView.byteLength < 2) {
    return null;
  }
  const flags = dataView.getUint8(0);
  const isUint16 = (flags & 0x01) !== 0;

  if (isUint16) {
    if (dataView.byteLength < 3) return null;
    return dataView.getUint16(1, true);
  }
  return dataView.getUint8(1);
}

export class HeartRateClient {
  private readonly onHeartRate: (bpm: number) => void;
  private readonly onBattery: (pct: number) => void;
  private readonly onStatus: (status: BleDeviceStatus) => void;
  private readonly onLog: (level: BleLogLevel, message: string) => void;

  private device: BluetoothDevice | null = null;
  private server: BluetoothRemoteGATTServer | null = null;
  private hrChar: BluetoothRemoteGATTCharacteristic | null = null;

  private readonly onDisconnectedBound: () => void;
  private readonly onMeasurementBound: (event: Event) => void;

  constructor(callbacks: HeartRateClientCallbacks = {}) {
    this.onHeartRate = callbacks.onHeartRate ?? (() => {});
    this.onBattery = callbacks.onBattery ?? (() => {});
    this.onStatus = callbacks.onStatus ?? (() => {});
    this.onLog = callbacks.onLog ?? (() => {});

    this.onDisconnectedBound = () => this.handleDisconnected();
    this.onMeasurementBound = (event) => this.handleMeasurement(event);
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

    this.emitStatus("scanning", "Suche nach Herzfrequenzsensor...");
    this.onLog("info", "[HRS] Starte BLE-Gerätesuche...");

    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: [BLE_HRS_SERVICE, BLE_BATTERY_SERVICE],
    });

    this.device = device;
    this.device.addEventListener(
      "gattserverdisconnected",
      this.onDisconnectedBound,
    );

    const deviceName = device.name || "Herzfrequenzsensor";
    this.emitStatus(
      "connecting",
      `Verbinde mit ${deviceName}...`,
      device.id,
      deviceName,
    );
    this.onLog("info", `[HRS] Verbinde GATT mit "${deviceName}"...`);

    if (!device.gatt) {
      this.disconnect();
      throw new Error(`Gerät "${deviceName}" stellt keinen GATT-Server bereit.`);
    }

    this.server = await device.gatt.connect();

    let service: BluetoothRemoteGATTService;
    try {
      service = await this.server.getPrimaryService(BLE_HRS_SERVICE);
    } catch {
      this.disconnect();
      throw new Error(
        `Das Gerät "${deviceName}" unterstützt keinen Herzfrequenz-Service (0x180D).`,
      );
    }

    this.hrChar = await service.getCharacteristic(CHAR_HRS_MEASUREMENT);
    this.hrChar.addEventListener(
      "characteristicvaluechanged",
      this.onMeasurementBound,
    );
    await this.hrChar.startNotifications();
    this.onLog("info", "[HRS] Heart Rate Measurement (0x2A37) abonniert.");

    await this.readBatteryLevel();

    this.emitStatus(
      "connected",
      `Verbunden: ${deviceName}`,
      device.id,
      deviceName,
    );
  }

  private async readBatteryLevel(): Promise<void> {
    if (!this.server) return;
    try {
      const batteryService =
        await this.server.getPrimaryService(BLE_BATTERY_SERVICE);
      const batteryChar =
        await batteryService.getCharacteristic(CHAR_BATTERY_LEVEL);
      const view = await batteryChar.readValue();
      if (view.byteLength >= 1) {
        const pct = view.getUint8(0);
        this.onBattery(pct);
        this.onLog("info", `[HRS] Batteriestand: ${pct}%`);
      }
    } catch {
      // Optional characteristic
    }
  }

  private handleMeasurement(event: Event): void {
    const target = event.target as BluetoothRemoteGATTCharacteristic;
    if (!target.value) return;
    const bpm = parseHeartRateMeasurement(target.value);
    if (bpm !== null) {
      this.onHeartRate(bpm);
    }
  }

  private handleDisconnected(): void {
    this.cleanupListeners();
    this.emitStatus("disconnected", "Verbindung getrennt");
    this.onLog("warn", "[HRS] Verbindung zum Herzfrequenzsensor getrennt.");
  }

  private cleanupListeners(): void {
    if (this.hrChar) {
      this.hrChar.removeEventListener(
        "characteristicvaluechanged",
        this.onMeasurementBound,
      );
      this.hrChar = null;
    }
    if (this.device) {
      this.device.removeEventListener(
        "gattserverdisconnected",
        this.onDisconnectedBound,
      );
    }
    this.server = null;
  }

  disconnect(): void {
    const device = this.device;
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
