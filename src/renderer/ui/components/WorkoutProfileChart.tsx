import { useId, useMemo } from "react";
import { getZoneForPower } from "@shared/training-zones";
import type { WorkoutBlock, WorkoutDefinition } from "@shared/types";
import {
  getTotalDurationSec,
  resolveBlockTargetWatts,
} from "@shared/workout-presets";
import type { PowerTracePoint } from "../../store/workout-store";

interface WorkoutProfileChartProps {
  definition: WorkoutDefinition;
  ftpWatts: number;
  height?: number;
  currentBlockIndex?: number;
  timelineSec?: number;
  livePowerTrace?: PowerTracePoint[];
  compact?: boolean;
}

function getBlockIntensityPct(block: WorkoutBlock, ftpWatts: number): number {
  if (block.isSprint) return 155;
  if (block.mode === "slope") {
    const grade = block.targetGradePct ?? 6;
    return Math.min(155, Math.max(85, 85 + grade * 6));
  }
  const watts = resolveBlockTargetWatts(block, ftpWatts);
  return Math.min(165, Math.max(30, (watts / Math.max(50, ftpWatts)) * 100));
}

function getBlockColor(block: WorkoutBlock, ftpWatts: number): string {
  if (block.isSprint) return "#e5484d";
  if (block.reactiveAllowed) return "#eab308";
  if (block.isFtpTestBlock && !block.rampStepWatts) return "#e87d3e";
  if (block.mode === "slope") return "#e87d3e";
  const watts = resolveBlockTargetWatts(block, ftpWatts);
  return getZoneForPower(watts, ftpWatts).barColor;
}

function groupTraceSegments(points: PowerTracePoint[]): PowerTracePoint[][] {
  if (points.length === 0) return [];
  const segments: PowerTracePoint[][] = [];
  let current: PowerTracePoint[] = [points[0]];

  for (let i = 1; i < points.length; i++) {
    const pt = points[i];
    if (pt.segmentId === current[0].segmentId) {
      current.push(pt);
    } else {
      segments.push(current);
      current = [pt];
    }
  }
  segments.push(current);
  return segments;
}

