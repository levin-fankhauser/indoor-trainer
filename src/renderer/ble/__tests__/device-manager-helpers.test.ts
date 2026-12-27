import { describe, expect, it } from "vitest";
import { resolveCanonicalDeviceId } from "../device-manager";

describe("resolveCanonicalDeviceId", () => {
  it("prefers Electron select-bluetooth-device ID over Web Bluetooth opaque device.id", () => {
    expect(
      resolveCanonicalDeviceId("electron-picker-id", "web-bluetooth-opaque-id"),
    ).toBe("electron-picker-id");
  });

  it("falls back to Web Bluetooth device.id when picker ID is null", () => {
    expect(resolveCanonicalDeviceId(null, "web-bluetooth-opaque-id")).toBe(
      "web-bluetooth-opaque-id",
    );
  });

  it("returns null when neither ID is available", () => {
    expect(resolveCanonicalDeviceId(null, null)).toBeNull();
    expect(resolveCanonicalDeviceId(null, undefined)).toBeNull();
  });
});
