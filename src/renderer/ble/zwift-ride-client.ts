import {
  BLE_BATTERY_SERVICE,
  BLE_DEVICE_INFO_SERVICE,
  BLE_HID_SERVICE,
  CHAR_BATTERY_LEVEL,
  ZWIFT_RIDE_ALL_KNOWN_MASK,
  ZWIFT_RIDE_BUTTONS,
  ZWIFT_RIDE_CHAR_ASYNC,
  ZWIFT_RIDE_CHAR_SYNC_RX,
  ZWIFT_RIDE_CHAR_SYNC_TX,
  ZWIFT_RIDE_HANDSHAKE,
  ZWIFT_RIDE_OPCODES,
  ZWIFT_RIDE_SERVICE_FC82,
  ZWIFT_RIDE_SERVICE_LEGACY,
  ZWIFT_RIDE_STEERING_SERVICE,
} from "@shared/protocol-constants";
import type { DigitalButtonId } from "@shared/types";
import { toHex, type BleConnectionState, type BleDeviceStatus, type BleLogLevel } from "./ftms-client";

export type ZwiftRideRole = "master" | "slave";

export interface AnalogButtonReading {
  location: number | null;
  analogValue: number | null;
}

export interface ParsedRideKeyPadStatus {
  buttonMap: number | null;
  analogButtons: AnalogButtonReading[];
}

export interface ZwiftRideState {
  pressedIds: DigitalButtonId[];
  unknownBitsHex: string | null;
  buttonMapHex: string;
  analogButtons: AnalogButtonReading[];
  role: ZwiftRideRole | null;
  rawHex: string;
}

export interface ZwiftRideClientCallbacks {
  onState?: (state: ZwiftRideState) => void;
  onStatus?: (status: BleDeviceStatus) => void;
  onHandshake?: (ok: boolean) => void;
  onIdle?: (count: number) => void;
  onBattery?: (pct: number) => void;
  onRole?: (role: ZwiftRideRole) => void;
  onFirmwareLock?: (locked: boolean) => void;
  onLog?: (level: BleLogLevel, message: string) => void;
}

function readVarint(
  bytes: Uint8Array,
  startOffset: number,
): { value: bigint; nextOffset: number } {
  let result = 0n;
  let shift = 0n;
  let offset = startOffset;

  while (offset < bytes.length) {
    const byte = BigInt(bytes[offset]);
    offset += 1;
    result |= (byte & 0x7fn) << shift;
    if ((byte & 0x80n) === 0n) {
      return { value: result, nextOffset: offset };
    }
    shift += 7n;
    if (shift > 63n) {
      throw new Error("Varint überschreitet 64 Bit");
    }
  }

  throw new Error("Unerwartetes Ende im Varint");
}

function skipField(bytes: Uint8Array, offset: number, wireType: number): number {
  if (wireType === 0) {
    return readVarint(bytes, offset).nextOffset;
  }
  if (wireType === 1) {
    return Math.min(bytes.length, offset + 8);
  }
  if (wireType === 2) {
    const lenInfo = readVarint(bytes, offset);
    const len = Number(lenInfo.value);
    return Math.min(bytes.length, lenInfo.nextOffset + len);
  }
  if (wireType === 5) {
    return Math.min(bytes.length, offset + 4);
  }
  return bytes.length;
}

export function decodeZigZag32(unsignedVal: bigint): number {
  const n = Number(unsignedVal & 0xffffffffn) >>> 0;
  return (n >>> 1) ^ -(n & 1);
}

function parseAnalogKeyPress(bytes: Uint8Array): AnalogButtonReading {
  let offset = 0;
  let location: number | null = null;
  let analogValue: number | null = null;

  while (offset < bytes.length) {
    const tag = readVarint(bytes, offset);
    offset = tag.nextOffset;
    const fieldNumber = Number(tag.value >> 3n);
    const wireType = Number(tag.value & 0x7n);

    if (fieldNumber === 1 && wireType === 0) {
      const val = readVarint(bytes, offset);
      offset = val.nextOffset;
      location = Number(val.value);
    } else if (fieldNumber === 2 && wireType === 0) {
      const val = readVarint(bytes, offset);
      offset = val.nextOffset;
      analogValue = decodeZigZag32(val.value);
    } else {
      offset = skipField(bytes, offset, wireType);
    }
  }

  return { location, analogValue };
}

