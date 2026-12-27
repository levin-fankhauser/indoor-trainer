import { useMemo, useState } from "react";
import type {
  SessionSampleRecord,
  SessionSprintMetric,
} from "@shared/types";
import { formatDuration } from "@shared/workout-presets";

interface SessionTelemetryChartProps {
  samples: SessionSampleRecord[];
  sprints?: SessionSprintMetric[];
  laps?: Array<{ index: number; elapsedSec: number }>;
  height?: number;
}

interface ChartPoint {
  elapsedSec: number;
  powerW: number;
  targetPowerW: number | null;
  hrBpm: number | null;
  cadenceRpm: number | null;
  torqueNm: number | null;
  mode: string;
}

const MAX_POINTS = 500;

function downsampleSamples(samples: SessionSampleRecord[]): ChartPoint[] {
  if (samples.length === 0) return [];
  if (samples.length <= MAX_POINTS) {
    return samples.map((s) => ({
      elapsedSec: s.elapsedSec,
      powerW: s.powerW !== null && Number.isFinite(s.powerW) ? s.powerW : 0,
      targetPowerW:
        s.mode === "erg" && s.targetValue !== null && Number.isFinite(s.targetValue)
          ? s.targetValue
          : null,
      hrBpm: s.hrBpm !== null && s.hrBpm > 0 ? s.hrBpm : null,
      cadenceRpm: s.cadenceRpm !== null && s.cadenceRpm >= 0 ? s.cadenceRpm : null,
      torqueNm: s.torqueNm !== null && s.torqueNm >= 0 ? s.torqueNm : null,
      mode: s.mode,
    }));
  }

  const bucketSize = samples.length / MAX_POINTS;
  const result: ChartPoint[] = [];

  for (let i = 0; i < MAX_POINTS; i++) {
    const start = Math.floor(i * bucketSize);
    const end = Math.min(samples.length, Math.floor((i + 1) * bucketSize));
    if (start >= end) continue;

    let maxPower = -Infinity;
    let repSample = samples[start];
    let hrSum = 0;
    let hrCount = 0;
    let cadSum = 0;
    let cadCount = 0;
    let tqSum = 0;
    let tqCount = 0;

    for (let j = start; j < end; j++) {
      const s = samples[j];
      const p = s.powerW ?? 0;
      if (p > maxPower) {
        maxPower = p;
        repSample = s;
      }
      if (s.hrBpm !== null && s.hrBpm > 0) {
        hrSum += s.hrBpm;
        hrCount++;
      }
      if (s.cadenceRpm !== null && s.cadenceRpm >= 0) {
        cadSum += s.cadenceRpm;
        cadCount++;
      }
      if (s.torqueNm !== null && s.torqueNm >= 0) {
        tqSum += s.torqueNm;
        tqCount++;
      }
    }

    result.push({
      elapsedSec: repSample.elapsedSec,
      powerW: maxPower === -Infinity ? 0 : Math.round(maxPower),
      targetPowerW:
        repSample.mode === "erg" && repSample.targetValue !== null
          ? repSample.targetValue
          : null,
      hrBpm: hrCount > 0 ? Math.round(hrSum / hrCount) : null,
      cadenceRpm: cadCount > 0 ? Math.round(cadSum / cadCount) : null,
      torqueNm: tqCount > 0 ? Math.round((tqSum / tqCount) * 10) / 10 : null,
      mode: repSample.mode,
    });
  }

  return result;
}