export function WorkoutProfileChart({
  definition,
  ftpWatts,
  height = 140,
  currentBlockIndex,
  timelineSec,
  livePowerTrace,
  compact = false,
}: WorkoutProfileChartProps) {
  const stripePatternId = useId();
  const safeFtp = Math.max(50, ftpWatts);
  const totalSec = useMemo(
    () => Math.max(1, getTotalDurationSec(definition)),
    [definition],
  );
  const width = 600;
  const topPad = compact ? 4 : 12;
  const bottomPad = compact ? 2 : 12;
  const chartH = height - topPad - bottomPad;

  const blockMaxPct = useMemo(() => {
    let max = 130;
    for (let i = 0; i < definition.blocks.length; i++) {
      const pct = getBlockIntensityPct(definition.blocks[i], safeFtp);
      if (pct > max) max = pct;
    }
    return max;
  }, [definition.blocks, safeFtp]);

  const maxLivePowerWatts = useMemo(() => {
    if (!livePowerTrace || livePowerTrace.length === 0) return 0;
    let max = 0;
    for (let i = 0; i < livePowerTrace.length; i++) {
      const p = livePowerTrace[i].powerW;
      if (p > max) max = p;
    }
    return max;
  }, [livePowerTrace]);

  const maxLivePct =
    maxLivePowerWatts > 0 ? (maxLivePowerWatts / safeFtp) * 100 : 0;
  const maxPct = Math.min(600, Math.max(blockMaxPct, maxLivePct * 1.08));

  const ftpY = topPad + chartH * (1 - 100 / maxPct);
  const ftpTopPct = Math.max(4, Math.min(92, (ftpY / height) * 100));
  const scaleMaxWatts = Math.round((maxPct / 100) * safeFtp);

  const bars = useMemo(() => {
    let cursorSec = 0;
    return definition.blocks.map((block, index) => {
      const startSec = cursorSec;
      cursorSec += Math.max(0, block.durationSec);
      const x = (startSec / totalSec) * width;
      const w = Math.max(
        1,
        (Math.max(0, block.durationSec) / totalSec) * width,
      );
      const pct = getBlockIntensityPct(block, safeFtp);
      const barH = Math.max(4, (pct / maxPct) * chartH);
      const y = topPad + chartH - barH;
      const color = getBlockColor(block, safeFtp);
      const isActive = currentBlockIndex === index;
      const isPast =
        currentBlockIndex !== undefined && index < currentBlockIndex;

      return { index, block, x, w, y, barH, color, isActive, isPast };
    });
  }, [
    definition.blocks,
    totalSec,
    width,
    safeFtp,
    maxPct,
    chartH,
    topPad,
    currentBlockIndex,
  ]);

  const playheadX =
    typeof timelineSec === "number"
      ? Math.max(0, Math.min(width, (timelineSec / totalSec) * width))
      : null;

  const traceSegments = useMemo(() => {
    if (!livePowerTrace || livePowerTrace.length === 0) return [];
    return groupTraceSegments(livePowerTrace).map((seg) => ({
      segmentId: seg[0].segmentId,
      coords: seg.map((pt) => {
        const x = Math.max(
          0,
          Math.min(width, (pt.timelineSec / totalSec) * width),
        );
        const pct = Math.min(maxPct, Math.max(0, (pt.powerW / safeFtp) * 100));
        const y = topPad + chartH * (1 - pct / maxPct);
        return { x, y };
      }),
    }));
  }, [livePowerTrace, totalSec, width, maxPct, safeFtp, topPad, chartH]);

  return (
    <div
      className={`w-full overflow-hidden rounded-xl border border-ink-primary/8 bg-surface-sunken ${
        compact ? "p-2" : "p-3"
      }`}
    >
      <div className="relative w-full" style={{ height }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className="block size-full"
          role="img"
          aria-label="Workout-Intensitätsprofil"
        >
          <defs>
            <pattern
              id={stripePatternId}
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="8" height="8" fill="#eab308" fillOpacity="0.22" />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="8"
                stroke="#eab308"
                strokeWidth="2.5"
                strokeOpacity="0.55"
              />
            </pattern>
          </defs>

          {!compact ? (
            <line
              x1="0"
              y1={ftpY}
              x2={width}
              y2={ftpY}
              stroke="rgba(237, 237, 237, 0.18)"
              strokeDasharray="4 4"
              strokeWidth="1"
            />
          ) : null}

          {bars.map(({ index, block, x, w, y, barH, color, isActive, isPast }) => (
            <g key={`${block.id}-${index}`}>
              <rect
                x={x + 0.5}
                y={y}
                width={Math.max(1, w - 1)}
                height={barH}
                rx="1.5"
                fill={block.reactiveAllowed ? `url(#${stripePatternId})` : color}
                fillOpacity={
                  isActive ? 0.95 : isPast ? 0.3 : block.reactiveAllowed ? 0.85 : 0.72
                }
                stroke={isActive ? "#ededed" : "none"}
                strokeWidth={isActive ? 1.5 : 0}
              />
            </g>
          ))}

          {traceSegments.map((seg, idx) =>
            seg.coords.length === 1 ? (
              <circle
                key={`${seg.segmentId}-${idx}`}
                cx={seg.coords[0].x}
                cy={seg.coords[0].y}
                r="2.5"
                fill="#ededed"
              />
            ) : (
              <polyline
                key={`${seg.segmentId}-${idx}`}
                fill="none"
                stroke="#ededed"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                points={seg.coords
                  .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
                  .join(" ")}
              />
            ),
          )}

          {playheadX !== null ? (
            <line
              x1={playheadX}
              y1="0"
              x2={playheadX}
              y2={height}
              stroke="#eab308"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>

        {!compact ? (
          <>
            <span
              className="pointer-events-none absolute left-1 -translate-y-full pb-1 font-mono text-xs tabular-nums text-ink-muted"
              style={{ top: `${ftpTopPct}%` }}
            >
              100 % FTP ({safeFtp} W)
            </span>
            {maxLivePct > 160 ? (
              <span className="pointer-events-none absolute top-1 right-1 rounded-sm bg-surface-sunken/85 px-2 py-0.5 font-mono text-xs tabular-nums text-ink-muted">
                Skala bis {scaleMaxWatts} W
              </span>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
