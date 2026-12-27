import { useState } from "react";
import { CheckCircle2, Download, Flame, History, Trophy, X, Zap } from "lucide-react";
import { computeTrainingZones } from "@shared/training-zones";
import { formatDuration } from "@shared/workout-presets";
import { workoutController } from "../../engine/workout-controller";
import { useAppStore } from "../../store/app-store";
import { useWorkoutStore } from "../../store/workout-store";

export function SessionSummaryModal() {
  const completedSummary = useWorkoutStore((s) => s.completedSummary);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const setSelectedHistorySessionId = useAppStore(
    (s) => s.setSelectedHistorySessionId,
  );
  const [applying, setApplying] = useState(false);
  const [exportingFit, setExportingFit] = useState(false);
  const [exportMessage, setExportMessage] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  if (!completedSummary) return null;

  const { title, result, oldFtpWatts, ftpTestType, ftpEstimate, ftpApplied } =
    completedSummary;
  const sprints = result.summary?.sprints ?? [];
  const showFatigue =
    sprints.length > 0 ||
    (result.fatigueIndexPct !== null && result.fatigueIndexPct !== undefined);
  const zones = ftpEstimate ? computeTrainingZones(ftpEstimate.watts) : [];
  const ftpDelta = ftpEstimate ? ftpEstimate.watts - oldFtpWatts : 0;

  const handleApplyFtp = async () => {
    setApplying(true);
    try {
      await workoutController.applyEstimatedFtp();
    } finally {
      setApplying(false);
    }
  };

  const handleClose = () => {
    setExportMessage(null);
    workoutController.dismissCompletedModal();
  };

  const handleOpenHistory = () => {
    setExportMessage(null);
    setSelectedHistorySessionId(completedSummary.sessionId);
    workoutController.dismissCompletedModal();
    setActiveView("history");
  };

  const handleExportFit = async () => {
    setExportingFit(true);
    setExportMessage(null);
    try {
      const res = await window.exportApi.exportSessionFit(
        completedSummary.sessionId,
      );
      if (res.saved) {
        setExportMessage({
          type: "ok",
          text: ".fit-Datei gespeichert.",
        });
      } else if (res.error) {
        setExportMessage({ type: "error", text: res.error });
      }
    } catch (err) {
      setExportMessage({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setExportingFit(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl">
        <div className="flex items-start justify-between border-b border-zinc-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">Session abgeschlossen</h2>
              <p className="text-xs text-zinc-400">{title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Schliessen"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiTile label="Dauer" value={formatDuration(result.durationSec)} />
            <KpiTile
              label="Ø Leistung"
              value={
                result.avgPower !== null && result.avgPower !== undefined
                  ? `${Math.round(result.avgPower)} W`
                  : "—"
              }
            />
            <KpiTile
              label="Peak 1 s"
              value={
                result.maxPower1s !== null && result.maxPower1s !== undefined
                  ? `${Math.round(result.maxPower1s)} W`
                  : "—"
              }
              accent="text-amber-300"
            />
            <KpiTile
              label="Peak 5 s"
              value={
                result.maxPower5s !== null && result.maxPower5s !== undefined
                  ? `${Math.round(result.maxPower5s)} W`
                  : "—"
              }
              accent="text-orange-300"
            />
            <KpiTile
              label="Peak 10 s"
              value={
                result.maxPower10s !== null && result.maxPower10s !== undefined
                  ? `${Math.round(result.maxPower10s)} W`
                  : "—"
              }
            />
            <KpiTile
              label="Ø Herzfrequenz"
              value={
                result.avgHr !== null && result.avgHr !== undefined
                  ? `${Math.round(result.avgHr)} BPM`
                  : "—"
              }
            />
            <KpiTile
              label="Ø Trittfrequenz"
              value={
                result.avgCadence !== null && result.avgCadence !== undefined
                  ? `${Math.round(result.avgCadence)} RPM`
                  : "—"
              }
            />
            {showFatigue ? (
              <KpiTile
                label="Fatigue Index"
                value={
                  result.fatigueIndexPct !== null &&
                  result.fatigueIndexPct !== undefined
                    ? `${result.fatigueIndexPct.toFixed(1)} %`
                    : "—"
                }
                accent="text-rose-300"
              />
            ) : null}
          </div>

          {ftpTestType && !ftpEstimate ? (
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3 text-xs text-zinc-400">
              Kein FTP-Wert berechnet:{" "}
              {ftpTestType === "ramp"
                ? "Es wurde keine vollständige 60-s-Stufe (bzw. ≥ 30 s in der ersten Stufe) aufgezeichnet."
                : "Im 20-Minuten-Testblock wurden weniger als 60 Sekunden aufgezeichnet."}
            </div>
          ) : null}

          {ftpEstimate ? (
            <section className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                    <Zap className="h-4 w-4" />
                    <span>FTP-Testergebnis</span>
                  </div>
                  <div className="mt-1 flex items-baseline gap-3">
                    <span className="tabular-nums text-3xl font-bold text-white">
                      {ftpEstimate.watts} W
                    </span>
                    <span
                      className={`tabular-nums text-sm font-semibold ${
                        ftpDelta > 0
                          ? "text-emerald-400"
                          : ftpDelta < 0
                            ? "text-rose-400"
                            : "text-zinc-400"
                      }`}
                    >
                      {ftpDelta > 0 ? "+" : ""}
                      {ftpDelta} W (bisher {oldFtpWatts} W)
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-amber-100/80">
                    {ftpEstimate.detail}
                  </p>
                </div>

                {ftpApplied ? (
                  <div className="flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Neue FTP übernommen</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={applying}
                      onClick={() => void handleApplyFtp()}
                      className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
                    >
                      {applying ? "Speichert…" : "Neuen FTP übernehmen"}
                    </button>
                    <button
                      type="button"
                      onClick={handleClose}
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
                    >
                      Alten FTP behalten
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-4 overflow-x-auto rounded-lg border border-zinc-800/80 bg-zinc-950/70">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 text-[11px] uppercase text-zinc-500">
                    <tr>
                      <th className="px-3 py-2">Zone</th>
                      <th className="px-3 py-2">Bereich</th>
                      <th className="px-3 py-2">% FTP</th>
                      <th className="px-3 py-2 text-right">Watt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {zones.map((z) => (
                      <tr key={z.zone}>
                        <td className="px-3 py-1.5">
                          <span
                            className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-bold ${z.colorClass}`}
                          >
                            {z.shortLabel}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 text-zinc-300">{z.name}</td>
                        <td className="tabular-nums px-3 py-1.5 text-zinc-400">
                          {z.maxPct === null
                            ? `> ${z.minPct - 1} %`
                            : `${z.minPct}–${z.maxPct} %`}
                        </td>
                        <td className="tabular-nums px-3 py-1.5 text-right font-semibold text-zinc-100">
                          {z.maxWatts === null
                            ? `> ${z.minWatts} W`
                            : `${z.minWatts}–${z.maxWatts} W`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {sprints.length > 0 ? (
            <section className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <Flame className="h-4 w-4 text-orange-400" />
                <span>Sprints &amp; Kommandos ({sprints.length})</span>
              </div>
              <div className="max-h-40 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 text-[11px] uppercase text-zinc-500">
                    <tr>
                      <th className="py-1.5 pr-3">#</th>
                      <th className="py-1.5 pr-3">Bezeichnung</th>
                      <th className="py-1.5 pr-3 text-right">Peak</th>
                      <th className="py-1.5 pr-3 text-right">Time-to-Peak</th>
                      <th className="py-1.5 text-right">Dauer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {sprints.map((s) => (
                      <tr key={s.index}>
                        <td className="tabular-nums py-1.5 pr-3 text-zinc-500">
                          {s.index}
                        </td>
                        <td className="py-1.5 pr-3 text-zinc-200">
                          {s.label ?? `Sprint ${s.index}`}
                        </td>
                        <td className="tabular-nums py-1.5 pr-3 text-right font-semibold text-amber-300">
                          {s.peakWatts} W
                        </td>
                        <td className="tabular-nums py-1.5 pr-3 text-right text-zinc-300">
                          {s.timeToPeakSec !== null ? `${s.timeToPeakSec} s` : "—"}
                        </td>
                        <td className="tabular-nums py-1.5 text-right text-zinc-400">
                          {s.durationSec} s
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 px-6 py-4">
          <div className="min-w-0 flex-1 text-xs">
            {exportMessage ? (
              <span
                className={
                  exportMessage.type === "ok"
                    ? "text-emerald-300"
                    : "text-rose-300"
                }
              >
                {exportMessage.text}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingFit}
              onClick={() => void handleExportFit()}
              className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exportingFit ? "Exportiert…" : ".fit exportieren"}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenHistory}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
            >
              <History className="h-3.5 w-3.5" />
              <span>Zur Historie</span>
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
            >
              Schliessen
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiTile({
  label,
  value,
  accent = "text-white",
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2.5">
      <div className="text-[11px] font-medium text-zinc-500">{label}</div>
      <div className={`tabular-nums mt-1 text-lg font-bold ${accent}`}>
        {value}
      </div>
    </div>
  );
}