function parseAnalogKeyGroup(bytes: Uint8Array): AnalogButtonReading[] {
  const items: AnalogButtonReading[] = [];
  let offset = 0;

  while (offset < bytes.length) {
    const tag = readVarint(bytes, offset);
    offset = tag.nextOffset;
    const fieldNumber = Number(tag.value >> 3n);
    const wireType = Number(tag.value & 0x7n);

    if (fieldNumber === 1 && wireType === 2) {
      const lenInfo = readVarint(bytes, offset);
      const len = Number(lenInfo.value);
      const sliceEnd = Math.min(bytes.length, lenInfo.nextOffset + len);
      items.push(parseAnalogKeyPress(bytes.subarray(lenInfo.nextOffset, sliceEnd)));
      offset = sliceEnd;
    } else {
      offset = skipField(bytes, offset, wireType);
    }
  }

  return items;
}

/**
 * Decodes Zwift Ride 0x23 payload (without leading opcode byte).
 * Primary hardware format sends analog levers as repeated Field 3 (0x1A);
 * Field 2 (0x12, RideAnalogKeyGroup) is kept as fallback.
 */
export function parseRideKeyPadStatus(
  payloadBytes: Uint8Array,
): ParsedRideKeyPadStatus {
  let offset = 0;
  let buttonMap: number | null = null;
  let analogButtons: AnalogButtonReading[] = [];

  while (offset < payloadBytes.length) {
    const tag = readVarint(payloadBytes, offset);
    offset = tag.nextOffset;
    const fieldNumber = Number(tag.value >> 3n);
    const wireType = Number(tag.value & 0x7n);

    if (fieldNumber === 1 && wireType === 0) {
      const val = readVarint(payloadBytes, offset);
      offset = val.nextOffset;
      buttonMap = Number(val.value & 0xffffffffn) >>> 0;
    } else if (fieldNumber === 2 && wireType === 2) {
      const lenInfo = readVarint(payloadBytes, offset);
      const len = Number(lenInfo.value);
      const sliceEnd = Math.min(payloadBytes.length, lenInfo.nextOffset + len);
      analogButtons = analogButtons.concat(
        parseAnalogKeyGroup(payloadBytes.subarray(lenInfo.nextOffset, sliceEnd)),
      );
      offset = sliceEnd;
    } else if (fieldNumber === 3 && wireType === 2) {
      const lenInfo = readVarint(payloadBytes, offset);
      const len = Number(lenInfo.value);
      const sliceEnd = Math.min(payloadBytes.length, lenInfo.nextOffset + len);
      analogButtons.push(
        parseAnalogKeyPress(payloadBytes.subarray(lenInfo.nextOffset, sliceEnd)),
      );
      offset = sliceEnd;
    } else {
      offset = skipField(payloadBytes, offset, wireType);
    }
  }

  return { buttonMap, analogButtons };
}

/**
 * Active-Low 16-button decoding using the hardware-verified bitmask.
 */
export function decodePressedButtonIds(buttonMap: number): DigitalButtonId[] {
  return ZWIFT_RIDE_BUTTONS.filter((btn) => (buttonMap & btn.mask) === 0).map(
    (btn) => btn.id,
  );
}

/**
 * Decodes Zwift Ride 0x19 battery packet payload (Protobuf Field 2 varint 0..100).
 */
export function parseBatteryPacket(payloadBytes: Uint8Array): number | null {
  let offset = 0;

  while (offset < payloadBytes.length) {
    const tag = readVarint(payloadBytes, offset);
    offset = tag.nextOffset;
    const fieldNumber = Number(tag.value >> 3n);
    const wireType = Number(tag.value & 0x7n);

    if (fieldNumber === 2 && wireType === 0) {
      const val = readVarint(payloadBytes, offset);
      const pct = Number(val.value);
      return pct >= 0 && pct <= 100 ? pct : null;
    } else {
      offset = skipField(payloadBytes, offset, wireType);
    }
  }

  return null;
}

/**
 * Master (Left) exposes 4 analog channels (Loc 0..3) and proxies Right;
 * Slave (Right) exposes only 2 analog channels (Loc 0..1).
 */
export function detectControllerRole(
  analogButtons: AnalogButtonReading[],
): ZwiftRideRole | null {
  if (analogButtons.length >= 4) return "master";
  if (analogButtons.length >= 1 && analogButtons.length <= 2) return "slave";
  return null;
}

