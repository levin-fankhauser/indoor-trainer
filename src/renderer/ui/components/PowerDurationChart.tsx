import { useId, useMemo, useState } from "react";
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

function toSmoothPath(pts: Array<{ x: number; y: number }>): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  if (n === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }

  const dx: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const h = pts[i + 1].x - pts[i].x;
    dx.push(h);
    d.push(h === 0 ? 0 : (pts[i + 1].y - pts[i].y) / h);
  }

  const m: number[] = new Array(n).fill(0);
  m[0] = d[0];
  m[n - 1] = d[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] === 0 || d[i] === 0 || d[i - 1] * d[i] < 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }

  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const alpha = m[i] / d[i];
      const beta = m[i + 1] / d[i];
      const sq = alpha * alpha + beta * beta;
      if (sq > 9) {
        const tau = 3 / Math.sqrt(sq);
        m[i] = tau * alpha * d[i];
        m[i + 1] = tau * beta * d[i];
      }
    }
  }

  let path = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i];
    const cp1x = pts[i].x + h / 3;
    const cp1y = pts[i].y + (m[i] * h) / 3;
    const cp2x = pts[i + 1].x - h / 3;
    const cp2y = pts[i + 1].y - (m[i + 1] * h) / 3;
    path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
  }
  return path;
}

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
  const gradId = useId();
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
  const padT = 28;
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

  const primaryPath = toSmoothPath(
    primaryPoints.map((p) => ({ x: xForSec(p.sec), y: yForVal(p.displayVal) })),
  );
  const primaryArea =
    primaryPoints.length >= 2
      ? `${primaryPath} L ${xForSec(primaryPoints[primaryPoints.length - 1].sec).toFixed(1)} ${(padT + chartH).toFixed(1)} L ${xForSec(primaryPoints[0].sec).toFixed(1)} ${(padT + chartH).toFixed(1)} Z`
      : "";
  const refPath = toSmoothPath(
    refPoints.map((p) => ({ x: xForSec(p.sec), y: yForVal(p.displayVal) })),
  );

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
    <div className="space-y-4">
      {!hasAnyData ? (
        <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-[#ededed]/[0.1] bg-[#0f0f10] text-xs text-[#85858b]">
          Noch keine Leistungsdaten für die Power-Duration-Curve vorhanden
        </div>
      ) : (
        <div className="relative rounded-xl border border-[#ededed]/[0.08] bg-[#0f0f10] p-3">
          <svg
            viewBox={`0 0 ${viewW} ${height}`}
            className="h-auto w-full select-none overflow-visible"
            onMouseLeave={() => setHoveredSec(null)}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#eab308" stopOpacity={0.18} />
                <stop offset="100%" stopColor="#eab308" stopOpacity={0} />
              </linearGradient>
            </defs>

            {/* Radball Focus Band: 5 s – 7 min */}
            <rect
              x={focusX1}
              y={padT}
              width={focusX2 - focusX1}
              height={chartH}
              fill="rgba(234, 179, 8, 0.06)"
            />
            <line
              x1={focusX1}
              x2={focusX1}
              y1={padT}
              y2={padT + chartH}
              stroke="rgba(234, 179, 8, 0.25)"
              strokeDasharray="3 3"
            />
            <line
              x1={focusX2}
              x2={focusX2}
              y1={padT}
              y2={padT + chartH}
              stroke="rgba(234, 179, 8, 0.25)"
              strokeDasharray="3 3"
            />
            <text
              x={(focusX1 + focusX2) / 2}
              y={padT - 10}
              textAnchor="middle"
              className="fill-[#eab308]/90 font-mono text-[12px]"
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
                    stroke="rgba(237, 237, 237, 0.06)"
                    strokeWidth={1}
                  />
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-[#85858b] font-mono text-[12px] tabular-nums"
                  >
                    {unit === "wkg" ? tick.toFixed(0) : tick}
                  </text>
                </g>
              );
            })}

            {/* Unit label */}
            <text
              x={padL - 8}
              y={padT - 10}
              textAnchor="end"
              className="fill-[#85858b] font-mono text-[12px]"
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
                    stroke="rgba(237, 237, 237, 0.14)"
                  />
                  <text
                    x={x}
                    y={padT + chartH + 18}
                    textAnchor="middle"
                    className={`font-mono text-[12px] tabular-nums ${
                      inFocus ? "fill-[#a1a1a6]" : "fill-[#85858b]"
                    }`}
                  >
                    {DURATION_LABELS[sec] ?? `${sec} s`}
                  </text>
                </g>
              );
            })}

            {/* Reference curve (All-Time Best overlay) */}
            {refPoints.length >= 2 ? (
              <path
                d={refPath}
                fill="none"
                stroke="#4cc38a"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                opacity={0.9}
              />
            ) : null}

            {/* Primary area & line */}
            {primaryArea ? (
              <path d={primaryArea} fill={`url(#${gradId})`} />
            ) : null}
            {primaryPoints.length >= 2 ? (
              <path
                d={primaryPath}
                fill="none"
                stroke="#eab308"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}

            {/* Hover crosshair */}
            {activeSec !== null ? (
              <line
                x1={xForSec(activeSec)}
                x2={xForSec(activeSec)}
                y1={padT}
                y2={padT + chartH}
                stroke="rgba(237, 237, 237, 0.25)"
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
                fill="#4cc38a"
                stroke="#0f0f10"
                strokeWidth={1.5}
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
                      r={isHovered ? 5.5 : isPr ? 4.5 : 3.5}
                      fill={isPr ? "#4cc38a" : "#eab308"}
                      stroke="#0f0f10"
                      strokeWidth={1.5}
                    />
                  ) : null}
                </g>
              );
            })}
          </svg>

          {/* Legend & hover bar */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#ededed]/[0.08] px-1 pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-4 text-[#85858b]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#eab308]" />
                {primaryLabel}
              </span>
              {referencePdc && refPoints.length > 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-[#4cc38a]" />
                  {referenceLabel}
                </span>
              ) : null}
            </div>

            {activeSec !== null ? (
              <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-[#ededed]">
                <span className="text-[#eab308]">
                  {DURATION_LABELS[activeSec] ?? `${activeSec} s`}
                </span>
                {activePrimaryW !== undefined ? (
                  <>
                    <span className="font-medium">
                      {formatVal(activePrimaryW)}
                    </span>
                    <span className="text-[#85858b]">
                      {Math.round((activePrimaryW / safeFtp) * 100)} % FTP
                    </span>
                  </>
                ) : null}
                {activeRefW !== undefined ? (
                  <span className="text-[#4cc38a]">
                    Best {formatVal(activeRefW)}
                  </span>
                ) : null}
                {activeMeta ? (
                  <span className="max-w-[200px] truncate text-[#85858b]">
                    · {activeMeta.sessionTitle} (
                    {new Date(activeMeta.startedAt).toLocaleDateString("de-CH")})
                  </span>
                ) : null}
              </div>
            ) : (
              <span className="text-[#85858b]">
                Punkt fokussieren für Einzelwerte
              </span>
            )}
          </div>
        </div>
      )}

      {showMilestones ? (
        <div className="grid grid-cols-2 gap-4 border-t border-[#ededed]/[0.08] pt-4 sm:grid-cols-4">
          {MILESTONES.map((m) => {
            const w = primaryPdc[String(m.sec)];
            const refW = referencePdc?.[String(m.sec)];
            const isPr =
              w !== undefined &&
              refW !== undefined &&
              Math.round(w) >= Math.round(refW);
            const meta = primaryMeta?.[String(m.sec)];

            return (
              <div key={m.sec}>
                <div className="flex items-center justify-between gap-2 text-xs text-[#85858b]">
                  <span>
                    {m.label} · {m.sub}
                  </span>
                  {isPr ? (
                    <span className="font-mono text-[#4cc38a]">Bestwert</span>
                  ) : null}
                </div>
                <div className="mt-1 font-mono text-lg leading-none font-medium tabular-nums text-[#ededed]">
                  {typeof w === "number" ? formatVal(w) : "—"}
                </div>
                <div className="mt-1 truncate font-mono text-xs tabular-nums text-[#85858b]">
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
