import clipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import { validateLand, type DrawLand } from "./atlas-drawing";
import type { Pt } from "./geometry";
import { outlineError } from "./atlas-outline-edit";
import { polygonArea } from "./landmass";
import { simplifySphericalRing } from "./spherical-crust";
import { ringsMeet } from "./world-geology";
import { MAX_APPROVED_COASTLINE_VERTICES } from "./approved-coastlines";

export type LandBrush = "round" | "coast" | "rugged" | "water";
export type LandStroke = { brush: LandBrush; width: number; points: Pt[] };
export type LandEdit = { lands: DrawLand[]; selected: string | null; message?: string };
const world: Polygon = [
  [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
    [0, 0],
  ],
];
const poly = (ring: Pt[]): Polygon => [[...ring, ring[0]]];
const distance = (a: Pt, b: Pt) => Math.hypot((a[0] - b[0]) * 2, a[1] - b[1]);

/** World coordinates are normalised separately along each axis. A round stamp
 * therefore has half the horizontal radius in the 2:1 world. All previews and
 * final shapes use the same seeded footprint. */
export function brushStamp(brush: LandBrush, center: Pt, width: number): Pt[] {
  const rugged = brush === "rugged",
    smooth = brush === "round" || brush === "water";
  const count = smooth ? 32 : rugged ? 56 : 40;
  let seed =
    (Math.round(center[0] * 1000003) ^ Math.imul(65537, Math.round(center[1] * 1000033))) >>> 0;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const phase = Array.from({ length: 5 }, () => rand() * Math.PI * 2);
  return Array.from({ length: count }, (_, i): Pt => {
    const a = (2 * Math.PI * i) / count;
    const coast =
      0.85 +
      0.13 * Math.sin(3 * a + phase[0]) +
      0.1 * Math.cos(5 * a + phase[1]) +
      0.06 * Math.sin(8 * a + phase[2]) +
      0.035 * Math.sin(13 * a + phase[3]);
    const r =
      width *
      0.5 *
      (smooth
        ? 1
        : rugged
          ? Math.max(0.46, coast + 0.13 * Math.cos(11 * a + phase[4]) + 0.36 * (rand() - 0.5))
          : coast);
    return [center[0] + (Math.cos(a) * r) / 2, center[1] + Math.sin(a) * r];
  });
}

// Space stamps by distance rather than pointer event frequency. Fast drags,
// taps and long strokes from a stylus all form continuous strips of land.
export function brushCenters({ points, width, brush }: LandStroke, includeTip = true): Pt[] {
  if (!points.length || !Number.isFinite(width) || width < 0.01 || width > 0.36) return [];
  const step = width * (brush === "round" || brush === "water" ? 0.135 : 0.3);
  const centers = [points[0]];
  let remaining = step;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      len = distance(a, b);
    if (!len) continue;
    while (remaining <= len) {
      const t = remaining / len;
      centers.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      if (centers.length >= 2048) return centers;
      remaining += step;
    }
    remaining -= len;
  }
  const last = points[points.length - 1];
  if (includeTip && distance(last, centers[centers.length - 1]) > step * 0.18) centers.push(last);
  return centers;
}

/** Union short groups first to discard internal edges early on long drags. */
function footprint(stroke: LandStroke, centers: Pt[]): Pt[] {
  const merge = (start: number, end: number): MultiPolygon => {
    if (end - start <= 10) {
      const dabs = centers
        .slice(start, end)
        .map((p) => poly(brushStamp(stroke.brush, p, stroke.width)));
      return clipping.union(dabs[0], ...dabs.slice(1));
    }
    const mid = (start + end) >> 1;
    return clipping.union(merge(start, mid), merge(mid, end));
  };
  const clipped = clipping.intersection(world, merge(0, centers.length));
  if (clipped.length !== 1) throw Error("Keep the stroke inside the map or use a wider brush.");
  // The Atlas format stores the outer coast. A loop of land fills its interior.
  return clipped[0][0].slice(0, -1);
}