/**
 * Detects Zwift controller firmware session-lock packet (0xFF 0x05 0x00 ...),
 * after which the controller stops emitting 0x23 button/lever events.
 */
export function isFirmwareLockPacket(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 3 &&
    bytes[0] === ZWIFT_RIDE_OPCODES.SYSTEM_STATUS &&
    bytes[1] === 0x05 &&
    bytes[2] === 0x00
  );
}

export class ZwiftRideClient {
  private readonly onState: (state: ZwiftRideState) => void;
  private readonly onStatus: (status: BleDeviceStatus) => void;
  private readonly onHandshake: (ok: boolean) => void;
  private readonly onIdle: (count: number) => void;
  private readonly onBattery: (pct: number) => void;
  private readonly onRole: (role: ZwiftRideRole) => void;
  private readonly onFirmwareLock: (locked: boolean) => void;
  private readonly onLog: (level: BleLogLevel, message: string) => void;

  private device: BluetoothDevice | null = null;
  private server: BluetoothRemoteGATTServer | null = null;
  private service: BluetoothRemoteGATTService | null = null;
  private asyncChar: BluetoothRemoteGATTCharacteristic | null = null;
  private syncRxChar: BluetoothRemoteGATTCharacteristic | null = null;
  private syncTxChar: BluetoothRemoteGATTCharacteristic | null = null;
  private subscribedChars: BluetoothRemoteGATTCharacteristic[] = [];

  private idleCount = 0;
  private detectedRole: ZwiftRideRole | null = null;
  private baselineMap: number | null = null;
  private lastBatteryPct: number | null = null;
  private firmwareLocked = false;

  private readonly onDisconnectedBound: () => void;
  private readonly onNotificationBound: (event: Event) => void;

