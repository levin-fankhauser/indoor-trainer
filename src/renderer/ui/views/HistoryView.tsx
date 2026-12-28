import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Download,
  Search,
  Trash2,
} from "lucide-react";
import type {
  FtpHistoryRecord,
  SessionRecord,
  SessionSampleRecord,
} from "@shared/types";
import { formatDuration } from "@shared/workout-presets";
import {
  computeBestPdcAcrossSessions,
  computeNormalizedPower,
  computeZoneDistribution,
} from "../../engine/metrics";
import { useAppStore } from "../../store/app-store";
import { StatusDot } from "../components/Keycap";
import {
  PowerDurationChart,
  type PdcUnit,
} from "../components/PowerDurationChart";
import { SessionTelemetryChart } from "../components/SessionTelemetryChart";

type TimeframeKey = "30d" | "90d" | "all";

const TIMEFRAME_LABELS: Record<TimeframeKey, string> = {
  "30d": "30 Tage",
  "90d": "90 Tage",
  all: "Gesamt",
};

const FTP_SOURCE_LABELS: Record<string, string> = {
  manual: "Manuell",
  ramp: "Ramp-Test",
  ftp20: "20-min-Test",
};

export function HistoryView() {
  const sessions = useAppStore((s) => s.sessions);
  const ftpHistory = useAppStore((s) => s.ftpHistory);
  const settings = useAppStore((s) => s.settings);
  const selectedSessionId = useAppStore((s) => s.selectedHistorySessionId);
  const setSelectedSessionId = useAppStore((s) => s.setSelectedHistorySessionId);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const deleteSession = useAppStore((s) => s.deleteSession);

  const [timeframe, setTimeframe] = useState<TimeframeKey>("all");
  const [pdcUnit, setPdcUnit] = useState<PdcUnit>("watts");
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);

  const [detailSamples, setDetailSamples] = useState<SessionSampleRecord[]>([]);
  const [loadingSamples, setLoadingSamples] = useState(false);

  const weightKg = settings?.weightKg ?? 75;
  const ftpWatts = settings?.ftpWatts ?? 250;

  const selectedSession: SessionRecord | null = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? null,
    [sessions, selectedSessionId],
  );

  useEffect(() => {
    if (!selectedSession) {
      setDetailSamples([]);
      return;
    }

    let cancelled = false;
    setLoadingSamples(true);
    window.dbApi.sessions
      .getSamples(selectedSession.id)
      .then((rows) => {
        if (!cancelled) {
          setDetailSamples(rows);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDetailSamples([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingSamples(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSession]);

  const allTimeBestEntries = useMemo(
    () => computeBestPdcAcrossSessions(sessions),
    [sessions],
  );

  const allTimeBestWatts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(allTimeBestEntries)) {
      out[k] = v.watts;
    }
    return out;
  }, [allTimeBestEntries]);

  const timeframeBestEntries = useMemo(() => {
    if (timeframe === "all") return allTimeBestEntries;
    const days = timeframe === "30d" ? 30 : 90;
    const sinceMs = Date.now() - days * 86_400_000;
    return computeBestPdcAcrossSessions(sessions, sinceMs);
  }, [sessions, timeframe, allTimeBestEntries]);

  const timeframeBestWatts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(timeframeBestEntries)) {
      out[k] = v.watts;
    }
    return out;
  }, [timeframeBestEntries]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => s.title.toLowerCase().includes(q));
  }, [sessions, searchQuery]);

  const totalTrainingSec = useMemo(
    () => sessions.reduce((sum, s) => sum + (s.durationSec || 0), 0),
    [sessions],
  );

  const handleExportFit = async (
    sessionId: string,
    e?: React.MouseEvent,
  ) => {
    e?.stopPropagation();
    setExportingId(sessionId);
    setExportStatus(null);
    try {
      const res = await window.exportApi.exportSessionFit(sessionId);
      if (res.saved) {
        setExportStatus({
          type: "ok",
          text: res.filePath
            ? `FIT exportiert: ${res.filePath}`
            : ".fit-Datei gespeichert",
        });
      } else if (res.error) {
        setExportStatus({ type: "error", text: res.error });
      }
    } catch (err) {
      setExportStatus({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setExportingId(null);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    await deleteSession(sessionId);
    setConfirmDeleteId(null);
  };

  // Detail View
  if (selectedSession) {
    const sprints = selectedSession.summary?.sprints ?? [];
    const laps = selectedSession.summary?.laps ?? [];
    const sessionPdc = selectedSession.summary?.pdcWatts ?? {};
    const firstSprintPeak = sprints[0]?.peakWatts ?? 0;

    const normalizedPower = computeNormalizedPower(
      detailSamples.map((s) => s.powerW ?? 0),
    );
    const maxTorqueNm = detailSamples.reduce<number | null>((max, s) => {
      if (s.torqueNm === null || !Number.isFinite(s.torqueNm)) return max;
      return max === null || s.torqueNm > max ? s.torqueNm : max;
    }, null);
    const zoneDist = computeZoneDistribution(
      detailSamples,
      selectedSession.ftpAtTime || ftpWatts,
    );
    const showFatigue =
      sprints.length > 0 || selectedSession.fatigueIndexPct !== null;

    return (
      <div className="mx-auto max-w-[1440px] space-y-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                setSelectedSessionId(null);
                setConfirmDeleteId(null);
                setExportStatus(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#a1a1a6] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#ededed]"
            >
              <ArrowLeft strokeWidth={1.5} className="h-4 w-4" />
              <span>Zurück zur Übersicht</span>
            </button>
            <h1 className="text-[28px] leading-[1.15] font-medium text-[#ededed]">
              {selectedSession.title}
            </h1>
            <p className="font-mono text-xs tabular-nums text-[#85858b]">
              {new Date(selectedSession.startedAt).toLocaleString("de-CH")} · FTP{" "}
              <span className="text-[#a1a1a6]">
                {selectedSession.ftpAtTime} W
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingId === selectedSession.id}
              onClick={() => void handleExportFit(selectedSession.id)}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#ededed] px-4 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white active:scale-[0.98] disabled:opacity-50"
            >
              <Download strokeWidth={1.5} className="h-4 w-4" />
              <span>
                {exportingId === selectedSession.id
                  ? "Exportiert"
                  : ".fit exportieren"}
              </span>
            </button>
            {confirmDeleteId === selectedSession.id ? (
              <div className="flex h-9 items-center gap-2 rounded-lg border border-[#e5484d]/30 bg-[#e5484d]/10 px-3">
                <span className="text-xs text-[#f3a3a6]">Löschen?</span>
                <button
                  type="button"
                  onClick={() => void handleDeleteSession(selectedSession.id)}
                  className="h-7 rounded-[4px] bg-[#c62a2f] px-2.5 text-xs font-medium text-white hover:opacity-90"
                >
                  Löschen
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="h-7 rounded-[4px] bg-[#232325] px-2.5 text-xs text-[#ededed] hover:bg-[#2c2c2f]"
                >
                  Abbrechen
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(selectedSession.id)}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#ededed]/[0.08] bg-[#19191b] px-3 text-xs font-medium text-[#a1a1a6] transition-[border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#e5484d]/40 hover:text-[#f3a3a6]"
              >
                <Trash2 strokeWidth={1.5} className="h-4 w-4" />
                <span>Löschen</span>
              </button>
            )}
          </div>
        </div>

        {exportStatus ? (
          <div
            role={exportStatus.type === "error" ? "alert" : "status"}
            aria-live="polite"
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
              exportStatus.type === "error"
                ? "border-[#e5484d]/30 bg-[#e5484d]/10 text-[#f3a3a6]"
                : "border-[#ededed]/[0.08] bg-[#19191b] text-[#ededed]"
            }`}
          >
            <span className="inline-flex min-w-0 items-center gap-2 truncate">
              <StatusDot
                tone={exportStatus.type === "ok" ? "positive" : "negative"}
              />
              <span className="truncate">{exportStatus.text}</span>
            </span>
            <button
              type="button"
              onClick={() => setExportStatus(null)}
              className="ml-3 h-7 rounded-[6px] px-2 text-xs text-[#a1a1a6] hover:bg-[#232325] hover:text-[#ededed]"
            >
              Schliessen
            </button>
          </div>
        ) : null}

        {/* KPI Grid */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <KpiCard
            label="Dauer"
            value={formatDuration(selectedSession.durationSec)}
          />
          <KpiCard
            label="Ø Leistung"
            value={
              selectedSession.avgPower !== null
                ? `${Math.round(selectedSession.avgPower)} W`
                : "—"
            }
          />
          <KpiCard
            label="Normalized Power"
            value={normalizedPower !== null ? `${normalizedPower} W` : "—"}
          />
          <KpiCard
            label="Peak 1 / 5 / 10 s"
            value={
              selectedSession.maxPower1s !== null
                ? `${Math.round(selectedSession.maxPower1s)} / ${
                    selectedSession.maxPower5s !== null
                      ? Math.round(selectedSession.maxPower5s)
                      : "—"
                  } / ${
                    selectedSession.maxPower10s !== null
                      ? Math.round(selectedSession.maxPower10s)
                      : "—"
                  }`
                : "—"
            }
            accent="text-[#eab308]"
          />
          <KpiCard
            label="Ø Herzfrequenz"
            value={
              selectedSession.avgHr !== null
                ? `${Math.round(selectedSession.avgHr)} BPM`
                : "—"
            }
          />
          <KpiCard
            label="Ø Trittfrequenz"
            value={
              selectedSession.avgCadence !== null
                ? `${Math.round(selectedSession.avgCadence)} RPM`
                : "—"
            }
          />
          <KpiCard
            label="Max Drehmoment"
            value={maxTorqueNm !== null ? `${maxTorqueNm.toFixed(1)} Nm` : "—"}
          />
          {showFatigue ? (
            <KpiCard
              label="Fatigue Index"
              value={
                selectedSession.fatigueIndexPct !== null
                  ? `${selectedSession.fatigueIndexPct.toFixed(1)} %`
                  : "—"
              }
            />
          ) : null}
          {selectedSession.summary?.ftpEstimate ? (
            <KpiCard
              label="FTP-Schätzung"
              value={`${selectedSession.summary.ftpEstimate.watts} W`}
              accent="text-[#4cc38a]"
            />
          ) : null}
        </div>

        {/* Telemetry Chart */}
        <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6">
          <div className="mb-4 text-sm font-medium text-[#ededed]">
            Trainingsverlauf (1 Hz)
          </div>
          {loadingSamples ? (
            <div className="flex h-48 items-center justify-center text-xs text-[#85858b]">
              Lade Telemetriedaten
            </div>
          ) : (
            <SessionTelemetryChart
              samples={detailSamples}
              sprints={sprints}
              laps={laps}
              height={280}
            />
          )}
        </section>

        {/* Asymmetric PDC + Zone Distribution */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6 xl:col-span-7">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-medium text-[#ededed]">
                Power-Duration-Curve vs. All-Time Best
              </div>
              <UnitToggle unit={pdcUnit} onChange={setPdcUnit} />
            </div>
            <PowerDurationChart
              primaryPdc={sessionPdc}
              referencePdc={allTimeBestWatts}
              unit={pdcUnit}
              weightKg={weightKg}
              ftpWatts={selectedSession.ftpAtTime || ftpWatts}
              height={260}
              primaryLabel="Diese Einheit"
              referenceLabel="All-Time Best"
            />
          </section>

          <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6 xl:col-span-5">
            <div className="mb-4 flex items-baseline justify-between gap-2">
              <div className="text-sm font-medium text-[#ededed]">
                Zonenverteilung
              </div>
              <span className="font-mono text-xs tabular-nums text-[#85858b]">
                FTP {selectedSession.ftpAtTime} W
              </span>
            </div>
            {detailSamples.length > 0 ? (
              <div className="space-y-3">
                {zoneDist.map((z) => (
                  <div
                    key={z.zone}
                    className="grid grid-cols-[28px_1fr_52px_52px] items-center gap-3 text-xs"
                  >
                    <span className="font-mono font-medium text-[#ededed]">
                      {z.shortLabel}
                    </span>
                    <div className="space-y-1">
                      <div className="truncate text-[#a1a1a6]">{z.name}</div>
                      <div className="h-1.5 w-full overflow-hidden rounded-[4px] bg-[#232325]">
                        <div
                          className="h-full w-full origin-left rounded-[4px] transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
                          style={{
                            transform: `scaleX(${Math.min(1, z.pct / 100)})`,
                            backgroundColor: z.barColor,
                          }}
                        />
                      </div>
                    </div>
                    <span className="text-right font-mono tabular-nums text-[#ededed]">
                      {formatDuration(z.seconds)}
                    </span>
                    <span className="text-right font-mono tabular-nums text-[#85858b]">
                      {z.pct.toFixed(1)} %
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-[#85858b]">
                Keine Samples für die Zonenverteilung vorhanden
              </div>
            )}
          </section>
        </div>

        {/* Sprints table */}
        {sprints.length > 0 ? (
          <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6">
            <div className="mb-4 flex items-baseline gap-2">
              <span className="text-sm font-medium text-[#ededed]">
                Sprints &amp; Explosivität
              </span>
              <span className="font-mono text-xs tabular-nums text-[#85858b]">
                {sprints.length}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#ededed]/[0.08] text-xs text-[#85858b]">
                  <tr>
                    <th className="py-2 pr-3 font-normal">#</th>
                    <th className="py-2 pr-3 font-normal">Bezeichnung</th>
                    <th className="py-2 pr-3 text-right font-normal">Start</th>
                    <th className="py-2 pr-3 text-right font-normal">Peak</th>
                    <th className="py-2 pr-3 text-right font-normal">
                      vs. Sprint 1
                    </th>
                    <th className="py-2 pr-3 text-right font-normal">
                      Time-to-Peak
                    </th>
                    <th className="py-2 text-right font-normal">Dauer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ededed]/[0.06]">
                  {sprints.map((sp) => {
                    const dropPct =
                      firstSprintPeak > 0
                        ? ((sp.peakWatts - firstSprintPeak) / firstSprintPeak) *
                          100
                        : 0;
                    return (
                      <tr key={sp.index}>
                        <td className="py-3 pr-3 font-mono tabular-nums text-[#85858b]">
                          {sp.index}
                        </td>
                        <td className="py-3 pr-3 font-medium text-[#ededed]">
                          {sp.label ?? `Sprint ${sp.index}`}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#a1a1a6]">
                          {sp.startElapsedSec !== undefined
                            ? formatDuration(sp.startElapsedSec)
                            : "—"}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono font-medium tabular-nums text-[#eab308]">
                          {sp.peakWatts} W
                        </td>
                        <td
                          className={`py-3 pr-3 text-right font-mono tabular-nums ${
                            sp.index === 1
                              ? "text-[#85858b]"
                              : dropPct < -5
                                ? "text-[#f07579]"
                                : dropPct > 0
                                  ? "text-[#4cc38a]"
                                  : "text-[#a1a1a6]"
                          }`}
                        >
                          {sp.index === 1
                            ? "Basis"
                            : `${dropPct > 0 ? "+" : ""}${dropPct.toFixed(1)} %`}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#a1a1a6]">
                          {sp.timeToPeakSec !== null
                            ? `${sp.timeToPeakSec} s`
                            : "—"}
                        </td>
                        <td className="py-3 text-right font-mono tabular-nums text-[#85858b]">
                          {sp.durationSec} s
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {/* Manual laps */}
        {laps.length > 0 ? (
          <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6">
            <div className="mb-4 flex items-baseline gap-2">
              <span className="text-sm font-medium text-[#ededed]">
                Manuelle Runden-Marker
              </span>
              <span className="font-mono text-xs tabular-nums text-[#85858b]">
                {laps.length}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {laps.map((lap) => (
                <div
                  key={lap.index}
                  className="rounded-lg border border-[#ededed]/[0.08] bg-[#141415] px-3 py-2 font-mono text-xs tabular-nums"
                >
                  <span className="text-[#ededed]">Lap {lap.index}</span>
                  <span className="mx-2 text-[#ededed]/20">·</span>
                  <span className="text-[#85858b]">
                    {formatDuration(lap.elapsedSec)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    );
  }

  // Overview View
  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div>
        <h1 className="text-[28px] leading-[1.15] font-medium text-[#ededed]">
          Historie
        </h1>
        <p className="mt-1 text-sm text-[#a1a1a6]">
          Power-Duration-Curve, Einheiten und FTP-Verlauf
        </p>
      </div>

      {/* Compact 3-stat row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Einheiten" value={String(sessions.length)} />
        <StatCard
          label="Trainingszeit"
          value={formatDuration(totalTrainingSec)}
        />
        <StatCard
          label="Aktuelle FTP"
          value={`${ftpWatts} W`}
          accent="text-[#eab308]"
        />
      </div>

      {exportStatus ? (
        <div
          role={exportStatus.type === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
            exportStatus.type === "error"
              ? "border-[#e5484d]/30 bg-[#e5484d]/10 text-[#f3a3a6]"
              : "border-[#ededed]/[0.08] bg-[#19191b] text-[#ededed]"
          }`}
        >
          <span className="inline-flex min-w-0 items-center gap-2 truncate">
            <StatusDot
              tone={exportStatus.type === "ok" ? "positive" : "negative"}
            />
            <span className="truncate">{exportStatus.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setExportStatus(null)}
            className="ml-3 h-7 rounded-[6px] px-2 text-xs text-[#a1a1a6] hover:bg-[#232325] hover:text-[#ededed]"
          >
            Schliessen
          </button>
        </div>
      ) : null}

      {/* Asymmetric data row: Main PDC chart + narrow FTP history */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6 xl:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-medium text-[#ededed]">
              Power-Duration-Curve
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-[#ededed]/[0.08] bg-[#0f0f10] p-1 text-xs">
                {(["30d", "90d", "all"] as TimeframeKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTimeframe(key)}
                    className={`rounded-[4px] px-2.5 py-1 font-medium transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      timeframe === key
                        ? "bg-[#232325] text-[#ededed]"
                        : "text-[#a1a1a6] hover:text-[#ededed]"
                    }`}
                  >
                    {TIMEFRAME_LABELS[key]}
                  </button>
                ))}
              </div>
              <UnitToggle unit={pdcUnit} onChange={setPdcUnit} />
            </div>
          </div>

          <PowerDurationChart
            primaryPdc={timeframeBestWatts}
            primaryMeta={timeframeBestEntries}
            unit={pdcUnit}
            weightKg={weightKg}
            ftpWatts={ftpWatts}
            height={280}
            primaryLabel={`Bestwerte (${TIMEFRAME_LABELS[timeframe]})`}
          />
        </section>

        <section className="flex flex-col rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6 xl:col-span-4">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <span className="text-sm font-medium text-[#ededed]">
              FTP-Verlauf
            </span>
            <span className="font-mono text-xs tabular-nums text-[#85858b]">
              {ftpHistory.length}
            </span>
          </div>

          {ftpHistory.length === 0 ? (
            <div className="text-xs text-[#85858b]">
              Noch keine FTP-Einträge vorhanden
            </div>
          ) : (
            <div className="flex flex-1 flex-col gap-4">
              {ftpHistory.length >= 2 ? (
                <FtpSparkline entries={ftpHistory} />
              ) : null}
              <div className="max-h-60 divide-y divide-[#ededed]/[0.06] overflow-y-auto">
                {ftpHistory.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono tabular-nums text-[#a1a1a6]">
                        {new Date(entry.recordedAt).toLocaleDateString("de-CH")}
                      </div>
                      <div className="text-[#85858b]">
                        {FTP_SOURCE_LABELS[entry.source] ?? entry.source}
                      </div>
                    </div>
                    <span className="font-mono text-sm font-medium tabular-nums text-[#ededed]">
                      {entry.ftpWatts} W
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Sessions list */}
      <section className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-medium text-[#ededed]">
              Absolvierte Einheiten
            </span>
            <span className="font-mono text-xs tabular-nums text-[#85858b]">
              {filteredSessions.length}
            </span>
          </div>

          {sessions.length > 0 ? (
            <label className="flex h-8 items-center gap-2 rounded-lg border border-[#ededed]/35 bg-[#141415] px-2.5 text-xs text-[#a1a1a6]">
              <Search strokeWidth={1.5} className="h-4 w-4" />
              <input
                type="text"
                aria-label="Einheiten durchsuchen"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Suchen"
                className="w-40 bg-transparent text-[#ededed] placeholder:text-[#85858b]"
              />
            </label>
          ) : null}
        </div>

        {sessions.length === 0 ? (
          <div className="space-y-4 rounded-xl border border-dashed border-[#ededed]/[0.14] py-12 text-center">
            <div className="text-sm text-[#a1a1a6]">
              Noch keine Einheiten aufgezeichnet. Starte ein Workout, um deine
              Leistung im 1-Hz-Raster zu analysieren.
            </div>
            <button
              type="button"
              onClick={() => setActiveView("workouts")}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#ededed] px-4 text-xs font-medium text-[#0f0f10] transition-[background-color] duration-150 hover:bg-white"
            >
              <span>Zu den Workouts</span>
            </button>
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#ededed]/[0.1] py-10 text-center text-xs text-[#85858b]">
            Keine Einheit passt zu „{searchQuery}“
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#ededed]/[0.08] text-xs text-[#85858b]">
                <tr>
                  <th className="py-2 pr-4 font-normal">Einheit</th>
                  <th className="py-2 pr-3 text-right font-normal">Dauer</th>
                  <th className="py-2 pr-3 text-right font-normal">Ø W</th>
                  <th className="py-2 pr-3 text-right font-normal">
                    Peak 1 / 5 / 10 s
                  </th>
                  <th className="py-2 pr-3 text-right font-normal">Ø HR</th>
                  <th className="py-2 pr-3 text-right font-normal">Fatigue</th>
                  <th className="py-2 text-right font-normal">Aktionen</th>
                </tr>
              </thead>
              <tbody
                data-nav-zone="history-list"
                className="divide-y divide-[#ededed]/[0.06]"
              >
                {filteredSessions.map((session) => (
                  <tr
                    key={session.id}
                    tabIndex={0}
                    data-nav-item="true"
                    onClick={() => {
                      setExportStatus(null);
                      setConfirmDeleteId(null);
                      setSelectedSessionId(session.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setExportStatus(null);
                        setConfirmDeleteId(null);
                        setSelectedSessionId(session.id);
                      }
                    }}
                    className="cursor-pointer transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#232325]/70"
                  >
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-1.5 font-medium text-[#ededed]">
                        <span>{session.title}</span>
                        <ChevronRight
                          strokeWidth={1.5}
                          className="h-4 w-4 text-[#85858b]"
                        />
                      </div>
                      <div className="mt-0.5 font-mono text-xs tabular-nums text-[#85858b]">
                        {new Date(session.startedAt).toLocaleString("de-CH")}
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#a1a1a6]">
                      {formatDuration(session.durationSec)}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono font-medium tabular-nums text-[#ededed]">
                      {session.avgPower !== null
                        ? `${Math.round(session.avgPower)} W`
                        : "—"}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#eab308]">
                      {session.maxPower1s !== null
                        ? `${Math.round(session.maxPower1s)} / ${
                            session.maxPower5s !== null
                              ? Math.round(session.maxPower5s)
                              : "—"
                          } / ${
                            session.maxPower10s !== null
                              ? Math.round(session.maxPower10s)
                              : "—"
                          }`
                        : "—"}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#a1a1a6]">
                      {session.avgHr !== null
                        ? `${Math.round(session.avgHr)} BPM`
                        : "—"}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#a1a1a6]">
                      {session.fatigueIndexPct !== null
                        ? `${session.fatigueIndexPct.toFixed(1)} %`
                        : "—"}
                    </td>
                    <td
                      className="py-3 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={exportingId === session.id}
                          onClick={(e) => void handleExportFit(session.id, e)}
                          className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-[#ededed]/[0.08] bg-[#141415] px-2 font-mono text-xs text-[#ededed] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#ededed]/[0.18] hover:bg-[#232325] disabled:opacity-50"
                          title="Als .fit exportieren"
                        >
                          <Download strokeWidth={1.5} className="h-4 w-4 text-[#85858b]" />
                          <span>.fit</span>
                        </button>
                        {confirmDeleteId === session.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleDeleteSession(session.id)}
                              className="h-7 rounded-[6px] bg-[#c62a2f] px-2.5 text-xs font-medium text-white hover:opacity-90"
                            >
                              Löschen
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-7 rounded-[6px] bg-[#232325] px-2.5 text-xs text-[#ededed] hover:bg-[#2c2c2f]"
                            >
                              Abbrechen
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Einheit ${session.title} löschen`}
                            onClick={() => setConfirmDeleteId(session.id)}
                            className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#ededed]/[0.1] bg-[#141415] text-[#a1a1a6] transition-[border-color,color] duration-150 ease-(--ease-ui) hover:border-[#e5484d]/45 hover:text-[#f3a3a6]"
                            title="Einheit löschen"
                          >
                            <Trash2 strokeWidth={1.5} className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function UnitToggle({
  unit,
  onChange,
}: {
  unit: PdcUnit;
  onChange: (next: PdcUnit) => void;
}) {
  return (
    <div className="flex rounded-lg border border-[#ededed]/[0.08] bg-[#0f0f10] p-1 text-xs">
      <button
        type="button"
        onClick={() => onChange("watts")}
        className={`rounded-[4px] px-2.5 py-1 font-medium transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          unit === "watts"
            ? "bg-[#232325] text-[#ededed]"
            : "text-[#a1a1a6] hover:text-[#ededed]"
        }`}
      >
        Watt
      </button>
      <button
        type="button"
        onClick={() => onChange("wkg")}
        className={`rounded-[4px] px-2.5 py-1 font-medium transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          unit === "wkg"
            ? "bg-[#232325] text-[#ededed]"
            : "text-[#a1a1a6] hover:text-[#ededed]"
        }`}
      >
        W/kg
      </button>
    </div>
  );
}

function StatCard({
  label,
  value,
  accent = "text-[#ededed]",
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-[#ededed]/[0.08] bg-[#19191b] p-5">
      <div className="text-xs text-[#85858b]">{label}</div>
      <div
        className={`mt-2 font-mono text-[28px] leading-none font-medium tabular-nums ${accent}`}
      >
        {value}
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  accent = "text-[#ededed]",
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-[#ededed]/[0.08] bg-[#19191b] p-4">
      <div className="text-xs text-[#85858b]">{label}</div>
      <div
        className={`mt-1.5 font-mono text-xl leading-none font-medium tabular-nums ${accent}`}
      >
        {value}
      </div>
    </div>
  );
}

function FtpSparkline({ entries }: { entries: FtpHistoryRecord[] }) {
  const ordered = [...entries].sort((a, b) => a.recordedAt - b.recordedAt);
  const w = 360;
  const h = 112;
  const padX = 24;
  const padY = 20;
  const minW = Math.min(...ordered.map((e) => e.ftpWatts)) - 10;
  const maxW = Math.max(...ordered.map((e) => e.ftpWatts)) + 10;
  const range = Math.max(10, maxW - minW);

  const pts = ordered.map((e, i) => {
    const x =
      padX +
      (ordered.length === 1 ? 0 : (i / (ordered.length - 1)) * (w - padX * 2));
    const y = padY + (1 - (e.ftpWatts - minW) / range) * (h - padY * 2);
    return { x, y, entry: e };
  });

  const path = pts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  return (
    <div className="rounded-xl border border-[#ededed]/[0.08] bg-[#0f0f10] p-3">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-28 w-full">
        {[0, 0.5, 1].map((t) => {
          const y = padY + t * (h - padY * 2);
          return (
            <line
              key={t}
              x1={padX}
              x2={w - padX}
              y1={y}
              y2={y}
              stroke="rgba(237,237,237,0.06)"
              strokeWidth={1}
            />
          );
        })}
        <path
          d={path}
          fill="none"
          stroke="#eab308"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {pts.map((p) => (
          <g key={p.entry.id}>
            <circle
              cx={p.x}
              cy={p.y}
              r={3.5}
              fill="#eab308"
              stroke="#0f0f10"
              strokeWidth={1.5}
            />
            <text
              x={p.x}
              y={p.y - 8}
              textAnchor="middle"
              className="fill-[#ededed] font-mono text-[12px] font-medium tabular-nums"
            >
              {p.entry.ftpWatts}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
