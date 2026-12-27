import { describe, expect, it } from "vitest";
import {
  buildResistanceLevelPayload,
  buildSimulationGradePayload,
  buildTargetPowerPayload,
  FtmsControlQueue,
  parseControlPointResponse,
  parseIndoorBikeData,
} from "../ftms-client";

describe("FTMS 0x2AD2 parseIndoorBikeData", () => {
  it("parses speed, cadence, resistance, power, HR and calculates torque", () => {
    // Flags: Bit 0 = 0 (speed present), Bit 2 (cadence), Bit 5 (resistance),
    // Bit 6 (power), Bit 9 (heart rate)
    const flags = 0x0004 | 0x0020 | 0x0040 | 0x0200;
    const buf = new ArrayBuffer(2 + 2 + 2 + 2 + 2 + 1);
    const view = new DataView(buf);
    view.setUint16(0, flags, true);
    view.setUint16(2, 3250, true); // 32.50 km/h
    view.setUint16(4, 180, true); // 90.0 RPM
    view.setInt16(6, 45, true); // resistance
    view.setInt16(8, 300, true); // 300 W
    view.setUint8(10, 158); // 158 BPM

    const metrics = parseIndoorBikeData(view);
    expect(metrics.speedKmh).toBeCloseTo(32.5, 2);
    expect(metrics.cadenceRpm).toBeCloseTo(90, 2);
    expect(metrics.resistanceLevel).toBe(45);
    expect(metrics.powerWatts).toBe(300);
    expect(metrics.heartRateBpm).toBe(158);

    const expectedTorque = 300 / (2 * Math.PI * (90 / 60));
    expect(metrics.torqueNm).toBeCloseTo(expectedTorque, 4);
  });

  it("skips optional fields (avg speed, avg cadence, distance, avg power, energy)", () => {
    // Bit 0 = 1 (no speed), Bit 1 (2B), Bit 2 (cadence 2B), Bit 3 (2B),
    // Bit 4 (distance 3B), Bit 6 (power 2B), Bit 7 (2B), Bit 8 (energy 5B), Bit 9 (HR 1B)
    const flags =
      0x0001 | 0x0002 | 0x0004 | 0x0008 | 0x0010 | 0x0040 | 0x0080 | 0x0100 | 0x0200;
    const buf = new ArrayBuffer(2 + 2 + 2 + 2 + 3 + 2 + 2 + 5 + 1);
    const view = new DataView(buf);
    view.setUint16(0, flags, true);
    view.setUint16(4, 60, true); // 30.0 RPM
    view.setInt16(11, 450, true); // 450 W
    view.setUint8(20, 172); // 172 BPM

    const metrics = parseIndoorBikeData(view);
    expect(metrics.speedKmh).toBeNull();
    expect(metrics.cadenceRpm).toBe(30);
    expect(metrics.powerWatts).toBe(450);
    expect(metrics.heartRateBpm).toBe(172);
    expect(metrics.torqueNm).toBeCloseTo(450 / Math.PI, 3);
  });

  it("guards against zero cadence when calculating torque", () => {
    const buf = new ArrayBuffer(2 + 2 + 2);
    const view = new DataView(buf);
    view.setUint16(0, 0x0001 | 0x0004 | 0x0040, true);
    view.setUint16(2, 0, true);
    view.setInt16(4, 150, true);

    const metrics = parseIndoorBikeData(view);
    expect(metrics.torqueNm).toBe(0);
  });

  it("returns nulls for truncated buffers", () => {
    const view = new DataView(new ArrayBuffer(1));
    const metrics = parseIndoorBikeData(view);
    expect(metrics.powerWatts).toBeNull();
    expect(metrics.torqueNm).toBe(0);
  });
});

describe("FTMS Control Point payloads and ACK parsing", () => {
  it("builds target power payload (0x05, int16 LE, clamped)", () => {
    const payload = buildTargetPowerPayload(315.4);
    expect(payload[0]).toBe(0x05);
    expect(new DataView(payload.buffer).getInt16(1, true)).toBe(315);

    const clamped = buildTargetPowerPayload(9999);
    expect(new DataView(clamped.buffer).getInt16(1, true)).toBe(2500);
  });

  it("builds simulation grade payload (0x11, 7 bytes)", () => {
    const payload = buildSimulationGradePayload(8.5);
    expect(payload.length).toBe(7);
    const view = new DataView(payload.buffer);
    expect(view.getUint8(0)).toBe(0x11);
    expect(view.getInt16(1, true)).toBe(0);
    expect(view.getInt16(3, true)).toBe(850);
    expect(view.getUint8(5)).toBe(40);
    expect(view.getUint8(6)).toBe(51);
  });

  it("builds resistance level payload (0x04, 0.1 resolution)", () => {
    const payload = buildResistanceLevelPayload(12.3);
    expect(Array.from(payload)).toEqual([0x04, 123]);
  });

  it("parses 0x80 control point response", () => {
    const view = new DataView(new Uint8Array([0x80, 0x11, 0x01]).buffer);
    const ack = parseControlPointResponse(view);
    expect(ack).toEqual({
      requestOpcode: 0x11,
      resultCode: 0x01,
      opcodeLabel: "Set Indoor Bike Simulation",
      resultLabel: "Success",
      ok: true,
    });
  });
});

describe("FtmsControlQueue", () => {
  it("serializes writes and coalesces queued target commands while keeping lifecycle commands", async () => {
    const executed: string[] = [];
    const resolvers: Array<() => void> = [];

    const queue = new FtmsControlQueue((_bytes, label) => {
      executed.push(label);
      return new Promise<void>((resolve) => {
        resolvers.push(resolve);
      });
    });

    const pReq = queue.enqueue(new Uint8Array([0x00]), "REQ");
    const pStart = queue.enqueue(new Uint8Array([0x07]), "START");
    const pGrade1 = queue.enqueue(new Uint8Array([0x11]), "G1", {
      coalesceKey: "target",
    });
    const pGrade2 = queue.enqueue(new Uint8Array([0x11]), "G2", {
      coalesceKey: "target",
    });
    const pGrade3 = queue.enqueue(new Uint8Array([0x11]), "G3", {
      coalesceKey: "target",
    });

    // Only REQ should be in flight; G1 & G2 should have been coalesced out immediately.
    expect(executed).toEqual(["REQ"]);
    expect(await pGrade1).toEqual({ coalesced: true });
    expect(await pGrade2).toEqual({ coalesced: true });

    resolvers.shift()!(); // finish REQ
    await pReq;
    expect(executed).toEqual(["REQ", "START"]);

    resolvers.shift()!(); // finish START
    await pStart;
    expect(executed).toEqual(["REQ", "START", "G3"]);

    resolvers.shift()!(); // finish G3
    expect(await pGrade3).toEqual({ coalesced: false });
  });
});