  constructor(callbacks: ZwiftRideClientCallbacks = {}) {
    this.onState = callbacks.onState ?? (() => {});
    this.onStatus = callbacks.onStatus ?? (() => {});
    this.onHandshake = callbacks.onHandshake ?? (() => {});
    this.onIdle = callbacks.onIdle ?? (() => {});
    this.onBattery = callbacks.onBattery ?? (() => {});
    this.onRole = callbacks.onRole ?? (() => {});
    this.onFirmwareLock = callbacks.onFirmwareLock ?? (() => {});
    this.onLog = callbacks.onLog ?? (() => {});

    this.onDisconnectedBound = () => this.handleDisconnected();
    this.onNotificationBound = (event) => this.handleNotification(event);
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

    this.idleCount = 0;
    this.detectedRole = null;
    this.baselineMap = null;
    this.lastBatteryPct = null;
    this.firmwareLocked = false;
    this.onFirmwareLock(false);
    this.subscribedChars = [];

    this.emitStatus("scanning", "Suche nach Zwift Ride...");
    this.onLog(
      "info",
      "[Ride] Starte BLE-Gerätesuche (vorher Z-Taste zum Aufwecken drücken)...",
    );

    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: [
        ZWIFT_RIDE_SERVICE_FC82,
        ZWIFT_RIDE_SERVICE_LEGACY,
        ZWIFT_RIDE_STEERING_SERVICE,
        BLE_BATTERY_SERVICE,
        BLE_DEVICE_INFO_SERVICE,
        BLE_HID_SERVICE,
      ],
    });

    this.device = device;
    this.device.addEventListener(
      "gattserverdisconnected",
      this.onDisconnectedBound,
    );

    const deviceName = device.name || "Zwift Ride";
    this.emitStatus(
      "connecting",
      `Verbinde mit ${deviceName}...`,
      device.id,
      deviceName,
    );
    this.onLog("info", `[Ride] Verbinde GATT mit "${deviceName}"...`);

    if (!device.gatt) {
      this.disconnect();
      throw new Error(`Gerät "${deviceName}" stellt keinen GATT-Server bereit.`);
    }

    this.server = await device.gatt.connect();

    let usedServiceLabel = "";
    try {
      this.service = await this.server.getPrimaryService(ZWIFT_RIDE_SERVICE_FC82);
      usedServiceLabel = "0xFC82";
    } catch {
      try {
        this.service = await this.server.getPrimaryService(
          ZWIFT_RIDE_SERVICE_LEGACY,
        );
        usedServiceLabel = ZWIFT_RIDE_SERVICE_LEGACY;
      } catch {
        this.disconnect();
        throw new Error(
          `Das Gerät "${deviceName}" unterstützt weder Service 0xFC82 noch den Zwift-Legacy-Service.`,
        );
      }
    }

    this.onLog("info", `[Ride] Primärservice gewählt: ${usedServiceLabel}`);
    const chars = await this.service.getCharacteristics();

    this.asyncChar =
      chars.find((c) => c.uuid.toLowerCase() === ZWIFT_RIDE_CHAR_ASYNC) ??
      chars.find((c) => c.properties.notify && !c.properties.indicate) ??
      chars.find((c) => c.properties.notify) ??
      null;

    this.syncRxChar =
      chars.find((c) => c.uuid.toLowerCase() === ZWIFT_RIDE_CHAR_SYNC_RX) ??
      chars.find(
        (c) => c.properties.write || c.properties.writeWithoutResponse,
      ) ??
      null;

    this.syncTxChar =
      chars.find((c) => c.uuid.toLowerCase() === ZWIFT_RIDE_CHAR_SYNC_TX) ??
      chars.find(
        (c) =>
          c !== this.asyncChar && (c.properties.indicate || c.properties.notify),
      ) ??
      null;

    if (!this.asyncChar || !this.syncRxChar) {
      this.disconnect();
      throw new Error(
        "Erforderliche Zwift-Ride-Characteristics (Notify / Write) nicht gefunden.",
      );
    }

    this.asyncChar.addEventListener(
      "characteristicvaluechanged",
      this.onNotificationBound,
    );
    await this.asyncChar.startNotifications();
    this.subscribedChars.push(this.asyncChar);

    if (this.syncTxChar) {
      this.syncTxChar.addEventListener(
        "characteristicvaluechanged",
        this.onNotificationBound,
      );
      await this.syncTxChar.startNotifications();
      this.subscribedChars.push(this.syncTxChar);
    }

    await this.sendHandshake();
    await this.readBatteryLevel();

    this.emitStatus(
      "connected",
      `Verbunden: ${deviceName}`,
      device.id,
      deviceName,
    );
  }

  private async sendHandshake(): Promise<void> {
    if (!this.syncRxChar) return;
    const payload = new TextEncoder().encode(ZWIFT_RIDE_HANDSHAKE);
    this.onLog("tx", `[Ride TX] Handshake "${ZWIFT_RIDE_HANDSHAKE}" -> ${toHex(payload)}`);

    const props = this.syncRxChar.properties;
    if (
      props.writeWithoutResponse &&
      !props.write &&
      typeof this.syncRxChar.writeValueWithoutResponse === "function"
    ) {
      await this.syncRxChar.writeValueWithoutResponse(payload);
    } else if (typeof this.syncRxChar.writeValueWithResponse === "function") {
      try {
        await this.syncRxChar.writeValueWithResponse(payload);
      } catch (err) {
        if (typeof this.syncRxChar.writeValueWithoutResponse === "function") {
          await this.syncRxChar.writeValueWithoutResponse(payload);
        } else {
          throw err;
        }
      }
    } else if (typeof this.syncRxChar.writeValue === "function") {
      await this.syncRxChar.writeValue(payload);
    } else {
      throw new Error("Sync RX Characteristic unterstützt kein Write.");
    }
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
        this.lastBatteryPct = pct;
        this.onBattery(pct);
        this.onLog("info", `[Ride] Batteriestand (0x2A19): ${pct}%`);
      }
    } catch {
      // Optional characteristic
    }
  }

  private handleNotification(event: Event): void {
    const char = event.target as BluetoothRemoteGATTCharacteristic;
    const view = char?.value;
    if (!view) return;
    const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    if (bytes.length === 0) return;

    const rawHex = toHex(bytes);

    if (bytes.length >= 6) {
      const prefix = new TextDecoder().decode(bytes.subarray(0, 6));
      if (prefix === ZWIFT_RIDE_HANDSHAKE) {
        this.onHandshake(true);
        this.onLog("info", `[Ride RX] Handshake bestätigt ("RideOn") -> ${rawHex}`);
        return;
      }
    }

    const opcode = bytes[0];
    if (opcode === ZWIFT_RIDE_OPCODES.IDLE_HEARTBEAT) {
      this.idleCount += 1;
      this.onIdle(this.idleCount);
      return;
    }

    if (opcode === ZWIFT_RIDE_OPCODES.BATTERY_STATUS) {
      const pct = parseBatteryPacket(bytes.subarray(1));
      if (pct !== null) {
        if (pct !== this.lastBatteryPct) {
          this.lastBatteryPct = pct;
          this.onLog("info", `[Ride] Akku (0x19): ${pct}%`);
        }
        this.onBattery(pct);
      }
      return;
    }

    if (opcode === ZWIFT_RIDE_OPCODES.KEYPAD_STATUS) {
      this.handleKeyPadPacket(bytes.subarray(1), rawHex);
      return;
    }

    if (isFirmwareLockPacket(bytes)) {
      this.firmwareLocked = true;
      this.onFirmwareLock(true);
      this.onLog(
        "warn",
        `[Ride RX 0xFF] Firmware-Sperre empfangen (${rawHex}) — Controller hat Tasten-Stream beendet.`,
      );
      return;
    }

    this.onLog(
      "rx",
      `[Ride RX 0x${opcode.toString(16).padStart(2, "0").toUpperCase()}] ${rawHex}`,
    );
  }

  private handleKeyPadPacket(payloadBytes: Uint8Array, rawHex: string): void {
    try {
      const { buttonMap, analogButtons } = parseRideKeyPadStatus(payloadBytes);

      if (this.firmwareLocked) {
        this.firmwareLocked = false;
        this.onFirmwareLock(false);
      }

      if (this.detectedRole === null) {
        const detected = detectControllerRole(analogButtons);
        if (detected) {
          this.detectedRole = detected;
          this.onLog(
            "info",
            detected === "master"
              ? `[Ride] Rolle erkannt: Links (Master, ${analogButtons.length} Analog-Kanäle)`
              : `[Ride] Rolle erkannt: Rechts (Slave, ${analogButtons.length} Analog-Kanäle)`,
          );
          this.onRole(detected);
        }
      }

      if (buttonMap === null) {
        if (analogButtons.length > 0) {
          this.onState({
            pressedIds: [],
            unknownBitsHex: null,
            buttonMapHex: "—",
            analogButtons,
            role: this.detectedRole,
            rawHex,
          });
        }
        return;
      }

      const pressedIds = decodePressedButtonIds(buttonMap);

      if (this.baselineMap === null) {
        this.baselineMap = pressedIds.length === 0 ? buttonMap >>> 0 : 0xffffffff;
      }

      const unknownBits =
        (this.baselineMap & ~buttonMap & ~ZWIFT_RIDE_ALL_KNOWN_MASK) >>> 0;
      const buttonMapHex = `0x${(buttonMap >>> 0).toString(16).padStart(8, "0").toUpperCase()}`;
      const unknownBitsHex =
        unknownBits !== 0
          ? `0x${unknownBits.toString(16).padStart(8, "0").toUpperCase()}`
          : null;

      this.onState({
        pressedIds,
        unknownBitsHex,
        buttonMapHex,
        analogButtons,
        role: this.detectedRole,
        rawHex,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.onLog("warn", `[Ride 0x23] Decode-Fehler (${message}): ${rawHex}`);
    }
  }

  private handleDisconnected(): void {
    this.cleanupListeners();
    this.detectedRole = null;
    this.firmwareLocked = false;
    this.onFirmwareLock(false);
    this.onHandshake(false);
    this.emitStatus("disconnected", "Verbindung getrennt");
    this.onLog("warn", "[Ride] Verbindung zum Zwift Ride getrennt.");
  }

  private cleanupListeners(): void {
    for (const ch of this.subscribedChars) {
      ch.removeEventListener(
        "characteristicvaluechanged",
        this.onNotificationBound,
      );
    }
    this.subscribedChars = [];
    this.asyncChar = null;
    this.syncTxChar = null;
    this.syncRxChar = null;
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
   * Synchronous disconnect keeps Chromium user-gesture activation intact
   * for the 1-click "Auf Links (Master) wechseln" button.
   */
  disconnect(): void {
    const device = this.device;
    this.cleanupListeners();
    this.device = null;
    this.detectedRole = null;
    this.firmwareLocked = false;
    this.onFirmwareLock(false);
    this.onHandshake(false);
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
