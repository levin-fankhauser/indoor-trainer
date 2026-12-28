import type { ReactNode } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
} from "lucide-react";
import type {
  AppAction,
  ControllerMappingRecord,
  MappingContext,
  RideInputId,
} from "@shared/types";

interface KeycapProps {
  children?: ReactNode;
  inputId?: RideInputId;
  active?: boolean;
  className?: string;
}

const ZWIFT_COLOR_BUTTONS: Partial<Record<RideInputId, string>> = {
  Y: "bg-[#167ea3]",
  A: "bg-[#2b8342]",
  B: "bg-[#c42771]",
  Z: "bg-[#ce4819]",
};

const ZWIFT_DPAD_ICONS: Partial<Record<RideInputId, typeof ChevronUp>> = {
  UP: ChevronUp,
  DOWN: ChevronDown,
  LEFT: ChevronLeft,
  RIGHT: ChevronRight,
};

const COMPACT_INPUT_LABELS: Record<RideInputId, string> = {
  LEFT: "◀",
  UP: "▲",
  RIGHT: "▶",
  DOWN: "▼",
  A: "A",
  B: "B",
  Y: "Y",
  Z: "Z",
  SHFT_UP_L: "Wippe ▲",
  SHFT_DN_L: "Wippe ▼",
  POWERUP_L: "PU",
  ONOFF_L: "Ein/Aus",
  SHFT_UP_R: "Wippe ▲",
  SHFT_DN_R: "Wippe ▼",
  POWERUP_R: "PU",
  ONOFF_R: "Ein/Aus",
  LEVER_L_NEG: "Hebel",
  LEVER_L_POS: "Hebel",
  LEVER_R_NEG: "Hebel",
  LEVER_R_POS: "Hebel",
};

const DPAD_ARIA_LABELS: Partial<Record<RideInputId, string>> = {
  UP: "Steuerkreuz hoch",
  DOWN: "Steuerkreuz runter",
  LEFT: "Steuerkreuz links",
  RIGHT: "Steuerkreuz rechts",
};

export function Keycap({
  children,
  inputId,
  active = false,
  className = "",
}: KeycapProps) {
  if (inputId) {
    const colorBg = ZWIFT_COLOR_BUTTONS[inputId];
    if (colorBg) {
      return (
        <kbd
          className={`inline-flex size-5 shrink-0 items-center justify-center rounded-full font-sans text-[11px] leading-none font-bold text-white ring-1 ring-black/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_1px_2px_rgba(0,0,0,0.45)] ${colorBg} ${
            active ? "outline-2 outline-offset-1 outline-accent" : ""
          } ${className}`}
        >
          {inputId}
        </kbd>
      );
    }

    const DpadIcon = ZWIFT_DPAD_ICONS[inputId];
    if (DpadIcon) {
      return (
        <kbd
          aria-label={DPAD_ARIA_LABELS[inputId] ?? formatInputKeycap(inputId)}
          className={`inline-flex size-5 shrink-0 items-center justify-center rounded-[5px] border bg-[#1e1e21] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.4)] ${
            active ? "border-accent/70 text-accent" : "border-ink-primary/16"
          } ${className}`}
        >
          <DpadIcon strokeWidth={2.25} className="size-3.5" aria-hidden="true" />
        </kbd>
      );
    }

    return (
      <kbd
        className={`inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-[5px] border px-1.5 font-mono text-[11px] leading-none font-medium tabular-nums shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] ${
          active
            ? "border-accent/70 bg-[#1e1e21] text-accent"
            : "border-ink-primary/16 bg-[#1e1e21] text-ink-primary"
        } ${className}`}
      >
        {children ?? formatInputKeycap(inputId)}
      </kbd>
    );
  }

  return (
    <kbd
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-sm border px-1.5 font-mono text-[12px] leading-none font-medium tabular-nums ${
        active
          ? "border-accent/60 bg-accent/15 text-accent"
          : "border-ink-primary/[0.14] bg-surface-elevated text-ink-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
      } ${className}`}
    >
      {children}
    </kbd>
  );
}

export function formatInputKeycap(inputId: RideInputId): string {
  return COMPACT_INPUT_LABELS[inputId] ?? inputId;
}

export function getMappedInputId(
  mappings: ControllerMappingRecord[],
  context: MappingContext,
  action: AppAction,
  fallback: RideInputId,
): RideInputId {
  const match = mappings.find(
    (m) => m.context === context && m.action === action && m.enabled,
  );
  return match ? match.inputId : fallback;
}

export function getKeycapLabel(
  mappings: ControllerMappingRecord[],
  context: MappingContext,
  action: AppAction,
  fallback: string,
): string {
  const match = mappings.find(
    (m) => m.context === context && m.action === action && m.enabled,
  );
  if (!match) return fallback;
  return formatInputKeycap(match.inputId);
}

export type StatusTone = "positive" | "accent" | "negative" | "neutral" | "info";

const STATUS_DOT_COLORS: Record<StatusTone, string> = {
  positive: "bg-positive",
  accent: "bg-accent",
  negative: "bg-[#e5484d]",
  neutral: "bg-[#6e6e77]",
  info: "bg-[#569cd6]",
};

interface StatusDotProps {
  tone: StatusTone;
  className?: string;
}

export function StatusDot({ tone, className = "" }: StatusDotProps) {
  return (
    <span
      className={`size-1.5 shrink-0 rounded-full ${STATUS_DOT_COLORS[tone]} ${className}`}
      aria-hidden="true"
    />
  );
}
