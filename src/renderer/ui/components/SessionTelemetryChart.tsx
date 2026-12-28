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
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-ink-primary/10 bg-surface-sunken text-xs text-ink-muted">
        Für diese Einheit wurden keine 1-Hz-Samples gespeichert
      </div>
    );
  }

  const viewW = 760;
  const padL = 48;
  const padR = 44;
  const padT = 20;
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
  const hrMin =
    hrValues.length > 0
      ? Math.max(40, Math.floor((Math.min(...hrValues) - 10) / 10) * 10)
      : 60;
  const hrMax =
    hrValues.length > 0
      ? Math.ceil((Math.max(...hrValues) + 10) / 10) * 10
      : 200;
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
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"} ${xForSec(p.elapsedSec).toFixed(1)} ${yForPower(p.powerW).toFixed(1)}`,
    )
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
    <div className="space-y-3">
      {/* Quiet series toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-ink-primary/[0.14] bg-surface-elevated px-2.5 font-medium text-ink-primary">
            <span className="size-1.5 rounded-full bg-accent" />
            Leistung (W)
          </span>
          {hasTarget ? (
            <button
              type="button"
              aria-pressed={showTarget}
              onClick={() => setShowTarget((v) => !v)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 font-medium transition-[background-color,border-color,color] duration-150 ease-ui ${
                showTarget
                  ? "border-ink-primary/[0.14] bg-surface-elevated text-ink-primary"
                  : "border-transparent bg-transparent text-ink-muted hover:text-ink-secondary"
              }`}
            >
              <span className="inline-block h-0.5 w-3 border-t border-dashed border-[#569cd6]" />
              ERG-Ziel
            </button>
          ) : null}
          {hasHr ? (
            <button
              type="button"
              aria-pressed={showHr}
              onClick={() => setShowHr((v) => !v)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 font-medium transition-[background-color,border-color,color] duration-150 ease-ui ${
                showHr
                  ? "border-ink-primary/[0.14] bg-surface-elevated text-ink-primary"
                  : "border-transparent bg-transparent text-ink-muted hover:text-ink-secondary"
              }`}
            >
              <span className="size-1.5 rounded-full bg-[#e55b66]" />
              Herzfrequenz
            </button>
          ) : null}
          {hasCad ? (
            <button
              type="button"
              aria-pressed={showCadence}
              onClick={() => setShowCadence((v) => !v)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 font-medium transition-[background-color,border-color,color] duration-150 ease-ui ${
                showCadence
                  ? "border-ink-primary/[0.14] bg-surface-elevated text-ink-primary"
                  : "border-transparent bg-transparent text-ink-muted hover:text-ink-secondary"
              }`}
            >
              <span className="size-1.5 rounded-full bg-[#64b5c6]" />
              RPM
            </button>
          ) : null}
          {hasTorque ? (
            <button
              type="button"
              aria-pressed={showTorque}
              onClick={() => setShowTorque((v) => !v)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 font-medium transition-[background-color,border-color,color] duration-150 ease-ui ${
                showTorque
                  ? "border-ink-primary/[0.14] bg-surface-elevated text-ink-primary"
                  : "border-transparent bg-transparent text-ink-muted hover:text-ink-secondary"
              }`}
            >
              <span className="size-1.5 rounded-full bg-[#e87d3e]" />
              Drehmoment (Nm)
            </button>
          ) : null}
        </div>
        {samples.length > MAX_POINTS ? (
          <span className="font-mono text-xs tabular-nums text-ink-muted">
            {samples.length} Samples (Peaks erhalten)
          </span>
        ) : null}
      </div>

      <div className="rounded-xl border border-ink-primary/8 bg-surface-sunken p-3">
        <svg
          viewBox={`0 0 ${viewW} ${height}`}
          className="h-auto w-full cursor-crosshair select-none"
          role="img"
          aria-label="Telemetrieverlauf der Trainingseinheit"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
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
                fill="rgba(229, 72, 77, 0.12)"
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
                  stroke="rgba(237, 237, 237, 0.06)"
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-ink-muted font-mono text-[12px] tabular-nums"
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
                className="fill-[#ee818a] font-mono text-[12px] tabular-nums"
              >
                {hrMax}
              </text>
              <text
                x={viewW - padR + 8}
                y={yForHr(hrMin) + 3}
                className="fill-[#ee818a] font-mono text-[12px] tabular-nums"
              >
                {hrMin}
              </text>
              <text
                x={viewW - padR + 8}
                y={padT - 6}
                className="fill-[#ee818a] font-mono text-[12px]"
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
                  stroke="rgba(76, 195, 138, 0.5)"
                  strokeDasharray="3 3"
                  strokeWidth={1.2}
                />
                <text
                  x={x + 3}
                  y={padT + 10}
                  className="fill-positive font-mono text-[12px]"
                >
                  L{lap.index}
                </text>
              </g>
            );
          })}

          {/* Power fill & line */}
          <path d={powerArea} fill="rgba(234, 179, 8, 0.08)" />
          <path d={powerPath} fill="none" stroke="#eab308" strokeWidth={1.5} />

          {/* Optional overlays */}
          {targetPath ? (
            <path
              d={targetPath}
              fill="none"
              stroke="#569cd6"
              strokeWidth={1.25}
              strokeDasharray="4 3"
              opacity={0.85}
            />
          ) : null}
          {hrPath ? (
            <path
              d={hrPath}
              fill="none"
              stroke="#e55b66"
              strokeWidth={1.4}
              opacity={0.9}
            />
          ) : null}
          {cadPath ? (
            <path
              d={cadPath}
              fill="none"
              stroke="#64b5c6"
              strokeWidth={1.2}
              opacity={0.85}
            />
          ) : null}
          {tqPath ? (
            <path
              d={tqPath}
              fill="none"
              stroke="#e87d3e"
              strokeWidth={1.2}
              opacity={0.85}
            />
          ) : null}

          {/* X-axis ticks */}
          {xTicks.map((t) => (
            <text
              key={t}
              x={xForSec(t)}
              y={padT + chartH + 18}
              textAnchor="middle"
              className="fill-ink-muted font-mono text-[12px] tabular-nums"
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
              stroke="rgba(237, 237, 237, 0.35)"
              strokeWidth={1}
            />
          ) : null}
        </svg>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-ink-primary/8 px-1 pt-3 text-xs">
          {activePoint ? (
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
              <span className="text-ink-primary">
                {formatDuration(activePoint.elapsedSec)}
              </span>
              <span className="font-medium text-accent">
                {Math.round(activePoint.powerW)} W
              </span>
              {activePoint.targetPowerW !== null ? (
                <span className="text-[#7cb7e8]">
                  Ziel {Math.round(activePoint.targetPowerW)} W
                </span>
              ) : null}
              {activePoint.hrBpm !== null ? (
                <span className="text-[#ee818a]">
                  {activePoint.hrBpm} BPM
                </span>
              ) : null}
              {activePoint.cadenceRpm !== null ? (
                <span className="text-[#64b5c6]">
                  {Math.round(activePoint.cadenceRpm)} RPM
                </span>
              ) : null}
              {activePoint.torqueNm !== null ? (
                <span className="text-[#f09a64]">
                  {activePoint.torqueNm.toFixed(1)} Nm
                </span>
              ) : null}
              <span className="text-ink-muted">
                {activePoint.mode === "erg" ? "ERG" : "Slope"}
              </span>
            </div>
          ) : (
            <span className="text-ink-muted">
              Verlauf fokussieren für Einzelwerte
              {sprints.length > 0 ? " · Rot = Sprints" : ""}
              {laps.length > 0 ? " · Grün = Manuelle Runden" : ""}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
