import { bbox, type Pt } from "./geometry";
import { worldMaskSurface, type WorldMask, type WorldMaskCoast } from "./atlas-world-masks";

type Layer = 0 | 1 | 2; // stroke, continent, inland water
type Edge = { x: number; layer: Layer; delta: number };

/** Approximate the footprint of one stroke in flat map units, before other
 * strokes cover it. Integrate horizontal spans in its own bounding box so a
 * tiny tap or diagonal brush never has to resolve on a world-sized bitmap. */
export function measureMask(mask: WorldMask, coast: WorldMaskCoast | null, W: number, H: number, spanKm: number | null | undefined) {
  if (!spanKm || ![W, H, spanKm].every(n => n > 0 && Number.isFinite(n))) return null;
  const surface = worldMaskSurface(mask.meta.type);
  if (!coast && surface !== "both") return null;

  const project = ([x, y]: Pt): Pt => [x * W, y * H];
  const points = mask.geometry.map(project);
  const radius = mask.meta.mode === "brush" ? mask.meta.width * Math.min(W, H) / 2 : 0;
  const box = bbox(points);
  const top = Math.max(0, box.y0 - radius), bottom = Math.min(H, box.y1 + radius);
  const left = Math.max(0, box.x0 - radius), right = Math.min(W, box.x1 + radius);
  if (!(bottom > top && right > left)) return null;
  const rows = radius ? Math.max(256, Math.min(1024, Math.round((bottom - top) / radius))) : 256;
  const step = (bottom - top) / rows;
  let area = 0, x0 = W, x1 = 0, y0 = H, y1 = 0;
  const edges: Edge[] = [];

  function span(a: number, b: number, layer: Layer) {
    a = Math.max(left, a);
    b = Math.min(right, b);
    if (b <= a) return;
    // Consecutive round joins usually overlap. Coalesce them before sorting.
    const l = edges[edges.length - 2], h = edges[edges.length - 1];
    if (l?.layer === layer && a <= h.x && b >= l.x) {
      l.x = Math.min(l.x, a);
      h.x = Math.max(h.x, b);
    } else edges.push({ x: a, layer, delta: 1 }, { x: b, layer, delta: -1 });
  }

  // A round brush is the union of segment rectangles and vertex discs.
  const shapes: { path: Pt[]; r: number; layer: Layer; yMin: number; yMax: number }[] = [];
  function add(path: Pt[], layer: Layer, r = 0) {
    const b = bbox(path);
    if (b.x1 + r <= left || b.x0 - r >= right || b.y1 + r <= top || b.y0 - r >= bottom) return;
    shapes.push({ path, r, layer, yMin: b.y0 - r, yMax: b.y1 + r });
    if (!r) return;
    for (let i = 1; i < path.length; i++) {
      const [x, y] = path[i - 1], [u, v] = path[i];
      const length = Math.hypot(u - x, v - y);
      if (!length) continue;
      const dx = (y - v) * r / length, dy = (u - x) * r / length;
      add([[x + dx, y + dy], [u + dx, v + dy], [u - dx, v - dy], [x - dx, y - dy]], layer);
    }
  }

  add(points, 0, radius);
  if (coast && surface !== "both") {
    for (const ring of coast.landmasses??[]) add(ring.map(project), 1);
    if (surface === "land") {
      for (const lake of coast.lakes) add(lake.pts.map(project), 2);
      for (const river of coast.rivers ?? []) if (river.width) add(river.pts.map(project), 2, river.width * H / 2);
    }
  }

  for (let j = 0; j < rows; j++) {
    const y = top + (j + .5) * step;
    edges.length = 0;
    for (const { path, layer, r, yMin, yMax } of shapes) {
      if (y < yMin || y > yMax) continue;
      if (r) {
        for (const [x, cy] of path) {
          if (Math.abs(y - cy) >= r) continue;
          const dx = Math.sqrt(r * r - (y - cy) ** 2);
          span(x - dx, x + dx, layer);
        }
      } else {
        const cuts: number[] = [];
        for (let i = 0, k = path.length - 1; i < path.length; k = i++) {
          const a = path[k], b = path[i];
          if ((a[1] > y) !== (b[1] > y)) cuts.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
        }
        cuts.sort((a, b) => a - b);
        for (let i = 1; i < cuts.length; i += 2) span(cuts[i - 1], cuts[i], layer);
      }
    }
    // Accumulate only lengths inside the stroke and its permitted surface.
    // Depth counts prevent retracing a line or overlapping land from adding area.
    edges.sort((a, b) => a.x - b.x);
    const depth = [0, 0, 0];
    let prev = left;
    for (const { x, layer, delta } of edges) {
      const allowed = surface === "both" || (surface === "ocean" ? !depth[1] : depth[1] && !depth[2]);
      if (x > prev && depth[0] && allowed) {
        area += (x - prev) * step;
        x0 = Math.min(x0, prev);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, top + j * step);
        y1 = top + (j + 1) * step;
      }
      depth[layer] += delta;
      prev = x;
    }
  }
  if (!area) return null;
  const km = spanKm / W;
  return { widthKm: (x1 - x0) * km, heightKm: (y1 - y0) * km, areaKm2: area * km * km };
}
