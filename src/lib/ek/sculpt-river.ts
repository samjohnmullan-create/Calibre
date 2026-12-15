import type { Pt } from "./geometry";
import type { Hydrology } from "./hydrology";
import { plannedLandMask } from "./world-geography";

type Course = { cell: number; point: Pt };
const offsets = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;
const centre = (i: number, w: number, h: number): Pt => [
  ((i % w) + 0.5) / w,
  (Math.floor(i / w) + 0.5) / h,
];
const at = (p: Pt, w: number, h: number) =>
  Math.min(h - 1, Math.floor(p[1] * h)) * w + Math.min(w - 1, Math.floor(p[0] * w));
const validPoint = (p: Pt) =>
  Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(v) && v >= 0 && v <= 1);

function checkGrid(field: Float32Array, land: Uint8Array, w: number, h: number) {
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    h < 1 ||
    w > 1024 ||
    h > 1024 ||
    field.length !== w * h ||
    land.length !== w * h
  )
    throw Error("Check the terrain grid dimensions.");
  for (let i = 0; i < field.length; i++)
    if (!Number.isFinite(field[i]) || (land[i] && (field[i] < 0 || field[i] > 9000)))
      throw Error("Check the terrain elevations.");
}

// Traverse crossed raster cells exactly. A long two-point river can cross
// peaks between vertices. At a diagonal corner both axes change at once.
function trace(points: Pt[], w: number, h: number, interior = false): Course[] {
  if (points.length < 2 || points.length > 4096 || !points.every(validPoint))
    throw Error("Choose a river within the map.");
  const start = points[0];
  const path: Course[] = [{ cell: at(start, w, h), point: start }];
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1],
      b = points[k],
      end = at(b, w, h);
    const cur = path[path.length - 1].cell;
    let x = cur % w,
      y = Math.floor(cur / w);
    const dx = (b[0] - a[0]) * w,
      dy = (b[1] - a[1]) * h,
      sx = Math.sign(dx),
      sy = Math.sign(dy);
    const ex = end % w,
      ey = Math.floor(end / w);
    let enter = 0;
    while (x !== ex || y !== ey) {
      const tx = x === ex ? Infinity : (x + (sx > 0 ? 1 : 0) - a[0] * w) / dx;
      const ty = y === ey ? Infinity : (y + (sy > 0 ? 1 : 0) - a[1] * h) / dy;
      const t = Math.max(0, Math.min(1, tx, ty));
      // Anchor a tributary on the original segment inside the receiving
      // cell, instead of its boundary (which may floor to the next cell).
      if (interior) {
        const mid = (enter + t) / 2;
        path[path.length - 1].point = [a[0] + mid * (b[0] - a[0]), a[1] + mid * (b[1] - a[1])];
        enter = t;
      }
      if (tx <= ty + 1e-10) x += sx;
      if (ty <= tx + 1e-10) y += sy;
      path.push({ cell: y * w + x, point: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] });
      if (path.length > 131072) throw Error("Choose a shorter river.");
    }
    if (interior) path[path.length - 1].point = b;
  }
  return path;
}

export function profileRiver(
  heights: Float32Array,
  land: Uint8Array,
  width: number,
  height: number,
  points: Pt[],
  spanKm: number | null,
) {
  checkGrid(heights, land, width, height);
  const path = trace(points, width, height);
  const falls: { point: Pt; dropM: number }[] = [];
  let ascentM = 0;
  const metres =
    spanKm && Number.isFinite(spanKm) && spanKm > 0 ? (spanKm * 1000) / width : Infinity;
  function fall(i: number) {
    if (i <= 0 || i >= path.length) return 0;
    const a = path[i - 1].cell,
      b = path[i].cell;
    return land[a] && land[b] ? heights[a] - heights[b] : 0;
  }
  for (let i = 1; i < path.length; i++) {
    const drop = fall(i);
    ascentM += Math.max(0, -drop);
    if (drop < 12) continue;
    const a = path[i - 1].cell,
      b = path[i].cell;
    const length =
      metres * Math.hypot((a % width) - (b % width), Math.floor(a / width) - Math.floor(b / width));
    // A sharp local step is a candidate only. Skip broad slopes, ocean
    // boundaries and maps too coarse to distinguish a cliff from a valley.
    if (length > 300 || drop < length * 0.2 || drop < 2 * Math.max(fall(i - 1), fall(i + 1)))
      continue;
    falls.push({ point: path[i].point, dropM: Math.round(drop) });
  }
  return { falls, ascentM: Math.round(ascentM) };
}