export function SessionTelemetryChart({
  samples,
  sprints = [],
  laps = [],
  height = 240,
}: SessionTelemetryChartProps) {
  const [showHr, setShowHr] = useState(true);
  const [showCadence, setShowCadence] = useState(false);
  const [showTorque, setShowTorque] = useState(false);
  const [showTarget, setShowTarget] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const points = useMemo(() => downsampleSamples(samples), [samples]);

  const hasHr = useMemo(() => points.some((p) => p.hrBpm !== null), [points]);
  const hasCad = useMemo(() => points.some((p) => p.cadenceRpm !== null), [points]);
  const hasTorque = useMemo(() => points.some((p) => p.torqueNm !== null), [points]);
  const hasTarget = useMemo(() => points.some((p) => p.targetPowerW !== null), [points]);

  if (points.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 text-xs text-zinc-500">
        Für diese Einheit wurden keine 1-Hz-Samples gespeichert.
      </div>
    );
  }

  const viewW = 760;
  const padL = 48;
  const padR = 44;
  const padT = 16;
  const padB = 28;
  const chartW = viewW - padL - padR;
  const chartH = height - padT - padB;

  const minSec = points[0].elapsedSec;
  const maxSec = Math.max(minSec + 1, points[points.length - 1].elapsedSec);

  const xForSec = (sec: number) =>
    padL + ((sec - minSec) / (maxSec - minSec)) * chartW;

  const maxPowerRaw = Math.max(
    100,
    ...points.map((p) => Math.max(p.powerW, p.targetPowerW ?? 0)),
  );
  const powerMax = Math.ceil((maxPowerRaw * 1.1) / 50) * 50;
  const yForPower = (w: number) =>
    padT + chartH * (1 - Math.min(powerMax, Math.max(0, w)) / powerMax);

  const hrValues = points.map((p) => p.hrBpm).filter((v): v is number => v !== null);
  const hrMin = hrValues.length > 0 ? Math.max(40, Math.floor((Math.min(...hrValues) - 10) / 10) * 10) : 60;
  const hrMax = hrValues.length > 0 ? Math.ceil((Math.max(...hrValues) + 10) / 10) * 10 : 200;
  const yForHr = (bpm: number) =>
    padT + chartH * (1 - (bpm - hrMin) / Math.max(10, hrMax - hrMin));

  const cadMax = Math.max(
    120,
    Math.ceil(Math.max(0, ...points.map((p) => p.cadenceRpm ?? 0)) * 1.1),
  );
  const yForCad = (rpm: number) => padT + chartH * (1 - rpm / cadMax);

  const tqMax = Math.max(
    40,
    Math.ceil(Math.max(0, ...points.map((p) => p.torqueNm ?? 0)) * 1.15),
  );
  const yForTq = (nm: number) => padT + chartH * (1 - nm / tqMax);

  const powerPath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xForSec(p.elapsedSec).toFixed(1)} ${yForPower(p.powerW).toFixed(1)}`)
    .join(" ");
  const powerArea = `${powerPath} L ${xForSec(points[points.length - 1].elapsedSec).toFixed(1)} ${(padT + chartH).toFixed(1)} L ${xForSec(points[0].elapsedSec).toFixed(1)} ${(padT + chartH).toFixed(1)} Z`;

  const buildOptionalPath = (
    getter: (p: ChartPoint) => number | null,
    yFn: (v: number) => number,
  ) => {
    let d = "";
    let penDown = false;
    for (const p of points) {
      const val = getter(p);
      if (val === null) {
        penDown = false;
        continue;
      }
      d += `${penDown ? "L" : "M"} ${xForSec(p.elapsedSec).toFixed(1)} ${yFn(val).toFixed(1)} `;
      penDown = true;
    }
    return d.trim();
  };

  const targetPath =
    showTarget && hasTarget
      ? buildOptionalPath((p) => p.targetPowerW, yForPower)
      : "";
  const hrPath = showHr && hasHr ? buildOptionalPath((p) => p.hrBpm, yForHr) : "";
  const cadPath =
    showCadence && hasCad ? buildOptionalPath((p) => p.cadenceRpm, yForCad) : "";
  const tqPath =
    showTorque && hasTorque ? buildOptionalPath((p) => p.torqueNm, yForTq) : "";

  const xTickCount = 6;
  const xTicks = Array.from({ length: xTickCount + 1 }, (_, i) =>
    Math.round(minSec + ((maxSec - minSec) * i) / xTickCount),
  );
  const pTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(powerMax * f));

  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * viewW;
    const ratio = Math.max(0, Math.min(1, (relX - padL) / chartW));
    const idx = Math.min(points.length - 1, Math.round(ratio * (points.length - 1)));
    setHoverIdx(idx);
  };

  return (
    <div className="space-y-2.5">
      {/* Toggle pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-medium text-amber-200">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            Leistung (W)
          </span>
          {hasTarget ? (
            <button
              type="button"
              onClick={() => setShowTarget((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                showTarget
                  ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                  : "border-zinc-800 bg-zinc-900/50 text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <span className="inline-block h-0.5 w-3 border-t-2 border-dashed border-sky-400" />
              ERG-Ziel
            </button>
          ) : null}
          {hasHr ? (
            <button
              type="button"
              onClick={() => setShowHr((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                showHr
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-200"
                  : "border-zinc-800 bg-zinc-900/50 text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-rose-400" />
              Herzfrequenz
            </button>
          ) : null}
          {hasCad ? (
            <button
              type="button"
              onClick={() => setShowCadence((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                showCadence
                  ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-200"
                  : "border-zinc-800 bg-zinc-900/50 text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-cyan-400" />
              RPM
            </button>
          ) : null}
          {hasTorque ? (
            <button
              type="button"
              onClick={() => setShowTorque((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                showTorque
                  ? "border-orange-500/40 bg-orange-500/15 text-orange-200"
                  : "border-zinc-800 bg-zinc-900/50 text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-orange-400" />
              Drehmoment (Nm)
            </button>
          ) : null}
        </div>
        {samples.length > MAX_POINTS ? (
          <span className="text-[10px] text-zinc-500">
            {samples.length} Samples (Peaks erhalten)
          </span>
        ) : null}
      </div>

      <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-2">
        <svg
          viewBox={`0 0 ${viewW} ${height}`}
          className="h-auto w-full cursor-crosshair select-none"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="telPowerGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Sprint bands */}
          {sprints.map((sp) => {
            if (sp.startElapsedSec === undefined) return null;
            const x1 = xForSec(sp.startElapsedSec);
            const x2 = xForSec(sp.startElapsedSec + Math.max(1, sp.durationSec));
            return (
              <rect
                key={`sp-${sp.index}`}
                x={x1}
                y={padT}
                width={Math.max(2, x2 - x1)}
                height={chartH}
                fill="rgba(239, 68, 68, 0.14)"
              />
            );
          })}

          {/* Horizontal grid + left power axis */}
          {pTicks.map((t) => {
            const y = yForPower(t);
            return (
              <g key={t}>
                <line
                  x1={padL}
                  x2={viewW - padR}
                  y1={y}
                  y2={y}
                  stroke="rgba(63, 63, 70, 0.4)"
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-zinc-500 text-[10px] tabular-nums"
                >
                  {t}
                </text>
              </g>
            );
          })}

          {/* Right HR axis when active */}
          {showHr && hasHr ? (
            <>
              <text
                x={viewW - padR + 8}
                y={yForHr(hrMax) + 4}
                className="fill-rose-400/80 text-[10px] tabular-nums"
              >
                {hrMax}
              </text>
              <text
                x={viewW - padR + 8}
                y={yForHr(hrMin) + 3}
                className="fill-rose-400/80 text-[10px] tabular-nums"
              >
                {hrMin}
              </text>
              <text
                x={viewW - padR + 8}
                y={padT - 5}
                className="fill-rose-400/70 text-[9px] font-semibold uppercase"
              >
                BPM
              </text>
            </>
          ) : null}

          {/* Manual lap markers */}
          {laps.map((lap) => {
            const x = xForSec(lap.elapsedSec);
            if (x < padL || x > viewW - padR) return null;
            return (
              <g key={`lap-${lap.index}`}>
                <line
                  x1={x}
                  x2={x}
                  y1={padT}
                  y2={padT + chartH}
                  stroke="rgba(52, 211, 153, 0.6)"
                  strokeDasharray="3 3"
                  strokeWidth={1.2}
                />
                <text
                  x={x + 3}
                  y={padT + 9}
                  className="fill-emerald-300 text-[9px] font-semibold"
                >
                  L{lap.index}
                </text>
              </g>
            );
          })}

          {/* Power fill & line */}
          <path d={powerArea} fill="url(#telPowerGrad)" />
          <path d={powerPath} fill="none" stroke="#f59e0b" strokeWidth={1.6} />

          {/* Optional overlays */}
          {targetPath ? (
            <path
              d={targetPath}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={1.3}
              strokeDasharray="4 3"
              opacity={0.85}
            />
          ) : null}
          {hrPath ? (
            <path d={hrPath} fill="none" stroke="#fb7185" strokeWidth={1.5} opacity={0.9} />
          ) : null}
          {cadPath ? (
            <path d={cadPath} fill="none" stroke="#22d3ee" strokeWidth={1.2} opacity={0.85} />
          ) : null}
          {tqPath ? (
            <path d={tqPath} fill="none" stroke="#fb923c" strokeWidth={1.2} opacity={0.85} />
          ) : null}

          {/* X-axis ticks */}
          {xTicks.map((t) => (
            <text
              key={t}
              x={xForSec(t)}
              y={padT + chartH + 17}
              textAnchor="middle"
              className="fill-zinc-500 text-[10px] tabular-nums"
            >
              {formatDuration(t)}
            </text>
          ))}

          {/* Crosshair */}
          {activePoint ? (
            <line
              x1={xForSec(activePoint.elapsedSec)}
              x2={xForSec(activePoint.elapsedSec)}
              y1={padT}
              y2={padT + chartH}
              stroke="rgba(255, 255, 255, 0.45)"
              strokeWidth={1}
            />
          ) : null}
        </svg>

        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/70 px-2 pt-2 text-[11px]">
          {activePoint ? (
            <div className="flex flex-wrap items-center gap-3 tabular-nums">
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-semibold text-zinc-200">
                {formatDuration(activePoint.elapsedSec)}
              </span>
              <span className="font-semibold text-amber-300">
                {Math.round(activePoint.powerW)} W
              </span>
              {activePoint.targetPowerW !== null ? (
                <span className="text-sky-300">
                  Ziel {Math.round(activePoint.targetPowerW)} W
                </span>
              ) : null}
              {activePoint.hrBpm !== null ? (
                <span className="text-rose-300">{activePoint.hrBpm} BPM</span>
              ) : null}
              {activePoint.cadenceRpm !== null ? (
                <span className="text-cyan-300">{Math.round(activePoint.cadenceRpm)} RPM</span>
              ) : null}
              {activePoint.torqueNm !== null ? (
                <span className="text-orange-300">{activePoint.torqueNm.toFixed(1)} Nm</span>
              ) : null}
              <span className="rounded bg-zinc-800/80 px-1.5 py-0.5 text-[10px] uppercase text-zinc-400">
                {activePoint.mode}
              </span>
            </div>
          ) : (
            <span className="text-zinc-500">
              Mit der Maus über den Verlauf fahren für Einzelwerte
              {sprints.length > 0 ? " · Rote Bereiche = Sprints" : ""}
              {laps.length > 0 ? " · Grüne Linien = Manuelle Runden" : ""}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
