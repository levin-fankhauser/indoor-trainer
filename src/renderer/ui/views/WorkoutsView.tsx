import { Dumbbell } from "lucide-react";
import { useAppStore } from "../../store/app-store";

export function WorkoutsView() {
  const workouts = useAppStore((s) => s.workouts);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-white">Workouts</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Gespeicherte Trainingsvorlagen aus SQLite ({workouts.length}).
          </p>
        </div>
      </div>

      {workouts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-800/80 text-zinc-400">
            <Dumbbell className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-zinc-200">
            Noch keine Workouts gespeichert
          </h2>
          <p className="mt-2 max-w-md text-sm text-zinc-400">
            Die integrierten Radball-Presets (Antrittstraining, Match-Simulator Fix &amp;
            Reaktiv, Turnier-Simulation, Zone 2, Sweetspot, Over-Under, FTP-Tests) folgen
            in <span className="font-medium text-zinc-200">Phase 3</span>. Der Editor und
            der .zwo/JSON-Import kommen in{" "}
            <span className="font-medium text-zinc-200">Phase 4</span>.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {workouts.map((workout) => (
            <div
              key={workout.id}
              className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-zinc-100">{workout.name}</h3>
                <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[11px] font-medium uppercase text-zinc-400">
                  {workout.category}
                </span>
              </div>
              <div className="mt-2 text-xs text-zinc-500">
                Quelle: {workout.source} · {workout.definition.blocks.length} Blöcke
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
