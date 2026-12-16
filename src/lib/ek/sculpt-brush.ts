import type { Pt } from "./geometry";

const sculptTools = [
  "raise",
  "lower",
  "flatten",
  "smooth",
  "ridge",
  "plateau",
  "valley",
  "crater",
  "roughen",
] as const;
export type SculptTool = (typeof sculptTools)[number];
export type SculptBrush = {
  tool: SculptTool;
  radius: number; // Grid cells
  strength: number; // 0..1
  target: number; // Flatten height in metres
};

const limit = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const fade = (t: number) => 1 - t * t * (3 - 2 * t);

// Sample smooth, signed noise at fixed map coordinates. Adjacent strokes
// share the same bumps, even when the radius or pointer speed changes.
function terrainNoise(x: number, y: number, seed: number) {
  const sample = (i: number, j: number) => {
    let h = seed ^ Math.imul(i, 374761393) ^ Math.imul(j, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) / 2147483648;
  };
  const i = Math.floor(x),
    j = Math.floor(y);
  const u = fade(x - i),
    v = fade(y - j);
  const top = sample(i, j) * u + sample(i + 1, j) * (1 - u);
  const bottom = sample(i, j + 1) * u + sample(i + 1, j + 1) * (1 - u);
  return top * v + bottom * (1 - v);
}

// A 1:2:1 kernel on both axes, renormalised at the coastline. Always read
// the original stroke surface so smoothing is independent of scan order.
function smoothAt(
  heights: Float32Array,
  land: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
) {
  let sum = 0,
    total = 0;
  for (let j = Math.max(0, y - 1); j <= Math.min(height - 1, y + 1); j++) {
    for (let i = Math.max(0, x - 1); i <= Math.min(width - 1, x + 1); i++) {
      const k = j * width + i;
      if (land[k] !== 1) continue;
      const weight = (i === x ? 2 : 1) * (j === y ? 2 : 1);
      sum += heights[k] * weight;
      total += weight;
    }
  }
  return sum / total;
}

/** Visit land cells under a brush line or single dab. Radius is in grid cells
 * and may be fractional. A cell can be reached by more than one segment.
 * Only generated scatter dabs can have a centre just beyond the map edge. */
export function visitBrushCells(
  land: Uint8Array,
  width: number,
  height: number,
  points: readonly Pt[],
  radius: number,
  visit: (k: number, distanceSquared: number) => void,
  clipDab = false,
) {
  if (!Number.isFinite(radius) || radius <= 0) throw Error("Choose a positive brush radius.");
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    land.length !== width * height
  )
    throw Error("Check the land mask dimensions.");
  const radius2 = radius * radius;

  // Convert to cell centres once and remove repeated touch events.
  const path: Pt[] = [];
  for (const [u, v] of points) {
    const clipped = clipDab && points.length === 1 && Number.isFinite(u) && Number.isFinite(v);
    if (!clipped && !(u >= 0 && u <= 1 && v >= 0 && v <= 1))
      throw Error("Keep the terrain stroke inside the map.");
    const x = u * width - 0.5,
      y = v * height - 0.5;
    const prior = path.at(-1);
    if (!prior || x !== prior[0] || y !== prior[1]) path.push([x, y]);
  }
  if (!path.length) return;

  // A dense drag has many short segments. Only sweep the part between
  // each pair of perpendicular end planes, plus the exterior wedge at
  // each corner. Repainting a full disk on every event is costly on mobile.
  function sweep([ax, ay]: Pt, [bx, by]: Pt, start: Pt | null, end: Pt | null) {
    const dx = bx - ax,
      dy = by - ay;
    const length2 = dx * dx + dy * dy;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx) - radius));
    const x1 = Math.min(width - 1, Math.floor(Math.max(ax, bx) + radius));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by) - radius));
    const y1 = Math.min(height - 1, Math.floor(Math.max(ay, by) + radius));
    for (let y = y0; y <= y1; y++) {
      const py = y - ay;
      // Each row is a single interval. The start plane requires
      // dot(cell-A,start)>=0, the end plane dot(cell-B,end)<=0.
      let left = x0,
        right = x1;
      if (start) {
        if (start[0] > 0) left = Math.max(left, Math.floor(ax - (py * start[1]) / start[0]));
        else if (start[0] < 0) right = Math.min(right, Math.ceil(ax - (py * start[1]) / start[0]));
        else if (py * start[1] < 0) continue;
      }
      if (end) {
        if (end[0] > 0) right = Math.min(right, Math.ceil(bx - ((y - by) * end[1]) / end[0]));
        else if (end[0] < 0) left = Math.max(left, Math.floor(bx - ((y - by) * end[1]) / end[0]));
        else if ((y - by) * end[1] > 0) continue;
      }
      for (let x = left; x <= right; x++) {
        const k = y * width + x;
        if (land[k] !== 1) continue;
        const px = x - ax;
        const t = length2 ? limit((px * dx + py * dy) / length2, 0, 1) : 0;
        const vx = px - t * dx,
          vy = py - t * dy;
        const d2 = vx * vx + vy * vy;
        if (d2 < radius2) visit(k, d2);
      }
    }
  }
  if (path.length === 1) return sweep(path[0], path[0], null, null);
  let prior: Pt | null = null;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    const direction: Pt = [b[0] - a[0], b[1] - a[1]];
    if (prior) sweep(a, a, prior, direction);
    sweep(a, b, prior ? direction : null, i === path.length - 1 ? null : direction);
    prior = direction;
  }
}