export function carveGorge(
  heights: Float32Array,
  land: Uint8Array,
  width: number,
  height: number,
  points: Pt[],
  radius: number,
): Float32Array {
  checkGrid(heights, land, width, height);
  if (!Number.isFinite(radius) || radius <= 0) throw Error("Choose a positive channel radius.");
  const path = trace(points, width, height);
  const next = heights.slice();
  // The central bed follows the authored direction, easing down at least
  // one metre per cell until sea level. Cut only as far as the first mouth.
  const end = path.findIndex((p) => !land[p.cell]);
  if (end >= 0) path.length = end;
  if (path.length < 2) throw Error("Start the river on land and trace at least two land cells.");
  const last = new Map<number, number>();
  for (let i = 0; i < path.length; i++) last.set(path[i].cell, i);
  const queue: number[] = [];
  const distance = new Int32Array(land.length).fill(-1);
  const bed = new Float32Array(land.length);
  let floor = Infinity;
  for (let i = 0; i < path.length;) {
    // Collapse a doubled-back portion into one level reach so that crossing
    // the same cell twice never creates an uphill step.
    let j = i;
    for (let k = i; k <= j; k++) {
      j = Math.max(j, last.get(path[k].cell)!);
      floor = Math.max(0, Math.min(floor, heights[path[k].cell] - 1));
    }
    for (; i <= j; i++) {
      const c = path[i].cell;
      if (distance[c] === 0) continue;
      next[c] = bed[c] = floor;
      distance[c] = 0;
      queue.push(c);
    }
    floor = Math.max(0, floor - 1);
  }
  // A bounded multi-source flood softens banks on the same land only.
  // A bank may be lowered toward its nearest bed but can never be raised.
  for (let k = 0; k < queue.length; k++) {
    const c = queue[k],
      d = distance[c] + 1;
    if (d >= radius) continue;
    const t = 1 - d / radius,
      weight = t * t * (3 - 2 * t);
    for (const [dx, dy] of offsets) {
      const x = (c % width) + dx,
        y = Math.floor(c / width) + dy;
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      const n = y * width + x;
      if (distance[n] !== -1 || !land[n]) continue;
      if (dx && dy && !land[c + dx] && !land[c + dy * width]) continue;
      distance[n] = d;
      bed[n] = bed[c];
      queue.push(n);
      next[n] -= weight * Math.max(0, next[n] - bed[n]);
    }
  }
  return next;
}

type Outlet = "water" | "lake" | "confluence" | "sink" | "limit";
type Route = { points: Pt[]; outlet: Outlet };

// Same D8 steepest descent rule as geography planning, at the full
// sculpting resolution. Search equal-height cells only if direct descent
// runs out. Never breach a ridge or join opposite frame edges.
export function followDownhill(
  heights: Float32Array,
  land: Uint8Array,
  w: number,
  h: number,
  source: Pt,
  water: Pick<Hydrology, "rivers" | "lakes">,
): Route {
  checkGrid(heights, land, w, h);
  if (!validPoint(source) || w < 2 || h < 2) throw Error("Tap inside the map.");
  const start = at(source, w, h);
  const lakes = water.lakes.length
    ? plannedLandMask({ landmasses: water.lakes.map((l) => l.pts), lakes: [] }, w, h)
    : null;
  if (!land[start] || lakes?.[start]) throw Error("Tap a source on land above the water.");
  const junctions = new Map<number, Pt>();
  for (const river of water.rivers)
    for (const { cell, point } of trace(river.pts, w, h, true)) junctions.set(cell, point);
  if (junctions.has(start))
    throw Error("This source already touches a river. Tap farther upstream.");
  const previous = new Int32Array(land.length).fill(-1);
  const queue = [start];
  previous[start] = start;
  let terminal = start,
    outlet: Outlet = "sink";
  // Cells on the same terrace form a FIFO queue. Once a lower exit is
  // found, abandon the rest of that terrace. Each cell is visited at most once.
  for (let k = 0; k < queue.length; k++) {
    const c = queue[k];
    let best = -1,
      grade = -Infinity;
    for (const [dx, dy] of offsets) {
      const x = (c % w) + dx,
        y = Math.floor(c / w) + dy;
      if (x < 0 || x >= w || y < 0 || y >= h) continue;
      const n = y * w + x;
      if (previous[n] !== -1) continue;
      if (!land[n] || lakes?.[n]) {
        best = n;
        break;
      }
      const drop = heights[c] - heights[n];
      if (drop < 0) continue;
      if (drop === 0 && !junctions.has(n)) {
        previous[n] = c;
        queue.push(n);
        continue;
      }
      const slope = drop / (dx && dy ? Math.SQRT2 : 1);
      if (slope > grade) {
        best = n;
        grade = slope;
      }
    }
    if (best < 0) continue;
    previous[best] = c;
    terminal = best;
    if (lakes?.[best]) {
      outlet = "lake";
      break;
    }
    if (!land[best]) {
      outlet = "water";
      break;
    }
    if (junctions.has(best)) {
      outlet = "confluence";
      break;
    }
    queue.length = k + 1;
    queue.push(best);
  }
  if (terminal === start)
    throw Error("No downhill outlet here. Choose a higher source or add a lake at this low point.");
  const cells = [terminal];
  while (cells.at(-1)! !== start) cells.push(previous[cells.at(-1)!]);
  cells.reverse();
  const points: Pt[] = [source];
  const c0 = centre(start, w, h);
  if (Math.hypot(c0[0] - source[0], c0[1] - source[1]) > 1e-8) points.push(c0);
  // Preserve each bend. Never shortcut a winding course across higher ground
  // just to fit the 40 control points of a saved water feature.
  for (let i = 1; i < cells.length - 1; i++) {
    if (cells[i] - cells[i - 1] === cells[i + 1] - cells[i]) continue;
    if (points.length === 39)
      return { points: [...points, centre(cells[i], w, h)], outlet: "limit" };
    points.push(centre(cells[i], w, h));
  }
  const mouth = centre(terminal, w, h);
  points.push(mouth);
  if (outlet === "confluence") {
    const link = junctions.get(terminal)!;
    if (Math.hypot(link[0] - mouth[0], link[1] - mouth[1]) > 1e-8) {
      if (points.length >= 40) return { points, outlet: "limit" };
      points.push(link);
    }
  }
  return { points, outlet };
}
