import clipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import { simplifyBorderDrag } from "./atlas-border-drawing";
import { outlineError } from "./atlas-outline-edit";
import { bbox, type Pt } from "./geometry";
import type { Hydrology } from "./hydrology";
import { polygonArea, simplify } from "./landmass";
import { plannedLandMask } from "./world-geography";
import { ringsMeet } from "./world-geology";

type Lakes = Hydrology["lakes"];
const polygon = (ring: Pt[]): Polygon => [[...ring, ring[0]]];
const rect = (x0: number, y0: number, x1: number, y1: number) =>
  polygon([
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]);
const complex = "The lake outline is too complex. Try a shorter stroke or a larger brush.";

function checkGrid(land: Uint8Array, width: number, height: number) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 2 ||
    height < 2 ||
    width * height > 1048576 ||
    land.length !== width * height
  )
    throw Error("Invalid terrain grid.");
}

/** Match the cell-centre rule used to seed elevation from the saved map. */
export function dryLand(land: Uint8Array, width: number, height: number, lakes: Lakes): Uint8Array {
  checkGrid(land, width, height);
  if (!lakes.length) return land;
  const wet = plannedLandMask(
    { landmasses: lakes.map((lake) => lake.pts), lakes: [] },
    width,
    height,
  );
  return land.map((cell, i) => (wet[i] ? 0 : cell));
}

// Round end caps joined by straight sides keep even sparse pointer events continuous.
// Work in map pixels so a circular tap stays round on a rectangular map.
function capsule(a: Pt, b: Pt, rx: number, ry: number): Polygon {
  const angle = Math.atan2((b[1] - a[1]) / ry, (b[0] - a[0]) / rx);
  const ring: Pt[] = [];
  for (let i = 0; i < 2; i++) {
    const p = i ? a : b;
    for (let j = 0; j <= 12; j++) {
      const t = angle + Math.PI * (i - 0.5 + j / 12);
      ring.push([p[0] + rx * Math.cos(t), p[1] + ry * Math.sin(t)]);
    }
  }
  return polygon(ring);
}

// Convert just the affected part of the existing land mask to scanline runs.
// Clip the vector stroke to those cells instead of snapping small taps to the grid.
function landRuns(
  points: Pt[],
  rx: number,
  ry: number,
  land: Uint8Array,
  width: number,
  height: number,
): MultiPolygon {
  const b = bbox(points);
  const left = Math.max(0, Math.floor((b.x0 - rx) * width));
  const right = Math.min(width, Math.ceil((b.x1 + rx) * width));
  const bottom = Math.min(height, Math.ceil((b.y1 + ry) * height));
  const runs: MultiPolygon = [];
  for (let y = Math.max(0, Math.floor((b.y0 - ry) * height)); y < bottom; y++) {
    for (let x = left; x < right;) {
      if (!land[y * width + x]) {
        x++;
        continue;
      }
      const start = x++;
      while (x < right && land[y * width + x]) x++;
      runs.push(rect(start / width, y / height, x / width, (y + 1) / height));
      if (runs.length > 8192) throw Error(complex);
    }
  }
  return runs.length > 1 ? clipping.union(runs) : runs;
}

/** Only pending brush lakes may merge. The caller keeps saved lakes separate
 * and passes the original dry land mask for every stroke. */
export function paintLakeStroke(
  lakes: Lakes,
  points: Pt[],
  diameter: number,
  land: Uint8Array,
  width: number,
  height: number,
): Lakes {
  checkGrid(land, width, height);
  if (!points.length || points.some((p) => p.some((n) => !Number.isFinite(n) || n < 0 || n > 1)))
    throw Error("Tap or drag inside the map to paint water.");
  if (!Number.isFinite(diameter) || diameter <= 0 || diameter > 1)
    throw Error("Choose a valid water brush size.");
  const ry = diameter / 2,
    rx = (ry * height) / width;
  // Reduce pointer noise within roughly 4% of one brush radius.
  const path = simplifyBorderDrag(points, [64 / rx, 64 / ry]);
  if (path.length > 1024) throw Error(complex);
  const runs = landRuns(path, rx, ry, land, width, height);
  if (!runs.length) throw Error("Paint water over land.");
  const segments = path.slice(1).map((p, i) => capsule(path[i], p, rx, ry));
  const stroke = segments.length
    ? clipping.union(segments[0], ...segments.slice(1))
    : [capsule(path[0], path[0], rx, ry)];
  const paint = clipping.intersection(stroke, runs);
  if (!paint.length) throw Error("Paint water over land.");
  const hits = lakes.filter((lake) =>
    paint.some(
      (shape) =>
        ringsMeet(lake.pts, shape[0]) &&
        (shape.length === 1 || clipping.intersection(polygon(lake.pts), shape).length > 0),
    ),
  );
  const result = lakes.filter((l) => !hits.includes(l));
  const merged = clipping.union(paint, ...hits.map((l) => polygon(l.pts)));
  const initial = result.length;
  // Hydrology stores simple outlines with at most 40 vertices. Split rings
  // containing islands or intricate shores into adjacent pieces without filling holes.
  function save(shape: Polygon, depth: number) {
    const ring = shape[0].slice(0, -1);
    const area = polygonArea(ring);
    if (area < 1e-8) return;
    if (shape.length === 1) {
      let pts = ring;
      for (let eps = 1e-7; pts.length > 40 && eps < Math.min(rx, ry) * 0.12; eps *= 1.6)
        pts = simplify(ring, eps);
      // Simplification can bridge a tight bend or coast. Intersect again
      // against the full merged bounds, including any earlier strokes.
      if (pts !== ring && pts.length <= 40 && !outlineError(pts, true)) {
        const clipped = clipping.intersection(
          polygon(pts),
          landRuns(pts, 0, 0, land, width, height),
        );
        pts = clipped.length === 1 && clipped[0].length === 1 ? clipped[0][0].slice(0, -1) : [];
      }
      if (
        pts.length <= 40 &&
        !outlineError(pts, true) &&
        Math.abs(polygonArea(pts) - area) <= area * 0.03
      ) {
        if (result.length >= 60)
          throw Error("Lake limit reached. Remove a lake before painting another.");
        result.push({ name: hits[0]?.name ?? "", painted: true, pts });
        return;
      }
    }
    if (depth >= 12) throw Error(complex);
    const { x0, y0, x1, y1 } = bbox(shape[1] ?? ring);
    const x = (x0 + x1) / 2,
      y = (y0 + y1) / 2;
    const halves =
      (x1 - x0) * width > (y1 - y0) * height
        ? [rect(0, 0, x, 1), rect(x, 0, 1, 1)]
        : [rect(0, 0, 1, y), rect(0, y, 1, 1)];
    for (const half of halves)
      for (const part of clipping.intersection(shape, half)) save(part, depth + 1);
  }
  for (const shape of merged) save(shape, 0);
  if (result.length === initial)
    throw Error("Paint further onto land or use a larger water brush.");
  return result;
}
