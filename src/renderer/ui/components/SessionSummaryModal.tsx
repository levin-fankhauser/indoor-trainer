import { useEffect, useState } from "react";
import { CheckCircle2, Download, History, X } from "lucide-react";
import { computeTrainingZones } from "@shared/training-zones";
import { formatDuration } from "@shared/workout-presets";
import { workoutController } from "../../engine/workout-controller";
import { useAppStore } from "../../store/app-store";
import { useWorkoutStore } from "../../store/workout-store";
import { Modal } from "./Modal";

export function SessionSummaryModal() {
  const completedSummary = useWorkoutStore((s) => s.completedSummary);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const setSelectedHistorySessionId = useAppStore(
    (s) => s.setSelectedHistorySessionId,
  );
  const [applying, setApplying] = useState(false);
  const [ftpDeclined, setFtpDeclined] = useState(false);
  const [exportingFit, setExportingFit] = useState(false);
  const [exportMessage, setExportMessage] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setFtpDeclined(false);
    setExportMessage(null);
  }, [completedSummary?.sessionId]);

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
          text: ".fit-Datei gespeichert",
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
    <Modal
      open={Boolean(completedSummary)}
      onClose={handleClose}
      labelledBy="session-summary-title"
      maxWidthClass="max-w-2xl"
      zIndexClass="z-50"
    >
      <div className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-[#ededed]/[0.12] bg-[#19191b]">
        <div className="flex items-start justify-between border-b border-[#ededed]/[0.08] px-6 py-4">
          <div>
            <h2
              id="session-summary-title"
              className="text-lg font-medium text-[#ededed]"
            >
              Einheit abgeschlossen
            </h2>
            <p className="mt-0.5 text-xs text-[#a1a1a6]">{title}</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-[#a1a1a6] transition-colors duration-150 ease-(--ease-ui) hover:bg-[#232325] hover:text-[#ededed]"
            aria-label="Schliessen"
          >
            <X strokeWidth={1.5} className="h-4 w-4" />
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
              accent="text-[#eab308]"
            />
            <KpiTile
              label="Peak 5 s"
              value={
                result.maxPower5s !== null && result.maxPower5s !== undefined
                  ? `${Math.round(result.maxPower5s)} W`
                  : "—"
              }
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
              />
            ) : null}
          </div>

          {ftpTestType && !ftpEstimate ? (
            <div className="rounded-xl border border-[#ededed]/[0.08] bg-[#141415] px-4 py-3 text-xs text-[#a1a1a6]">
              Kein FTP-Wert berechnet:{" "}
              {ftpTestType === "ramp"
                ? "Es wurde keine vollständige 60-s-Stufe (bzw. ≥ 30 s in der ersten Stufe) aufgezeichnet"
                : "Im 20-Minuten-Testblock wurden weniger als 60 Sekunden aufgezeichnet"}
            </div>
          ) : null}

          {ftpEstimate ? (
            <section className="rounded-xl border border-[#eab308]/35 bg-[#141415] p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-[#eab308]">
                    FTP-Testergebnis
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-3">
                    <span className="font-mono text-3xl leading-none font-medium tabular-nums text-[#ededed]">
                      {ftpEstimate.watts} W
                    </span>
                    <span
                      className={`font-mono text-xs font-medium tabular-nums ${
                        ftpDelta > 0
                          ? "text-[#4cc38a]"
                          : ftpDelta < 0
                            ? "text-[#f07579]"
                            : "text-[#a1a1a6]"
                      }`}
                    >
                      {ftpDelta > 0 ? "+" : ""}
                      {ftpDelta} W vs. {oldFtpWatts} W
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#a1a1a6]">
                    {ftpEstimate.detail}
                  </p>
                </div>

                {ftpApplied ? (
                  <div className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#4cc38a]/30 bg-[#4cc38a]/10 px-3 text-xs font-medium text-[#4cc38a]">
                    <CheckCircle2 strokeWidth={1.5} className="h-4 w-4" />
                    <span>Neue FTP übernommen</span>
                  </div>
                ) : ftpDeclined ? (
                  <div className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#ededed]/[0.12] bg-[#19191b] px-3 text-xs text-[#a1a1a6]">
                    <span>Alte FTP ({oldFtpWatts} W) beibehalten</span>
                    <button
                      type="button"
                      onClick={() => setFtpDeclined(false)}
                      className="font-medium text-[#ededed] hover:underline"
                    >
                      Ändern
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={applying}
                      onClick={() => void handleApplyFtp()}
                      className="h-9 rounded-lg bg-[#ededed] px-4 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-(--ease-ui) hover:bg-white active:scale-[0.98] disabled:opacity-50"
                    >
                      {applying ? "Speichert" : "Neue FTP übernehmen"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFtpDeclined(true)}
                      className="h-9 rounded-lg border border-[#ededed]/[0.1] bg-[#19191b] px-4 text-xs font-medium text-[#a1a1a6] transition-[border-color,color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2] hover:text-[#ededed]"
                    >
                      Alte FTP behalten
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-4 overflow-x-auto rounded-lg border border-[#ededed]/[0.08] bg-[#0f0f10]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#ededed]/[0.08] text-xs text-[#85858b]">
                    <tr>
                      <th className="px-3 py-2 font-normal">Zone</th>
                      <th className="px-3 py-2 font-normal">Bereich</th>
                      <th className="px-3 py-2 font-normal">% FTP</th>
                      <th className="px-3 py-2 text-right font-normal">Watt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ededed]/[0.06]">
                    {zones.map((z) => (
                      <tr key={z.zone}>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-flex rounded-[4px] border px-1.5 py-0.5 font-mono text-xs font-medium ${z.colorClass}`}
                          >
                            {z.shortLabel}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-[#a1a1a6]">{z.name}</td>
                        <td className="px-3 py-2 font-mono tabular-nums text-[#85858b]">
                          {z.maxPct === null
                            ? `> ${z.minPct - 1} %`
                            : `${z.minPct}–${z.maxPct} %`}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-[#ededed]">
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
            <section className="rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-4">
              <div className="mb-3 flex items-baseline gap-2">
                <span className="text-xs font-medium text-[#ededed]">
                  Sprints &amp; Kommandos
                </span>
                <span className="font-mono text-xs tabular-nums text-[#85858b]">
                  {sprints.length}
                </span>
              </div>
              <div className="max-h-40 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#ededed]/[0.08] text-xs text-[#85858b]">
                    <tr>
                      <th className="py-2 pr-3 font-normal">#</th>
                      <th className="py-2 pr-3 font-normal">Bezeichnung</th>
                      <th className="py-2 pr-3 text-right font-normal">Peak</th>
                      <th className="py-2 pr-3 text-right font-normal">
                        Time-to-Peak
                      </th>
                      <th className="py-2 text-right font-normal">Dauer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ededed]/[0.06]">
                    {sprints.map((s) => (
                      <tr key={s.index}>
                        <td className="py-2 pr-3 font-mono tabular-nums text-[#85858b]">
                          {s.index}
                        </td>
                        <td className="py-2 pr-3 text-[#ededed]">
                          {s.label ?? `Sprint ${s.index}`}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono font-medium tabular-nums text-[#eab308]">
                          {s.peakWatts} W
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums text-[#a1a1a6]">
                          {s.timeToPeakSec !== null ? `${s.timeToPeakSec} s` : "—"}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums text-[#85858b]">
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

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ededed]/[0.08] px-6 py-4">
          <div className="min-w-0 flex-1 text-xs">
            {exportMessage ? (
              <span
                role={exportMessage.type === "error" ? "alert" : "status"}
                aria-live="polite"
                className={
                  exportMessage.type === "ok"
                    ? "text-[#4cc38a]"
                    : "text-[#f07579]"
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
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.1] bg-[#232325] px-3 text-xs font-medium text-[#ededed] transition-[border-color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2] disabled:opacity-50"
            >
              <Download strokeWidth={1.5} className="h-4 w-4 text-[#a1a1a6]" />
              <span>{exportingFit ? "Exportiert" : ".fit exportieren"}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenHistory}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#ededed]/[0.1] bg-[#141415] px-3 text-xs font-medium text-[#a1a1a6] transition-[border-color,color] duration-150 ease-(--ease-ui) hover:border-[#ededed]/[0.2] hover:text-[#ededed]"
            >
              <History strokeWidth={1.5} className="h-4 w-4" />
              <span>Zur Historie</span>
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="h-9 rounded-lg bg-[#ededed] px-4 text-xs font-medium text-[#0f0f10] transition-[background-color,transform] duration-150 ease-(--ease-ui) hover:bg-white active:scale-[0.98]"
            >
              Schliessen
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function KpiTile({
  label,
  value,
  accent = "text-[#ededed]",
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-[#ededed]/[0.08] bg-[#141415] p-3">
      <div className="text-xs text-[#85858b]">{label}</div>
      <div
        className={`mt-1.5 font-mono text-lg leading-none font-medium tabular-nums ${accent}`}
      >
        {value}
      </div>
    </div>
  );
}
