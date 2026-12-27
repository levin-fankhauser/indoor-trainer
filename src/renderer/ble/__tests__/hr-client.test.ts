import { describe, expect, it } from "vitest";
import { parseHeartRateMeasurement } from "../hr-client";

describe("BLE HRS 0x2A37 parseHeartRateMeasurement", () => {
  it("parses uint8 heart rate when flag bit 0 is 0", () => {
    const view = new DataView(new Uint8Array([0x00, 147]).buffer);
    expect(parseHeartRateMeasurement(view)).toBe(147);
  });

  it("parses uint16 LE heart rate when flag bit 0 is 1", () => {
    const buf = new ArrayBuffer(3);
    const view = new DataView(buf);
    view.setUint8(0, 0x01);
    view.setUint16(1, 210, true);
    expect(parseHeartRateMeasurement(view)).toBe(210);
  });

  it("returns null on truncated packets", () => {
    expect(parseHeartRateMeasurement(new DataView(new ArrayBuffer(1)))).toBeNull();
    expect(
      parseHeartRateMeasurement(new DataView(new Uint8Array([0x01, 100]).buffer)),
    ).toBeNull();
  });
});