/** Apply one complete stroke to a snapshot of the land heights. Use the
 * same input snapshot for every preview until the pointer is released.
 * A second deliberate stroke stacks, duplicate samples within one do not. */
export function sculptStroke(
  heights: Float32Array,
  land: Uint8Array,
  width: number,
  height: number,
  points: readonly Pt[],
  brush: SculptBrush,
): Float32Array {
  if (heights.length !== width * height || land.length !== heights.length)
    throw Error("The brush needs a matching terrain grid and land mask.");
  if (
    ![brush.strength, brush.radius, brush.target].every(Number.isFinite) ||
    !sculptTools.includes(brush.tool)
  )
    throw Error("Check the terrain brush settings.");
  const strength = limit(brush.strength, 0, 1);
  const output = heights.slice();
  if (!points.length || strength === 0) return output;
  const radius = limit(brush.radius, 1, 96);
  const radius2 = radius * radius;
  const nearest = new Float32Array(heights.length).fill(Infinity);

  // Keep the shortest distance so crossings and corners have no extra gain.
  visitBrushCells(land, width, height, points, radius, (k, d2) => {
    if (d2 < nearest[k]) nearest[k] = d2;
  });

  // Even at radius one, a tap between four cell centres levels the
  // nearest cells. A soft shoulder blends a flat plateau into its slopes.
  const core = Math.max(Math.SQRT1_2, radius * 0.55);
  const target = limit(brush.target, 0, 9000);
  // Anchor the whole plateau to the start of the drag so the top stays
  // level even when the path crosses a slope. Higher peaks are preserved.
  const [u, v] = points[0];
  const origin =
    Math.min(height - 1, Math.floor(v * height)) * width +
    Math.min(width - 1, Math.floor(u * width));
  const plateau = Math.min(9000, (land[origin] ? heights[origin] : 0) + 1500);
  for (let k = 0; k < nearest.length; k++) {
    if (nearest[k] >= radius2) continue;
    const d = Math.sqrt(nearest[k]),
      t = d / radius;
    const h = heights[k];
    let delta: number;
    switch (brush.tool) {
      case "raise":
      case "lower":
        delta = (brush.tool === "raise" ? 1000 : -1000) * fade(t);
        break;
      case "ridge":
        delta = 3000 * (1 - t) * (1 - t);
        break;
      case "valley":
        // Limit the incision before applying the profile so a low valley
        // still has a V-shaped floor instead of a wide patch at sea level.
        delta = -Math.min(1800, h) * (1 - t) * (1 - t);
        break;
      case "crater": {
        const rim = 0.7;
        delta =
          t <= rim
            ? 520 - (520 + Math.min(1200, h)) * fade(t / rim)
            : 520 * fade((t - rim) / (1 - rim));
        break;
      }
      case "roughen": {
        const x = k % width,
          y = Math.floor(k / width);
        const hills = terrainNoise(x / 5, y / 5, 73);
        const detail = terrainNoise(x / 2, y / 2, 349);
        delta = (520 * hills + 230 * detail) * fade(t);
        break;
      }
      case "plateau":
        delta = Math.max(0, plateau - h) * fade(Math.max(0, (d - core) / (radius - core)));
        break;
      case "flatten":
        delta = (target - h) * fade(Math.max(0, (d - core) / (radius - core)));
        break;
      case "smooth":
        delta =
          (smoothAt(heights, land, width, height, k % width, Math.floor(k / width)) - h) * fade(t);
        break;
    }
    output[k] = limit(h + delta * strength, 0, 9000);
  }
  return output;
}
