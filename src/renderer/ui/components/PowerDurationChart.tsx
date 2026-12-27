import { useMemo, useState } from "react";
import { PDC_WINDOWS_SEC, type PdcBestEntry } from "../../engine/metrics";

export type PdcUnit = "watts" | "wkg";

interface PowerDurationChartProps {
  /** Primary curve (either aggregate best PDC or single session PDC) */
  primaryPdc: Record<string, number>;
  /** Optional metadata for each point in aggregate mode */
  primaryMeta?: Record<string, PdcBestEntry>;
  /** Optional reference curve (e.g. All-Time Best when viewing a single session) */
  referencePdc?: Record<string, number>;
  unit: PdcUnit;
  weightKg: number;
  ftpWatts: number;
  height?: number;
  primaryLabel?: string;
  referenceLabel?: string;
  showMilestones?: boolean;
}

const DURATION_LABELS: Record<number, string> = {
  1: "1 s",
  5: "5 s",
  10: "10 s",
  15: "15 s",
  30: "30 s",
  60: "1 m",
  120: "2 m",
  180: "3 m",
  240: "4 m",
  300: "5 m",
  420: "7 m",
  1200: "20 m",
};

const MILESTONES: Array<{ sec: number; label: string; sub: string }> = [
  { sec: 5, label: "5 s", sub: "Antritt" },
  { sec: 15, label: "15 s", sub: "Sprint" },
  { sec: 60, label: "1 min", sub: "Laktat" },
  { sec: 420, label: "7 min", sub: "Halbzeit" },
];

