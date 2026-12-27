export interface TrainingZone {
  zone: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  shortLabel: string;
  name: string;
  minPct: number;
  maxPct: number | null;
  minWatts: number;
  maxWatts: number | null;
  colorClass: string;
  barColor: string;
}

const ZONE_DEFS: ReadonlyArray<{
  zone: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  shortLabel: string;
  name: string;
  minPct: number;
  maxPct: number | null;
  colorClass: string;
  barColor: string;
}> = [
  {
    zone: 1,
    shortLabel: "Z1",
    name: "Aktive Regeneration",
    minPct: 0,
    maxPct: 55,
    colorClass: "text-zinc-300 bg-zinc-500/20 border-zinc-500/40",
    barColor: "#71717a",
  },
  {
    zone: 2,
    shortLabel: "Z2",
    name: "Grundlagenausdauer",
    minPct: 56,
    maxPct: 75,
    colorClass: "text-sky-300 bg-sky-500/20 border-sky-500/40",
    barColor: "#38bdf8",
  },
  {
    zone: 3,
    shortLabel: "Z3",
    name: "Tempo",
    minPct: 76,
    maxPct: 90,
    colorClass: "text-emerald-300 bg-emerald-500/20 border-emerald-500/40",
    barColor: "#34d399",
  },
  {
    zone: 4,
    shortLabel: "Z4",
    name: "Schwelle (Sweetspot / FTP)",
    minPct: 91,
    maxPct: 105,
    colorClass: "text-amber-300 bg-amber-500/20 border-amber-500/40",
    barColor: "#fbbf24",
  },
  {
    zone: 5,
    shortLabel: "Z5",
    name: "VO2max",
    minPct: 106,
    maxPct: 120,
    colorClass: "text-orange-300 bg-orange-500/20 border-orange-500/40",
    barColor: "#fb923c",
  },
  {
    zone: 6,
    shortLabel: "Z6",
    name: "Anaerobe Kapazität",
    minPct: 121,
    maxPct: 150,
    colorClass: "text-rose-300 bg-rose-500/20 border-rose-500/40",
    barColor: "#fb7185",
  },
  {
    zone: 7,
    shortLabel: "Z7",
    name: "Neuromuskulär / Sprint",
    minPct: 151,
    maxPct: null,
    colorClass: "text-red-200 bg-red-500/25 border-red-500/50",
    barColor: "#ef4444",
  },
];

export function computeTrainingZones(ftpWatts: number): TrainingZone[] {
  const safeFtp = Math.max(50, Math.round(ftpWatts));
  return ZONE_DEFS.map((def) => ({
    ...def,
    minWatts: def.zone === 1 ? 0 : Math.round((safeFtp * def.minPct) / 100),
    maxWatts:
      def.maxPct === null ? null : Math.round((safeFtp * def.maxPct) / 100),
  }));
}

export function getZoneForPower(
  powerWatts: number,
  ftpWatts: number,
): TrainingZone {
  const zones = computeTrainingZones(ftpWatts);
  const safeFtp = Math.max(50, Math.round(ftpWatts));
  const pct = (Math.max(0, powerWatts) / safeFtp) * 100;

  if (pct <= 55) return zones[0];
  if (pct <= 75) return zones[1];
  if (pct <= 90) return zones[2];
  if (pct <= 105) return zones[3];
  if (pct <= 120) return zones[4];
  if (pct <= 150) return zones[5];
  return zones[6];
}
