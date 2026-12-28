export const FTMS_SERVICE = 0x1826;
export const CHAR_FTMS_INDOOR_BIKE_DATA = 0x2ad2;
export const CHAR_FTMS_CONTROL_POINT = 0x2ad9;
export const CHAR_FTMS_MACHINE_STATUS = 0x2ada;
export const CHAR_FTMS_SUPPORTED_RESISTANCE_RANGE = 0x2ad6;
export const CHAR_FTMS_SUPPORTED_POWER_RANGE = 0x2ad8;

export const FTMS_CONTROL_OPCODES = {
  REQUEST_CONTROL: 0x00,
  RESET: 0x01,
  SET_TARGET_INCLINATION: 0x03,
  SET_TARGET_RESISTANCE_LEVEL: 0x04,
  SET_TARGET_POWER: 0x05,
  START_OR_RESUME: 0x07,
  STOP_OR_PAUSE: 0x08,
  SET_INDOOR_BIKE_SIMULATION: 0x11,
} as const;

export const FTMS_CONTROL_OPCODE_LABELS: Record<number, string> = {
  0x00: "Request Control",
  0x01: "Reset",
  0x03: "Set Target Inclination",
  0x04: "Set Target Resistance Level",
  0x05: "Set Target Power",
  0x07: "Start or Resume",
  0x08: "Stop or Pause",
  0x11: "Set Indoor Bike Simulation",
};

export const FTMS_CONTROL_RESULT_CODES: Record<number, string> = {
  0x01: "Success",
  0x02: "Op Code Not Supported",
  0x03: "Invalid Parameter",
  0x04: "Operation Failed",
  0x05: "Control Not Permitted",
};

export const FTMS_DEFAULT_SIMULATION = {
  WIND_SPEED_MMS: 0,
  CRR_RAW: 40, // 0.0040
  CW_RAW: 51, // 0.51 kg/m
} as const;

export const TRAINER_PICKER_PRIORITY = [
  "rivo",
  "elite",
  "kickr",
  "wahoo",
  "tacx",
  "neo",
  "flux",
  "jetblack",
  "saris",
] as const;

export const ZWIFT_RIDE_SERVICE_FC82 = 0xfc82;
export const ZWIFT_RIDE_SERVICE_LEGACY = "00000001-19ca-4651-86e5-fa29dcdd09d1";
export const ZWIFT_RIDE_STEERING_SERVICE = "347b0001-7635-408b-8918-8ff3949ce592";
export const ZWIFT_RIDE_CHAR_ASYNC = "00000002-19ca-4651-86e5-fa29dcdd09d1";
export const ZWIFT_RIDE_CHAR_SYNC_RX = "00000003-19ca-4651-86e5-fa29dcdd09d1";
export const ZWIFT_RIDE_CHAR_SYNC_TX = "00000004-19ca-4651-86e5-fa29dcdd09d1";

export const ZWIFT_RIDE_HANDSHAKE = "RideOn";

export const ZWIFT_RIDE_OPCODES = {
  IDLE_HEARTBEAT: 0x15,
  BATTERY_STATUS: 0x19,
  KEYPAD_STATUS: 0x23,
  SYSTEM_STATUS: 0xff,
} as const;

export interface ZwiftRideButtonDef {
  readonly id:
    | "LEFT"
    | "UP"
    | "RIGHT"
    | "DOWN"
    | "A"
    | "B"
    | "Y"
    | "Z"
    | "SHFT_UP_L"
    | "SHFT_DN_L"
    | "POWERUP_L"
    | "ONOFF_L"
    | "SHFT_UP_R"
    | "SHFT_DN_R"
    | "POWERUP_R"
    | "ONOFF_R";
  readonly label: string;
  readonly mask: number;
  readonly side: "left" | "right";
}

/**
 * Hardware-verified 16-button Active-Low bitmask from ble-bike-lab (Elite Rivo + Zwift Ride).
 * Bit = 0 means pressed, bit = 1 means released.
 */
export const ZWIFT_RIDE_BUTTONS: readonly ZwiftRideButtonDef[] = [
  { id: "LEFT", label: "Steuerkreuz ◀", mask: 0x00001, side: "left" },
  { id: "UP", label: "Steuerkreuz ▲", mask: 0x00002, side: "left" },
  { id: "RIGHT", label: "Steuerkreuz ▶", mask: 0x00004, side: "left" },
  { id: "DOWN", label: "Steuerkreuz ▼", mask: 0x00008, side: "left" },
  { id: "A", label: "Taste A", mask: 0x00010, side: "right" },
  { id: "B", label: "Taste B", mask: 0x00020, side: "right" },
  { id: "Y", label: "Taste Y", mask: 0x00040, side: "right" },
  { id: "Z", label: "Taste Z", mask: 0x00080, side: "right" },
  { id: "SHFT_UP_L", label: "Wippe ▲ (Links)", mask: 0x00100, side: "left" },
  { id: "SHFT_DN_L", label: "Wippe ▼ (Links)", mask: 0x00200, side: "left" },
  { id: "POWERUP_L", label: "PowerUp (Links)", mask: 0x00400, side: "left" },
  { id: "ONOFF_L", label: "Ein/Aus (Links)", mask: 0x00800, side: "left" },
  { id: "SHFT_UP_R", label: "Wippe ▲ (Rechts)", mask: 0x01000, side: "right" },
  { id: "SHFT_DN_R", label: "Wippe ▼ (Rechts)", mask: 0x02000, side: "right" },
  { id: "POWERUP_R", label: "PowerUp (Rechts)", mask: 0x04000, side: "right" },
  { id: "ONOFF_R", label: "Ein/Aus (Rechts)", mask: 0x08000, side: "right" },
] as const;

export const ZWIFT_RIDE_ALL_KNOWN_MASK = ZWIFT_RIDE_BUTTONS.reduce(
  (acc, btn) => (acc | btn.mask) >>> 0,
  0,
);

export const ANALOG_LEVER_HYSTERESIS = {
  ACTIVATE: 40,
  RELEASE: 20,
} as const;

export const SHORT_PRESS_MAX_MS = 800;

export const AUTO_CONNECT_TIMEOUT_MS = 3000;

export const BLE_HRS_SERVICE = 0x180d;
export const CHAR_HRS_MEASUREMENT = 0x2a37;

export const BLE_BATTERY_SERVICE = 0x180f;
export const CHAR_BATTERY_LEVEL = 0x2a19;

export const BLE_CYCLING_POWER_SERVICE = 0x1818;
export const BLE_DEVICE_INFO_SERVICE = 0x180a;
export const BLE_HID_SERVICE = 0x1812;
