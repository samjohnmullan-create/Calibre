import type { Pt } from "./geometry";

const withinMap = (v: number) => Number.isFinite(v) && v >= 0 && v <= 1;
const maxPoints = 40; // hydrologySchema limit for one saved river

// Split the reach with the largest remaining deviation first. Unlike a closed
// coastline, the two ends and the join to the previous stroke are fixed.
// Measure in grid cells so bends keep their relative size on wide maps.
function reduceCourse(path: Pt[], join: number, width: number, height: number): Pt[] {
  if (path.length <= maxPoints) return path;
  const end = path.length - 1;
  const chosen = new Set([0, end]);
  const reaches: { start: number; stop: number; bend: number; error: number }[] = [];
  function measure(start: number, stop: number) {
    const [x, y] = path[start];
    const dx = (path[stop][0] - x) * width;
    const dy = (path[stop][1] - y) * height;
    const lengthSquared = dx * dx + dy * dy;
    let bend = -1,
      error = 0.1 ** 2;
    for (let i = start + 1; i < stop; i++) {
      const px = (path[i][0] - x) * width;
      const py = (path[i][1] - y) * height;
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (lengthSquared || 1)));
      const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (d > error) {
        bend = i;
        error = d;
      }
    }
    if (bend >= 0) reaches.push({ start, stop, bend, error });
  }
  if (join > 0) {
    chosen.add(join);
    measure(0, join);
  }
  measure(Math.max(0, join), end);
  while (chosen.size < maxPoints && reaches.length) {
    let best = 0;
    for (let i = 1; i < reaches.length; i++) if (reaches[i].error > reaches[best].error) best = i;
    const [{ start, stop, bend }] = reaches.splice(best, 1);
    chosen.add(bend);
    measure(start, bend);
    measure(bend, stop);
  }
  return [...chosen].sort((a, b) => a - b).map((i) => path[i]);
}

/** Append a tap or drag to an open river. The mouth can reach a lake or the sea. */
export function appendRiverStroke(
  points: Pt[],
  stroke: Pt[],
  land: Uint8Array,
  width: number,
  height: number,
): Pt[] {
  if (
    !Number.isInteger(width) ||
    width < 1 ||
    !Number.isInteger(height) ||
    height < 1 ||
    land.length !== width * height
  )
    throw Error("Check the terrain grid dimensions.");
  if (!stroke.length) throw Error("Tap or drag to draw the river.");
  const path: Pt[] = [];
  function append(p: Pt) {
    if (!Array.isArray(p) || p.length !== 2 || !withinMap(p[0]) || !withinMap(p[1]))
      throw Error("Keep the river inside the map.");
    const last = path.at(-1);
    if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) >= 1e-6) path.push([p[0], p[1]]);
  }
  for (const p of points) append(p);
  const join = path.length - 1;
  for (const p of stroke) append(p);
  if (path.length === join + 1) throw Error("Tap a different point to extend this river.");
  const [x, y] = path[0];
  const cell =
    Math.min(height - 1, Math.floor(y * height)) * width +
    Math.min(width - 1, Math.floor(x * width));
  if (!land[cell]) throw Error("Start the river on land.");
  const result = reduceCourse(path, join, width, height);
  const a = result.at(-2);
  const b = result.at(-1)!;
  if (a && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6)
    throw Error("Extend the river a little farther.");
  return result;
}
