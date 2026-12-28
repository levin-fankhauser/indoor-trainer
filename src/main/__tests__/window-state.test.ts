import { describe, expect, it } from "vitest";
import { resolveSafeWindowBounds, type Rect } from "../window-state";

const DEFAULTS = {
  width: 1280,
  height: 760,
  minWidth: 960,
  minHeight: 640,
};

const PRIMARY: Rect = { x: 0, y: 0, width: 1440, height: 900 };
const SECONDARY: Rect = { x: 1440, y: 0, width: 1920, height: 1080 };

describe("resolveSafeWindowBounds", () => {
  it("returns default size centered (no x/y) when no saved state exists", () => {
    expect(resolveSafeWindowBounds(null, [PRIMARY], DEFAULTS)).toEqual({
      width: 1280,
      height: 760,
      isMaximized: false,
    });
  });

  it("preserves valid bounds on a connected secondary monitor", () => {
    const result = resolveSafeWindowBounds(
      { x: 1600, y: 120, width: 1400, height: 820, isMaximized: true },
      [PRIMARY, SECONDARY],
      DEFAULTS,
    );
    expect(result).toEqual({
      x: 1600,
      y: 120,
      width: 1400,
      height: 820,
      isMaximized: true,
    });
  });

  it("drops x/y when saved monitor is disconnected (off-screen)", () => {
    const result = resolveSafeWindowBounds(
      { x: 2000, y: 100, width: 1280, height: 760, isMaximized: false },
      [PRIMARY],
      DEFAULTS,
    );
    expect(result).toEqual({
      width: 1280,
      height: 760,
      isMaximized: false,
    });
    expect(result.x).toBeUndefined();
    expect(result.y).toBeUndefined();
  });

  it("clamps oversized dimensions to the matching display work area", () => {
    const small: Rect = { x: 0, y: 0, width: 1200, height: 700 };
    const result = resolveSafeWindowBounds(
      { x: 20, y: 20, width: 1800, height: 1000, isMaximized: false },
      [small],
      DEFAULTS,
    );
    expect(result).toEqual({
      x: 20,
      y: 20,
      width: 1200,
      height: 700,
      isMaximized: false,
    });
  });

  it("enforces minWidth and minHeight on tiny or invalid saved sizes", () => {
    const result = resolveSafeWindowBounds(
      { x: 50, y: 50, width: 320, height: 240, isMaximized: false },
      [PRIMARY],
      DEFAULTS,
    );
    expect(result).toEqual({
      x: 50,
      y: 50,
      width: 960,
      height: 640,
      isMaximized: false,
    });
  });
});
