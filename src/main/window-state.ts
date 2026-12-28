import fs from "node:fs";
import path from "node:path";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PersistedWindowState {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized: boolean;
}

export interface WindowStateDefaults {
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
}

const MIN_VISIBLE_WIDTH = 100;
const MIN_VISIBLE_HEIGHT = 80;

function intersectionArea(a: Rect, b: Rect): { width: number; height: number } {
  const overlapW = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapH = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return { width: Math.max(0, overlapW), height: Math.max(0, overlapH) };
}

function clampSize(
  width: number,
  height: number,
  display: Rect | undefined,
  defaults: WindowStateDefaults,
): { width: number; height: number } {
  const maxW = display ? Math.max(defaults.minWidth, display.width) : Infinity;
  const maxH = display ? Math.max(defaults.minHeight, display.height) : Infinity;
  return {
    width: Math.round(Math.min(maxW, Math.max(defaults.minWidth, width))),
    height: Math.round(Math.min(maxH, Math.max(defaults.minHeight, height))),
  };
}

export function resolveSafeWindowBounds(
  saved: Partial<PersistedWindowState> | null | undefined,
  displays: Rect[],
  defaults: WindowStateDefaults,
): PersistedWindowState {
  const primary = displays[0];
  const rawWidth =
    saved && typeof saved.width === "number" && Number.isFinite(saved.width)
      ? saved.width
      : defaults.width;
  const rawHeight =
    saved && typeof saved.height === "number" && Number.isFinite(saved.height)
      ? saved.height
      : defaults.height;
  const isMaximized = Boolean(saved?.isMaximized);

  if (
    saved &&
    typeof saved.x === "number" &&
    Number.isFinite(saved.x) &&
    typeof saved.y === "number" &&
    Number.isFinite(saved.y)
  ) {
    const candidate: Rect = {
      x: saved.x,
      y: saved.y,
      width: Math.max(defaults.minWidth, rawWidth),
      height: Math.max(defaults.minHeight, rawHeight),
    };

    const matchingDisplay = displays.find((display) => {
      const overlap = intersectionArea(candidate, display);
      return (
        overlap.width >= MIN_VISIBLE_WIDTH &&
        overlap.height >= MIN_VISIBLE_HEIGHT
      );
    });

    if (matchingDisplay) {
      const size = clampSize(rawWidth, rawHeight, matchingDisplay, defaults);
      return {
        x: Math.round(saved.x),
        y: Math.round(saved.y),
        width: size.width,
        height: size.height,
        isMaximized,
      };
    }
  }

  const size = clampSize(rawWidth, rawHeight, primary, defaults);
  return {
    width: size.width,
    height: size.height,
    isMaximized,
  };
}

export function loadWindowState(
  filePath: string,
  displays: Rect[],
  defaults: WindowStateDefaults,
): PersistedWindowState {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<PersistedWindowState>;
    return resolveSafeWindowBounds(parsed, displays, defaults);
  } catch {
    return resolveSafeWindowBounds(null, displays, defaults);
  }
}

export function saveWindowState(
  filePath: string,
  state: PersistedWindowState,
): void {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), "utf8");
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Best-effort persistence only.
  }
}
