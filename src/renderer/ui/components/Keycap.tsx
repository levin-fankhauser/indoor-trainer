import type { ReactNode } from "react";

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
