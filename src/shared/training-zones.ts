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
    colorClass: "text-[#a1a1a6] bg-[#ededed]/[0.06] border-[#ededed]/[0.12]",
    barColor: "#6e6e77",
  },
  {
    zone: 2,
    shortLabel: "Z2",
    name: "Grundlagenausdauer",
    minPct: 56,
    maxPct: 75,
    colorClass: "text-[#7cb7e8] bg-[#569cd6]/[0.12] border-[#569cd6]/[0.26]",
    barColor: "#569cd6",
  },
  {
    zone: 3,
    shortLabel: "Z3",
    name: "Tempo",
    minPct: 76,
    maxPct: 90,
    colorClass: "text-[#4cc38a] bg-[#4cc38a]/[0.12] border-[#4cc38a]/[0.26]",
    barColor: "#4cc38a",
  },
  {
    zone: 4,
    shortLabel: "Z4",
    name: "Schwelle (Sweetspot / FTP)",
    minPct: 91,
    maxPct: 105,
    colorClass: "text-[#eab308] bg-[#eab308]/[0.12] border-[#eab308]/[0.28]",
    barColor: "#eab308",
  },
  {
    zone: 5,
    shortLabel: "Z5",
    name: "VO2max",
    minPct: 106,
    maxPct: 120,
    colorClass: "text-[#f09a64] bg-[#e87d3e]/[0.12] border-[#e87d3e]/[0.28]",
    barColor: "#e87d3e",
  },
  {
    zone: 6,
    shortLabel: "Z6",
    name: "Anaerobe Kapazität",
    minPct: 121,
    maxPct: 150,
    colorClass: "text-[#ee818a] bg-[#e55b66]/[0.12] border-[#e55b66]/[0.28]",
    barColor: "#e55b66",
  },
  {
    zone: 7,
    shortLabel: "Z7",
    name: "Neuromuskulär / Sprint",
    minPct: 151,
    maxPct: null,
    colorClass: "text-[#f07579] bg-[#e5484d]/[0.14] border-[#e5484d]/[0.3]",
    barColor: "#e5484d",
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