// Simplify only the new coastline. Never rasterise and re-trace nearby islands.
function coast(ring: Pt[], width: number): Pt[] {
  const open = ring.slice(0, -1);
  const area = polygonArea(open);
  // Simplifying a sharp cape can cross a nearby inlet. Try several levels
  // of detail and retain only a simple outer ring that preserves the area.
  const suitable = (points: Pt[]) =>
    points.length >= 3 &&
    points.length <= MAX_APPROVED_COASTLINE_VERTICES &&
    Math.abs(polygonArea(points) - area) < area * 0.05 &&
    !outlineError(points, true);
  for (let eps = Math.min(0.0008, width * 0.012); eps < 0.02; eps *= 1.5) {
    const points = simplifySphericalRing(open, eps);
    if (points.length < 3) break;
    if (points.length > MAX_APPROVED_COASTLINE_VERTICES) continue;
    if (suitable(points)) return points;
    // A tiny loop introduced by rounding can separate as a sliver.
    // Never silently lose a substantial piece of land while removing it.
    try {
      const [main, ...other] = clipping.union(poly(points)).sort(largestFirst);
      if (!main || other.some((p) => polygonArea(p[0]) > eps * eps * 2)) continue;
      const shell = main[0].slice(0, -1);
      if (suitable(shell)) return shell;
    } catch {
      /* Retry from the original geometry with a coarser tolerance. */
    }
  }
  if (suitable(open)) return open;
  throw Error("This coastline is too detailed. Use a larger brush or a shorter stroke.");
}
const largestFirst = (a: Polygon, b: Polygon) => polygonArea(b[0]) - polygonArea(a[0]);

// Rejoining two pieces of a previously split landmass should not double its terrain.
function joinedStrokes(hits: DrawLand[]) {
  const seen = new Set<string>();
  return hits.flatMap((l) => {
    const strokes = l.strokes.filter((s) => !seen.has(JSON.stringify(s)));
    for (const s of strokes) seen.add(JSON.stringify(s));
    return strokes;
  });
}

export function paintLand(
  lands: DrawLand[],
  selected: string | null,
  stroke: LandStroke,
  locked: (id: string) => boolean,
): LandEdit {
  const centers = brushCenters(stroke);
  if (!centers.length || centers.length >= 2048)
    throw Error("Use a shorter stroke or a wider brush.");
  let mask: Pt[];
  try {
    mask = footprint(stroke, centers);
  } catch {
    throw Error("This stroke was too intricate. Try a shorter stroke.");
  }
  const hits = lands.filter((l) => ringsMeet(l.ring, mask));
  const protectedLand = hits.find((l) => locked(l.id));
  if (protectedLand)
    throw Error(protectedLand.name + " has a protected coast. Paint in open water or use Terrain.");
  const names = new Set(lands.map((l) => l.name));
  let number = lands.length + 1;
  const create = (ring: Pt[], strokes: DrawLand["strokes"] = []) => {
    while (names.has("Continent " + number)) number++;
    const name = "Continent " + number++;
    names.add(name);
    return { id: crypto.randomUUID(), name, ring, strokes };
  };
  const result: DrawLand[] = [];
  let focus: DrawLand | undefined;
  let message = "";
  if (stroke.brush === "water") {
    if (!hits.length) return { lands, selected };
    for (const land of hits) {
      const parts = clipping.difference(poly(land.ring), poly(mask)).sort(largestFirst);
      if (parts.some((p) => p.length > 1))
        throw Error("Carve from the coast. For an inland lake, use Terrain → Lake.");
      const pieces = parts
        .filter((p) => polygonArea(p[0]) >= 1e-6)
        .map(([shell], i) => {
          const ring = coast(shell, stroke.width);
          // Terrain is stored in world space and clipped to the new shores. Only
          // the largest fragment keeps this continent's identity and lore link.
          return i === 0 ? { ...land, ring } : create(ring, land.strokes);
        });
      result.push(...pieces);
      if (!focus || land.id === selected) focus = pieces[0] ?? focus;
      if (pieces.length > 1)
        message = "Coast split. The largest piece keeps the original name and lore.";
    }
  } else {
    const named = hits.filter((l) => l.loreId || !/^Continent \d+$/.test(l.name));
    if (named.length > 1)
      throw Error("These lands have separate names or lore. Leave water between them.");
    const base = named[0] ?? hits.find((l) => l.id === selected) ?? hits[0];
    if (hits.length === 1 && !clipping.difference(poly(mask), poly(base.ring)).length)
      return { lands, selected: base.id };
    const merged = hits.length
      ? clipping.union(poly(mask), ...hits.map((l) => poly(l.ring)))
      : [poly(mask)];
    if (merged.length !== 1) throw Error("Overlap the coast a little more to join these lands.");
    const ring = coast(merged[0][0], stroke.width);
    focus = base
      ? {
          ...base,
          ring,
          strokes: hits.length === 1 ? base.strokes : joinedStrokes(hits),
        }
      : create(ring);
    result.push(focus);
    if (hits.length > 1) message = "Lands joined. Undo to separate them.";
  }
  const next = lands.flatMap((l) => (hits.includes(l) ? result.filter((r) => r.id === l.id) : [l]));
  next.push(...result.filter((r) => !hits.some((l) => l.id === r.id)));
  for (const item of result) {
    const issue = validateLand(item, next);
    if (issue) throw Error(issue);
  }
  return {
    lands: next,
    selected: focus?.id ?? next.find((l) => l.id === selected)?.id ?? null,
    message,
  };
}
