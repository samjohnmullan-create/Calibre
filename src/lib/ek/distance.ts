// Real-world distance for fictional maps. A map stores `span_km` = width of the image in km.
// Child maps without their own span inherit: parent span × width of their coverage in parent coords.
import type { Pt } from "./geometry";

export type DistUnit = "km" | "mi" | "lg";
export const UNITS: { id: DistUnit; label: string; perKm: number }[] = [
  { id: "km", label: "km", perKm: 1 }, { id: "mi", label: "miles", perKm: 0.621371 }, { id: "lg", label: "leagues", perKm: 1 / 4.828 },
];

export const WORLD_SIZES: { id: string; label: string; km: number; hint: string }[] = [
  { id: "super", label: "Super-Earth", km: 60000, hint: "Vast, a grand-scale world" },
  { id: "earth", label: "Earth-sized", km: 40000, hint: "Like our own world, pole to pole" },
  { id: "mars", label: "Mars-sized", km: 21000, hint: "A smaller planet" },
  { id: "moon", label: "Pocket world", km: 10000, hint: "Moon-sized" },
  { id: "continent", label: "Continent", km: 4000, hint: "About Europe or Australia" },
  { id: "kingdom", label: "Kingdom", km: 800, hint: "About Britain or Japan" },
  { id: "region", label: "Region", km: 150, hint: "A valley or county" },
  { id: "town", label: "Town", km: 3, hint: "A settlement and fields" },
];

export interface SpanMap { id: string; parent_map_id: string | null; span_km?: number | null; coverage?: unknown; width?: number | null; height?: number | null }

function coverageWidth(c: unknown): number | null {
  if (!Array.isArray(c) || c.length < 3) return null;
  const xs = (c as Pt[]).map((p) => p[0]);
  return Math.max(...xs) - Math.min(...xs);
}

/** Effective width in km of a map, walking up to an ancestor with a set span. */
export function spanOf(mapId: string, maps: SpanMap[], depth = 0): number | null {
  const m = maps.find((x) => x.id === mapId);
  if (!m || depth > 20) return null;
  if (m.span_km && m.span_km > 0) return Number(m.span_km);
  if (!m.parent_map_id) return null;
  const w = coverageWidth(m.coverage); const p = spanOf(m.parent_map_id, maps, depth + 1);
  return w && p ? p * w : null;
}

/** Length in km of a polyline in normalised coords; y is scaled by image aspect (h/w). */
export function lengthKm(pts: Pt[], spanKm: number, aspect: number): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i][0] - pts[i - 1][0], (pts[i][1] - pts[i - 1][1]) * aspect);
  return d * spanKm;
}

export function fmtDist(km: number, unit: DistUnit = "km"): string {
  const u = UNITS.find((x) => x.id === unit) ?? UNITS[0]; const v = km * u.perKm;
  return `${v >= 100 ? Math.round(v).toLocaleString() : v >= 10 ? v.toFixed(0) : v.toFixed(1)} ${u.label}`;
}

/** Pick a "nice" scale bar length (1/2/5 × 10^n) no longer than maxKm. */
export function niceLength(maxKm: number): number {
  if (maxKm <= 0) return 0;
  const p = 10 ** Math.floor(Math.log10(maxKm));
  for (const m of [5, 2, 1]) if (m * p <= maxKm) return m * p;
  return p;
}

export const TRAVEL: { id: string; label: string; kmPerDay: number; water?: boolean }[] = [
  { id: "foot", label: "On foot", kmPerDay: 30 }, { id: "caravan", label: "Caravan / wagon", kmPerDay: 25 },
  { id: "horse", label: "Horseback", kmPerDay: 60 }, { id: "courier", label: "Courier relay", kmPerDay: 150 },
  { id: "ship", label: "Sailing ship", kmPerDay: 160, water: true }, { id: "galley", label: "Rowed galley", kmPerDay: 90, water: true },
];

export function fmtDays(days: number): string {
  if (days < 1) return `${Math.max(1, Math.round(days * 10))} hours`;
  if (days < 14) return `${days < 2 ? days.toFixed(1) : Math.round(days)} days`;
  return `${(days / 7).toFixed(days < 70 ? 1 : 0)} weeks`;
}

/** Real size of a drawn area: bounding width/height and surface area in km, plus crossing time on foot. */
export function footprint(poly: Pt[], spanKm: number, aspect: number): { widthKm: number; heightKm: number; areaKm2: number; footDays: number } | null {
  if (!Array.isArray(poly) || poly.length < 3 || !(spanKm > 0)) return null;
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const widthKm = (Math.max(...xs) - Math.min(...xs)) * spanKm;
  const heightKm = (Math.max(...ys) - Math.min(...ys)) * aspect * spanKm;
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length]; a += x1 * y2 - x2 * y1; }
  const areaKm2 = Math.abs(a / 2) * aspect * spanKm * spanKm;
  return { widthKm, heightKm, areaKm2, footDays: Math.max(widthKm, heightKm) / 30 };
}