export function PowerDurationChart({
  primaryPdc,
  primaryMeta,
  referencePdc,
  unit,
  weightKg,
  ftpWatts,
  height = 240,
  primaryLabel = "Bestwert",
  referenceLabel = "All-Time Best",
  showMilestones = true,
}: PowerDurationChartProps) {
  const [hoveredSec, setHoveredSec] = useState<number | null>(null);
  const safeWeight = Math.max(30, weightKg || 75);
  const safeFtp = Math.max(50, ftpWatts || 250);

  const convert = (w: number) =>
    unit === "wkg" ? Math.round((w / safeWeight) * 100) / 100 : Math.round(w);

  const formatVal = (w: number) =>
    unit === "wkg" ? `${(w / safeWeight).toFixed(2)} W/kg` : `${Math.round(w)} W`;

  const viewW = 720;
  const padL = 52;
  const padR = 20;
  const padT = 26;
  const padB = 34;
  const chartW = viewW - padL - padR;
  const chartH = height - padT - padB;

  const logMin = Math.log10(PDC_WINDOWS_SEC[0]);
  const logMax = Math.log10(PDC_WINDOWS_SEC[PDC_WINDOWS_SEC.length - 1]);

  const xForSec = (sec: number) => {
    const ratio = (Math.log10(sec) - logMin) / (logMax - logMin);
    return padL + ratio * chartW;
  };

  const { primaryPoints, refPoints, maxVal, yTicks } = useMemo(() => {
    const pPts: Array<{ sec: number; watts: number; displayVal: number }> = [];
    const rPts: Array<{ sec: number; watts: number; displayVal: number }> = [];

    for (const sec of PDC_WINDOWS_SEC) {
      const key = String(sec);
      const pw = primaryPdc[key];
      if (typeof pw === "number" && Number.isFinite(pw) && pw > 0) {
        pPts.push({ sec, watts: pw, displayVal: convert(pw) });
      }
      const rw = referencePdc?.[key];
      if (typeof rw === "number" && Number.isFinite(rw) && rw > 0) {
        rPts.push({ sec, watts: rw, displayVal: convert(rw) });
      }
    }

    const allVals = [
      ...pPts.map((p) => p.displayVal),
      ...rPts.map((p) => p.displayVal),
    ];
    const rawMax = allVals.length > 0 ? Math.max(...allVals) : unit === "wkg" ? 12 : 800;
    const step =
      unit === "wkg"
        ? rawMax <= 8
          ? 2
          : rawMax <= 16
            ? 4
            : 5
        : rawMax <= 400
          ? 100
          : rawMax <= 1000
            ? 200
            : 300;
    const niceMax = Math.max(step, Math.ceil((rawMax * 1.1) / step) * step);
    const ticks: number[] = [];
    for (let v = 0; v <= niceMax; v += step) {
      ticks.push(v);
    }

    return { primaryPoints: pPts, refPoints: rPts, maxVal: niceMax, yTicks: ticks };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryPdc, referencePdc, unit, safeWeight]);

  const yForVal = (val: number) => padT + chartH * (1 - Math.min(maxVal, val) / maxVal);

  const toPath = (pts: Array<{ sec: number; displayVal: number }>) =>
    pts
      .map((p, idx) => `${idx === 0 ? "M" : "L"} ${xForSec(p.sec).toFixed(1)} ${yForVal(p.displayVal).toFixed(1)}`)
      .join(" ");

  const primaryPath = toPath(primaryPoints);
  const primaryArea =
    primaryPoints.length >= 2
      ? `${primaryPath} L ${xForSec(primaryPoints[primaryPoints.length - 1].sec).toFixed(1)} ${(padT + chartH).toFixed(1)} L ${xForSec(primaryPoints[0].sec).toFixed(1)} ${(padT + chartH).toFixed(1)} Z`
      : "";
  const refPath = toPath(refPoints);

  const focusX1 = xForSec(5);
  const focusX2 = xForSec(420);

  const activeSec =
    hoveredSec !== null &&
    (primaryPdc[String(hoveredSec)] || referencePdc?.[String(hoveredSec)])
      ? hoveredSec
      : null;

  const activePrimaryW = activeSec !== null ? primaryPdc[String(activeSec)] : undefined;
  const activeRefW = activeSec !== null ? referencePdc?.[String(activeSec)] : undefined;
  const activeMeta = activeSec !== null ? primaryMeta?.[String(activeSec)] : undefined;

  const hasAnyData = primaryPoints.length > 0 || refPoints.length > 0;

  return (
    <div className="space-y-3">
      {!hasAnyData ? (
        <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 text-xs text-zinc-500">
          Noch keine Leistungsdaten für die Power-Duration-Curve vorhanden.
        </div>
      ) : (
        <div className="relative rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-2">
          <svg
            viewBox={`0 0 ${viewW} ${height}`}
            className="h-auto w-full select-none overflow-visible"
            onMouseLeave={() => setHoveredSec(null)}
          >
            {/* Radball Focus Band: 5 s – 7 min */}
            <rect
              x={focusX1}
              y={padT}
              width={focusX2 - focusX1}
              height={chartH}
              fill="rgba(245, 158, 11, 0.08)"
              stroke="rgba(245, 158, 11, 0.25)"
              strokeDasharray="3 3"
              rx={4}
            />
            <text
              x={(focusX1 + focusX2) / 2}
              y={padT - 9}
              textAnchor="middle"
              className="fill-amber-300/90 text-[10px] font-semibold uppercase tracking-wider"
            >
              Radball-Fokus (5 s – 7 min)
            </text>

            {/* Horizontal grid lines */}
            {yTicks.map((tick) => {
              const y = yForVal(tick);
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    x2={viewW - padR}
                    y1={y}
                    y2={y}
                    stroke="rgba(63, 63, 70, 0.45)"
                    strokeWidth={1}
                  />
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-zinc-500 text-[10px] tabular-nums"
                  >
                    {unit === "wkg" ? tick.toFixed(0) : tick}
                  </text>
                </g>
              );
            })}

            {/* Unit label */}
            <text
              x={padL - 8}
              y={padT - 9}
              textAnchor="end"
              className="fill-zinc-500 text-[9px] font-semibold uppercase"
            >
              {unit === "wkg" ? "W/kg" : "W"}
            </text>

            {/* X-axis duration labels */}
            {PDC_WINDOWS_SEC.map((sec) => {
              const x = xForSec(sec);
              const inFocus = sec >= 5 && sec <= 420;
              return (
                <g key={sec}>
                  <line
                    x1={x}
                    x2={x}
                    y1={padT + chartH}
                    y2={padT + chartH + 4}
                    stroke="rgba(82, 82, 91, 0.8)"
                  />
                  <text
                    x={x}
                    y={padT + chartH + 18}
                    textAnchor="middle"
                    className={`text-[10px] tabular-nums ${
                      inFocus ? "fill-amber-200/80 font-medium" : "fill-zinc-500"
                    }`}
                  >
                    {DURATION_LABELS[sec] ?? `${sec}s`}
                  </text>
                </g>
              );
            })}

            {/* Reference curve (All-Time Best overlay) */}
            {refPoints.length >= 2 ? (
              <path
                d={refPath}
                fill="none"
                stroke="#34d399"
                strokeWidth={2}
                strokeDasharray="5 4"
                opacity={0.85}
              />
            ) : null}

            {/* Primary area & line */}
            {primaryArea ? (
              <path d={primaryArea} fill="url(#pdcGradient)" />
            ) : null}
            {primaryPoints.length >= 2 ? (
              <path
                d={primaryPath}
                fill="none"
                stroke="#f59e0b"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}

            <defs>
              <linearGradient id="pdcGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Hover crosshair */}
            {activeSec !== null ? (
              <line
                x1={xForSec(activeSec)}
                x2={xForSec(activeSec)}
                y1={padT}
                y2={padT + chartH}
                stroke="rgba(255, 255, 255, 0.35)"
                strokeWidth={1}
              />
            ) : null}

            {/* Reference dots */}
            {refPoints.map((pt) => (
              <circle
                key={`ref-${pt.sec}`}
                cx={xForSec(pt.sec)}
                cy={yForVal(pt.displayVal)}
                r={hoveredSec === pt.sec ? 4.5 : 2.8}
                fill="#10b981"
                stroke="#09090b"
                strokeWidth={1.2}
              />
            ))}

            {/* Primary dots & interactive hit zones */}
            {PDC_WINDOWS_SEC.map((sec) => {
              const pt = primaryPoints.find((p) => p.sec === sec);
              const refPt = refPoints.find((p) => p.sec === sec);
              if (!pt && !refPt) return null;

              const cx = xForSec(sec);
              const isPr =
                pt && refPt && Math.round(pt.watts) >= Math.round(refPt.watts);
              const isHovered = hoveredSec === sec;

              return (
                <g
                  key={`pt-${sec}`}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredSec(sec)}
                >
                  <rect
                    x={cx - 18}
                    y={padT}
                    width={36}
                    height={chartH + 20}
                    fill="transparent"
                  />
                  {pt ? (
                    <circle
                      cx={cx}
                      cy={yForVal(pt.displayVal)}
                      r={isHovered ? 6 : isPr ? 5 : 4}
                      fill={isPr ? "#34d399" : "#fbbf24"}
                      stroke="#09090b"
                      strokeWidth={1.5}
                    />
                  ) : null}
                </g>
              );
            })}
          </svg>

          {/* Legend & hover bar */}
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/70 px-2 pt-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-3 text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                {primaryLabel}
              </span>
              {referencePdc && refPoints.length > 0 ? (
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-3.5 border-t-2 border-dashed border-emerald-400" />
                  {referenceLabel}
                </span>
              ) : null}
            </div>

            {activeSec !== null ? (
              <div className="flex flex-wrap items-center gap-2 tabular-nums text-zinc-200">
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-semibold text-amber-300">
                  {DURATION_LABELS[activeSec] ?? `${activeSec} s`}
                </span>
                {activePrimaryW !== undefined ? (
                  <>
                    <span className="font-semibold">
                      {formatVal(activePrimaryW)}
                    </span>
                    <span className="text-zinc-500">
                      ({Math.round((activePrimaryW / safeFtp) * 100)} % FTP)
                    </span>
                  </>
                ) : null}
                {activeRefW !== undefined ? (
                  <span className="text-emerald-400">
                    Best: {formatVal(activeRefW)}
                  </span>
                ) : null}
                {activeMeta ? (
                  <span className="max-w-[200px] truncate text-zinc-400">
                    · {activeMeta.sessionTitle} (
                    {new Date(activeMeta.startedAt).toLocaleDateString("de-CH")})
                  </span>
                ) : null}
              </div>
            ) : (
              <span className="text-zinc-500">
                Mit der Maus über einen Punkt fahren für Details
              </span>
            )}
          </div>
        </div>
      )}

      {showMilestones ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {MILESTONES.map((m) => {
            const w = primaryPdc[String(m.sec)];
            const refW = referencePdc?.[String(m.sec)];
            const isPr =
              w !== undefined &&
              refW !== undefined &&
              Math.round(w) >= Math.round(refW);
            const meta = primaryMeta?.[String(m.sec)];

            return (
              <div
                key={m.sec}
                className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3 py-2"
              >
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-500">
                  <span>
                    {m.label} · {m.sub}
                  </span>
                  {isPr ? (
                    <span className="rounded bg-emerald-500/20 px-1 py-0.2 text-[9px] font-bold text-emerald-300">
                      PR
                    </span>
                  ) : null}
                </div>
                <div className="mt-1 tabular-nums text-base font-bold text-amber-300">
                  {typeof w === "number" ? formatVal(w) : "—"}
                </div>
                <div className="tabular-nums text-[10px] text-zinc-500">
                  {typeof w === "number"
                    ? unit === "wkg"
                      ? `${Math.round(w)} W · ${Math.round((w / safeFtp) * 100)} % FTP`
                      : `${(w / safeWeight).toFixed(2)} W/kg · ${Math.round((w / safeFtp) * 100)} % FTP`
                    : meta
                      ? meta.sessionTitle
                      : "Noch kein Wert"}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
