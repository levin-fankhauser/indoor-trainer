import { describe, expect, it } from "vitest";
import {
  decodePressedButtonIds,
  decodeZigZag32,
  detectControllerRole,
  isFirmwareLockPacket,
  parseBatteryPacket,
  parseRideKeyPadStatus,
} from "../zwift-ride-client";

describe("Zwift Ride protocol decoding", () => {
  it("decodes ZigZag sint32 values verified against hardware log", () => {
    expect(decodeZigZag32(0n)).toBe(0);
    // -100 encoded as varint C7 01 => (0x01 << 7) | 0x47 = 199
    expect(decodeZigZag32(199n)).toBe(-100);
    // +100 encoded as varint C8 01 => (0x01 << 7) | 0x48 = 200
    expect(decodeZigZag32(200n)).toBe(100);
    expect(decodeZigZag32(1n)).toBe(-1);
    expect(decodeZigZag32(2n)).toBe(1);
  });

  it("decodes Active-Low 16-button bitmask accurately", () => {
    // All released (bits 0..15 = 1)
    expect(decodePressedButtonIds(0x0000ffff)).toEqual([]);

    // Press SHFT_UP_L (0x00100) and A (0x00010) and ONOFF_R (0x08000)
    const pressedMap = 0x0000ffff & ~0x00100 & ~0x00010 & ~0x08000;
    const pressed = decodePressedButtonIds(pressedMap);
    expect(pressed).toContain("SHFT_UP_L");
    expect(pressed).toContain("A");
    expect(pressed).toContain("ONOFF_R");
    expect(pressed).toHaveLength(3);
  });

  it("parses Field 3 repeated RideAnalogKeyPress (primary hardware format)", () => {
    // Field 1 (buttonMap): 08 <varint FF FF 03 = 0xFFFF>
    // Field 3 (Loc 0 = -100): 1A 05 08 00 10 C7 01
    // Field 3 (Loc 1 = +100): 1A 05 08 01 10 C8 01
    // Field 3 (Loc 2 = 0):    1A 04 08 02 10 00
    // Field 3 (Loc 3 = 0):    1A 04 08 03 10 00
    const payload = new Uint8Array([
      0x08, 0xff, 0xff, 0x03,
      0x1a, 0x05, 0x08, 0x00, 0x10, 0xc7, 0x01,
      0x1a, 0x05, 0x08, 0x01, 0x10, 0xc8, 0x01,
      0x1a, 0x04, 0x08, 0x02, 0x10, 0x00,
      0x1a, 0x04, 0x08, 0x03, 0x10, 0x00,
    ]);

    const parsed = parseRideKeyPadStatus(payload);
    expect(parsed.buttonMap).toBe(0xffff);
    expect(parsed.analogButtons).toEqual([
      { location: 0, analogValue: -100 },
      { location: 1, analogValue: 100 },
      { location: 2, analogValue: 0 },
      { location: 3, analogValue: 0 },
    ]);
    expect(detectControllerRole(parsed.analogButtons)).toBe("master");
  });

  it("supports Field 2 RideAnalogKeyGroup as fallback", () => {
    // Field 2 wrapping two Field 1 RideAnalogKeyPress entries
    const press0 = [0x08, 0x00, 0x10, 0xc8, 0x01]; // Loc 0: +100
    const press1 = [0x08, 0x01, 0x10, 0x00]; // Loc 1: 0
    const groupContent = [0x0a, press0.length, ...press0, 0x0a, press1.length, ...press1];
    const payload = new Uint8Array([
      0x08, 0xef, 0xff, 0x03, // A pressed (0x00010 cleared)
      0x12, groupContent.length, ...groupContent,
    ]);

    const parsed = parseRideKeyPadStatus(payload);
    expect(decodePressedButtonIds(parsed.buttonMap!)).toEqual(["A"]);
    expect(parsed.analogButtons).toEqual([
      { location: 0, analogValue: 100 },
      { location: 1, analogValue: 0 },
    ]);
    expect(detectControllerRole(parsed.analogButtons)).toBe("slave");
  });

  it("parses 0x19 battery packet (Field 2 varint)", () => {
    // Field 2 = 85 => tag 0x10, value 0x55
    expect(parseBatteryPacket(new Uint8Array([0x10, 85]))).toBe(85);
    expect(parseBatteryPacket(new Uint8Array([0x10, 120]))).toBeNull();
  });

  it("detects 0xFF 0x05 0x00 firmware session-lock packets", () => {
    const capturedLock = new Uint8Array([
      0xff, 0x05, 0x00, 0xea, 0x05, 0x1f, 0x10, 0x01, 0x18, 0x84, 0x07, 0x20,
      0x08, 0x28, 0x09, 0x30, 0x0d, 0x42, 0x12, 0x08, 0x01, 0x10, 0x08, 0x1a,
      0x0c, 0x46, 0x31, 0x30, 0x37, 0x38, 0x32, 0x41, 0x45, 0x44, 0x35, 0x45,
      0x33,
    ]);
    expect(isFirmwareLockPacket(capturedLock)).toBe(true);
    expect(isFirmwareLockPacket(new Uint8Array([0xff, 0x05, 0x00]))).toBe(true);

    expect(isFirmwareLockPacket(new Uint8Array([0xff, 0x03, 0x00]))).toBe(false);
    expect(isFirmwareLockPacket(new Uint8Array([0xff, 0x04, 0x00]))).toBe(false);
    expect(isFirmwareLockPacket(new Uint8Array([0xff, 0x05]))).toBe(false);
    expect(isFirmwareLockPacket(new Uint8Array([0x23, 0x08, 0xff]))).toBe(false);
    expect(isFirmwareLockPacket(new Uint8Array([0x15]))).toBe(false);
  });
});
