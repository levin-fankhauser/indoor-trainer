import type { ReactNode } from "react";
import type {
  AppAction,
  ControllerMappingRecord,
  MappingContext,
  RideInputId,
} from "@shared/types";

interface KeycapProps {
  children: ReactNode;
  active?: boolean;
  className?: string;
}

export function Keycap({ children, active = false, className = "" }: KeycapProps) {
  return (
    <kbd
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] border px-1.5 font-mono text-[12px] leading-none font-medium tabular-nums ${
        active
          ? "border-[#eab308]/60 bg-[#eab308]/15 text-[#eab308]"
          : "border-[#ededed]/[0.14] bg-[#232325] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
      } ${className}`}
    >
      {children}
    </kbd>
  );
}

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

export function formatInputKeycap(inputId: RideInputId): string {
  return COMPACT_INPUT_LABELS[inputId] ?? inputId;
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
  positive: "bg-[#4cc38a]",
  accent: "bg-[#eab308]",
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
      className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT_COLORS[tone]} ${className}`}
      aria-hidden="true"
    />
  );
}
