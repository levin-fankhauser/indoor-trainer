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
  if (block.isSprint) return "#ef4444";
  if (block.reactiveAllowed) return "#f59e0b";
  if (block.isFtpTestBlock && !block.rampStepWatts) return "#f97316";
  if (block.mode === "slope") return "#fb923c";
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
  const safeFtp = Math.max(50, ftpWatts);
  const totalSec = Math.max(1, getTotalDurationSec(definition));
  const width = 600;
  const topPad = compact ? 4 : 10;
  const bottomPad = compact ? 2 : 12;
  const chartH = height - topPad - bottomPad;

  const blockMaxPct = Math.max(
    130,
    ...definition.blocks.map((b) => getBlockIntensityPct(b, safeFtp)),
  );
  const maxLivePowerWatts =
    livePowerTrace && livePowerTrace.length > 0
      ? Math.max(...livePowerTrace.map((pt) => pt.powerW))
      : 0;
  const maxLivePct = maxLivePowerWatts > 0 ? (maxLivePowerWatts / safeFtp) * 100 : 0;
  const maxPct = Math.min(600, Math.max(blockMaxPct, maxLivePct * 1.08));

  const ftpY = topPad + chartH * (1 - 100 / maxPct);
  const ftpTopPct = Math.max(4, Math.min(92, (ftpY / height) * 100));
  const scaleMaxWatts = Math.round((maxPct / 100) * safeFtp);

  let cursorSec = 0;
  const bars = definition.blocks.map((block, index) => {
    const startSec = cursorSec;
    cursorSec += Math.max(0, block.durationSec);
    const x = (startSec / totalSec) * width;
    const w = Math.max(1, (Math.max(0, block.durationSec) / totalSec) * width);
    const pct = getBlockIntensityPct(block, safeFtp);
    const barH = Math.max(4, (pct / maxPct) * chartH);
    const y = topPad + chartH - barH;
    const color = getBlockColor(block, safeFtp);
    const isActive = currentBlockIndex === index;
    const isPast =
      currentBlockIndex !== undefined && index < currentBlockIndex;

    return { index, block, x, w, y, barH, color, isActive, isPast };
  });

  const playheadX =
    typeof timelineSec === "number"
      ? Math.max(0, Math.min(width, (timelineSec / totalSec) * width))
      : null;

  const traceSegments =
    livePowerTrace && livePowerTrace.length > 0
      ? groupTraceSegments(livePowerTrace).map((seg) => ({
          segmentId: seg[0].segmentId,
          coords: seg.map((pt) => {
            const x = Math.max(0, Math.min(width, (pt.timelineSec / totalSec) * width));
            const pct = Math.min(maxPct, Math.max(0, (pt.powerW / safeFtp) * 100));
            const y = topPad + chartH * (1 - pct / maxPct);
            return { x, y };
          }),
        }))
      : [];

  return (
    <div className="w-full overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/80 p-2">
      <div className="relative w-full" style={{ height }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className="block h-full w-full"
          aria-label="Workout-Intensitätsprofil"
        >
          <defs>
            <pattern
              id="reactive-stripe"
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="8" height="8" fill="#f59e0b" fillOpacity="0.35" />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="8"
                stroke="#fbbf24"
                strokeWidth="3"
                strokeOpacity="0.65"
              />
            </pattern>
          </defs>

          {!compact ? (
            <line
              x1="0"
              y1={ftpY}
              x2={width}
              y2={ftpY}
              stroke="#a1a1aa"
              strokeOpacity="0.35"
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
                fill={block.reactiveAllowed ? "url(#reactive-stripe)" : color}
                fillOpacity={
                  isActive ? 0.95 : isPast ? 0.35 : block.reactiveAllowed ? 0.9 : 0.72
                }
                stroke={isActive ? "#ffffff" : "none"}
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
                fill="#f8fafc"
              />
            ) : (
              <polyline
                key={`${seg.segmentId}-${idx}`}
                fill="none"
                stroke="#f8fafc"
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
              stroke="#fbbf24"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>

        {!compact ? (
          <>
            <span
              className="pointer-events-none absolute left-1.5 -translate-y-full pb-0.5 text-[10px] font-semibold text-zinc-400"
              style={{ top: `${ftpTopPct}%` }}
            >
              100 % FTP ({safeFtp} W)
            </span>
            {maxLivePct > 160 ? (
              <span className="pointer-events-none absolute right-1.5 top-1 rounded bg-zinc-950/75 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-zinc-400">
                Skala bis {scaleMaxWatts} W
              </span>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
