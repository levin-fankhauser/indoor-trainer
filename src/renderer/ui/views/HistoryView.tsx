import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowLeft,
  ChevronRight,
  Clock,
  Download,
  Flag,
  Flame,
  History,
  Search,
  Trash2,
  TrendingUp,
  Zap,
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

export function HistoryView() {
  const sessions = useAppStore((s) => s.sessions);
  const ftpHistory = useAppStore((s) => s.ftpHistory);
  const settings = useAppStore((s) => s.settings);
  const selectedSessionId = useAppStore((s) => s.selectedHistorySessionId);
  const setSelectedSessionId = useAppStore((s) => s.setSelectedHistorySessionId);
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
            : ".fit-Datei gespeichert.",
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
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedSessionId(null);
                setConfirmDeleteId(null);
                setExportStatus(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition hover:text-zinc-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Zurück zur Übersicht</span>
            </button>
            <h1 className="text-2xl font-bold text-white">
              {selectedSession.title}
            </h1>
            <p className="text-xs text-zinc-400">
              {new Date(selectedSession.startedAt).toLocaleString("de-CH")} · FTP
              zum Trainingszeitpunkt:{" "}
              <strong className="text-zinc-200">
                {selectedSession.ftpAtTime} W
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingId === selectedSession.id}
              onClick={() => void handleExportFit(selectedSession.id)}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {exportingId === selectedSession.id
                  ? "Exportiert…"
                  : ".fit exportieren"}
              </span>
            </button>
            {confirmDeleteId === selectedSession.id ? (
              <div className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/50 px-2.5 py-1.5">
                <span className="text-xs text-rose-200">Wirklich löschen?</span>
                <button
                  type="button"
                  onClick={() => void handleDeleteSession(selectedSession.id)}
                  className="rounded bg-rose-600 px-2 py-0.5 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  Ja
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300 hover:bg-zinc-700"
                >
                  Nein
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(selectedSession.id)}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-rose-500/50 hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Löschen</span>
              </button>
            )}
          </div>
        </div>

        {exportStatus ? (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${
              exportStatus.type === "ok"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/40 bg-rose-500/10 text-rose-200"
            }`}
          >
            <span className="truncate">{exportStatus.text}</span>
            <button
              type="button"
              onClick={() => setExportStatus(null)}
              className="ml-3 text-[11px] opacity-75 hover:opacity-100"
            >
              Schliessen
            </button>
          </div>
        ) : null}

        {/* KPI Grid */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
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
            accent="text-sky-300"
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
            accent="text-amber-300"
          />
          <KpiCard
            label="Ø Herzfrequenz"
            value={
              selectedSession.avgHr !== null
                ? `${Math.round(selectedSession.avgHr)} BPM`
                : "—"
            }
            accent="text-rose-300"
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
            accent="text-orange-300"
          />
          {showFatigue ? (
            <KpiCard
              label="Fatigue Index"
              value={
                selectedSession.fatigueIndexPct !== null
                  ? `${selectedSession.fatigueIndexPct.toFixed(1)} %`
                  : "—"
              }
              accent="text-rose-300"
            />
          ) : null}
          {selectedSession.summary?.ftpEstimate ? (
            <KpiCard
              label="FTP-Schätzung"
              value={`${selectedSession.summary.ftpEstimate.watts} W`}
              accent="text-emerald-300"
            />
          ) : null}
        </div>

        {/* Telemetry Chart */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Activity className="h-4 w-4 text-amber-400" />
            <span>Trainingsverlauf (1 Hz)</span>
          </div>
          {loadingSamples ? (
            <div className="flex h-44 items-center justify-center text-xs text-zinc-500">
              Lade Telemetriedaten…
            </div>
          ) : (
            <SessionTelemetryChart
              samples={detailSamples}
              sprints={sprints}
              laps={laps}
            />
          )}
        </section>

        {/* Session PDC vs All-Time Best */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Zap className="h-4 w-4 text-amber-400" />
              <span>Power-Duration-Curve: Einheit vs. All-Time Best</span>
            </div>
            <UnitToggle unit={pdcUnit} onChange={setPdcUnit} />
          </div>
          <PowerDurationChart
            primaryPdc={sessionPdc}
            referencePdc={allTimeBestWatts}
            unit={pdcUnit}
            weightKg={weightKg}
            ftpWatts={selectedSession.ftpAtTime || ftpWatts}
            primaryLabel="Diese Einheit"
            referenceLabel="All-Time Best"
          />
        </section>

        {/* Zone Distribution */}
        {detailSamples.length > 0 ? (
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Clock className="h-4 w-4 text-sky-400" />
                <span>Zonenverteilung (Basis: {selectedSession.ftpAtTime} W FTP)</span>
              </div>
            </div>
            <div className="space-y-2">
              {zoneDist.map((z) => (
                <div
                  key={z.zone}
                  className="grid grid-cols-[56px_150px_1fr_56px_64px] items-center gap-3 text-xs"
                >
                  <span className="font-bold text-zinc-200">{z.shortLabel}</span>
                  <span className="truncate text-zinc-400">{z.name}</span>
                  <div className="h-3 overflow-hidden rounded-full bg-zinc-800/90">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, z.pct)}%`,
                        backgroundColor: z.barColor,
                      }}
                    />
                  </div>
                  <span className="tabular-nums text-right text-zinc-300">
                    {formatDuration(z.seconds)}
                  </span>
                  <span className="tabular-nums text-right text-zinc-500">
                    {z.pct.toFixed(1)} %
                  </span>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Sprints table */}
        {sprints.length > 0 ? (
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Flame className="h-4 w-4 text-orange-400" />
              <span>Sprints &amp; Explosivität ({sprints.length})</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 text-[11px] uppercase text-zinc-500">
                  <tr>
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Bezeichnung</th>
                    <th className="py-2 pr-3 text-right">Start</th>
                    <th className="py-2 pr-3 text-right">Peak</th>
                    <th className="py-2 pr-3 text-right">vs. Sprint 1</th>
                    <th className="py-2 pr-3 text-right">Time-to-Peak</th>
                    <th className="py-2 text-right">Dauer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {sprints.map((sp) => {
                    const dropPct =
                      firstSprintPeak > 0
                        ? ((sp.peakWatts - firstSprintPeak) / firstSprintPeak) *
                          100
                        : 0;
                    return (
                      <tr key={sp.index}>
                        <td className="tabular-nums py-2 pr-3 text-zinc-500">
                          {sp.index}
                        </td>
                        <td className="py-2 pr-3 font-medium text-zinc-200">
                          {sp.label ?? `Sprint ${sp.index}`}
                        </td>
                        <td className="tabular-nums py-2 pr-3 text-right text-zinc-400">
                          {sp.startElapsedSec !== undefined
                            ? formatDuration(sp.startElapsedSec)
                            : "—"}
                        </td>
                        <td className="tabular-nums py-2 pr-3 text-right font-semibold text-amber-300">
                          {sp.peakWatts} W
                        </td>
                        <td
                          className={`tabular-nums py-2 pr-3 text-right ${
                            sp.index === 1
                              ? "text-zinc-500"
                              : dropPct < -5
                                ? "text-rose-300"
                                : dropPct > 0
                                  ? "text-emerald-300"
                                  : "text-zinc-300"
                          }`}
                        >
                          {sp.index === 1
                            ? "Basis"
                            : `${dropPct > 0 ? "+" : ""}${dropPct.toFixed(1)} %`}
                        </td>
                        <td className="tabular-nums py-2 pr-3 text-right text-zinc-300">
                          {sp.timeToPeakSec !== null
                            ? `${sp.timeToPeakSec} s`
                            : "—"}
                        </td>
                        <td className="tabular-nums py-2 text-right text-zinc-400">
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
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Flag className="h-4 w-4 text-emerald-400" />
              <span>Manuelle Runden-Marker ({laps.length})</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {laps.map((lap) => (
                <div
                  key={lap.index}
                  className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-1.5 text-xs tabular-nums"
                >
                  <span className="font-semibold text-emerald-300">
                    Lap {lap.index}
                  </span>
                  <span className="mx-1.5 text-zinc-600">·</span>
                  <span className="text-zinc-300">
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
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-white">
            Historie, PDC &amp; Export
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Power-Duration-Curve mit Radball-Fokus (5 s – 7 min), Detailanalyse
            und direkter .fit-Export.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <StatChip label="Einheiten" value={String(sessions.length)} />
          <StatChip
            label="Trainingszeit"
            value={formatDuration(totalTrainingSec)}
          />
          <StatChip label="Aktuelle FTP" value={`${ftpWatts} W`} accent="text-amber-300" />
        </div>
      </div>

      {exportStatus ? (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${
            exportStatus.type === "ok"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/40 bg-rose-500/10 text-rose-200"
          }`}
        >
          <span className="truncate">{exportStatus.text}</span>
          <button
            type="button"
            onClick={() => setExportStatus(null)}
            className="ml-3 text-[11px] opacity-75 hover:opacity-100"
          >
            Schliessen
          </button>
        </div>
      ) : null}

      {/* Aggregate Power-Duration-Curve */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Zap className="h-4 w-4 text-amber-400" />
            <span>Power-Duration-Curve</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
              {(["30d", "90d", "all"] as TimeframeKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTimeframe(key)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    timeframe === key
                      ? "bg-amber-500 text-zinc-950"
                      : "text-zinc-400 hover:text-zinc-100"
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
          primaryLabel={`Bestwerte (${TIMEFRAME_LABELS[timeframe]})`}
        />
      </section>

      {/* Sessions list */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <History className="h-4 w-4 text-sky-400" />
            <span>Absolvierte Einheiten ({filteredSessions.length})</span>
          </div>

          {sessions.length > 0 ? (
            <label className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-400 focus-within:border-amber-500/60">
              <Search className="h-3.5 w-3.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Einheit suchen…"
                className="w-40 bg-transparent text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
              />
            </label>
          ) : null}
        </div>

        {sessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 py-10 text-center text-sm text-zinc-500">
            Noch keine Sessions aufgezeichnet. Starte ein Workout unter{" "}
            <strong className="text-zinc-300">Workouts</strong>, um eine Einheit
            im 1-Hz-Raster aufzuzeichnen.
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 py-8 text-center text-xs text-zinc-500">
            Keine Einheit passt zu „{searchQuery}“.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 text-[11px] uppercase text-zinc-500">
                <tr>
                  <th className="py-2 pr-4">Einheit</th>
                  <th className="py-2 pr-3 text-right">Dauer</th>
                  <th className="py-2 pr-3 text-right">Ø W</th>
                  <th className="py-2 pr-3 text-right">Peak 1/5/10 s</th>
                  <th className="py-2 pr-3 text-right">Ø HR</th>
                  <th className="py-2 pr-3 text-right">Fatigue</th>
                  <th className="py-2 text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody
                data-nav-zone="history-list"
                className="divide-y divide-zinc-800/70"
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
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setExportStatus(null);
                        setConfirmDeleteId(null);
                        setSelectedSessionId(session.id);
                      }
                    }}
                    className="cursor-pointer transition hover:bg-zinc-800/40"
                  >
                    <td className="py-2.5 pr-4">
                      <div className="flex items-center gap-1.5 font-medium text-zinc-100">
                        <span>{session.title}</span>
                        <ChevronRight className="h-3.5 w-3.5 text-zinc-600" />
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {new Date(session.startedAt).toLocaleString("de-CH")}
                      </div>
                    </td>
                    <td className="tabular-nums py-2.5 pr-3 text-right text-zinc-300">
                      {formatDuration(session.durationSec)}
                    </td>
                    <td className="tabular-nums py-2.5 pr-3 text-right font-semibold text-zinc-100">
                      {session.avgPower !== null
                        ? `${Math.round(session.avgPower)} W`
                        : "—"}
                    </td>
                    <td className="tabular-nums py-2.5 pr-3 text-right text-amber-300">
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
                    <td className="tabular-nums py-2.5 pr-3 text-right text-rose-300">
                      {session.avgHr !== null
                        ? `${Math.round(session.avgHr)} BPM`
                        : "—"}
                    </td>
                    <td className="tabular-nums py-2.5 pr-3 text-right text-zinc-300">
                      {session.fatigueIndexPct !== null
                        ? `${session.fatigueIndexPct.toFixed(1)} %`
                        : "—"}
                    </td>
                    <td
                      className="py-2.5 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={exportingId === session.id}
                          onClick={(e) => void handleExportFit(session.id, e)}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-amber-200 transition hover:border-amber-500/50 hover:bg-amber-500/15 disabled:opacity-60"
                          title="Als .fit exportieren"
                        >
                          <Download className="h-3 w-3" />
                          <span>.fit</span>
                        </button>
                        {confirmDeleteId === session.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleDeleteSession(session.id)}
                              className="rounded bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                            >
                              OK
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded bg-zinc-800 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-700"
                            >
                              ×
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(session.id)}
                            className="rounded-md border border-zinc-800 bg-zinc-950 p-1 text-zinc-500 transition hover:border-rose-500/40 hover:text-rose-300"
                            title="Einheit löschen"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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

      {/* FTP History with Sparkline */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <TrendingUp className="h-4 w-4 text-amber-400" />
          <span>FTP-Verlauf ({ftpHistory.length})</span>
        </div>

        {ftpHistory.length === 0 ? (
          <div className="text-sm text-zinc-500">
            Noch keine FTP-Einträge vorhanden.
          </div>
        ) : (
          <div className="space-y-4">
            {ftpHistory.length >= 2 ? (
              <FtpSparkline entries={ftpHistory} />
            ) : null}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-800 text-xs uppercase text-zinc-500">
                  <tr>
                    <th className="py-2 pr-4">Datum</th>
                    <th className="py-2 pr-4">FTP</th>
                    <th className="py-2">Quelle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {ftpHistory.map((entry) => (
                    <tr key={entry.id}>
                      <td className="py-2.5 pr-4 text-zinc-300">
                        {new Date(entry.recordedAt).toLocaleString("de-CH")}
                      </td>
                      <td className="tabular-nums py-2.5 pr-4 font-semibold text-amber-300">
                        {entry.ftpWatts} W
                      </td>
                      <td className="py-2.5">
                        <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs uppercase text-zinc-300">
                          {entry.source}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
    <div className="flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
      <button
        type="button"
        onClick={() => onChange("watts")}
        className={`rounded-md px-2.5 py-1 font-medium transition ${
          unit === "watts"
            ? "bg-zinc-800 text-white"
            : "text-zinc-400 hover:text-zinc-100"
        }`}
      >
        Watt
      </button>
      <button
        type="button"
        onClick={() => onChange("wkg")}
        className={`rounded-md px-2.5 py-1 font-medium transition ${
          unit === "wkg"
            ? "bg-zinc-800 text-white"
            : "text-zinc-400 hover:text-zinc-100"
        }`}
      >
        W/kg
      </button>
    </div>
  );
}

function StatChip({
  label,
  value,
  accent = "text-white",
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-right">
      <div className="text-[10px] uppercase tracking-wider text-zinc-500">
        {label}
      </div>
      <div className={`tabular-nums text-sm font-bold ${accent}`}>{value}</div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  accent = "text-white",
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-3.5 py-3">
      <div className="text-[11px] text-zinc-500">{label}</div>
      <div className={`tabular-nums mt-1 text-lg font-bold ${accent}`}>
        {value}
      </div>
    </div>
  );
}

function FtpSparkline({ entries }: { entries: FtpHistoryRecord[] }) {
  const ordered = [...entries].sort((a, b) => a.recordedAt - b.recordedAt);
  const w = 640;
  const h = 84;
  const padX = 20;
  const padY = 14;
  const minW = Math.min(...ordered.map((e) => e.ftpWatts)) - 10;
  const maxW = Math.max(...ordered.map((e) => e.ftpWatts)) + 10;
  const range = Math.max(10, maxW - minW);

  const pts = ordered.map((e, i) => {
    const x =
      padX + (ordered.length === 1 ? 0 : (i / (ordered.length - 1)) * (w - padX * 2));
    const y = padY + (1 - (e.ftpWatts - minW) / range) * (h - padY * 2);
    return { x, y, entry: e };
  });

  const path = pts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  return (
    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3 py-2">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-20 w-full">
        <path
          d={path}
          fill="none"
          stroke="#fbbf24"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {pts.map((p) => (
          <g key={p.entry.id}>
            <circle cx={p.x} cy={p.y} r={3.5} fill="#f59e0b" stroke="#09090b" strokeWidth={1.5} />
            <text
              x={p.x}
              y={p.y - 7}
              textAnchor="middle"
              className="fill-amber-200 text-[9px] font-semibold tabular-nums"
            >
              {p.entry.ftpWatts}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
