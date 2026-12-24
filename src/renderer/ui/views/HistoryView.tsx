import { History, TrendingUp } from "lucide-react";
import { useAppStore } from "../../store/app-store";

export function HistoryView() {
  const sessions = useAppStore((s) => s.sessions);
  const ftpHistory = useAppStore((s) => s.ftpHistory);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Historie &amp; FTP-Verlauf</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Lokale Aufzeichnungen aus SQLite. Power-Duration-Curve (5 s – 7 min) und
          .fit-Export folgen in Phase 4.
        </p>
      </div>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <TrendingUp className="h-4 w-4 text-amber-400" />
          <span>FTP-Historie ({ftpHistory.length})</span>
        </div>

        {ftpHistory.length === 0 ? (
          <div className="text-sm text-zinc-500">Noch keine FTP-Einträge vorhanden.</div>
        ) : (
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
        )}
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <History className="h-4 w-4 text-sky-400" />
          <span>Absolvierte Einheiten ({sessions.length})</span>
        </div>

        {sessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 py-10 text-center text-sm text-zinc-500">
            Noch keine Sessions aufgezeichnet. Die Session-Aufzeichnung im 1-Hz-Raster
            wird in Phase 3 aktiviert.
          </div>
        ) : (
          <div className="space-y-2">
            {sessions.map((session) => (
              <div
                key={session.id}
                className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3"
              >
                <div>
                  <div className="font-medium text-zinc-100">{session.title}</div>
                  <div className="text-xs text-zinc-500">
                    {new Date(session.startedAt).toLocaleString("de-CH")} ·{" "}
                    {Math.round(session.durationSec / 60)} min
                  </div>
                </div>
                <div className="tabular-nums text-sm font-semibold text-zinc-200">
                  {session.avgPower !== null ? `${Math.round(session.avgPower)} W Ø` : "—"}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
