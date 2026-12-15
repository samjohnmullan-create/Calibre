import clipping from "polygon-clipping";
import type { Feature, Layer, LoreEntry, Relationship } from "./api";
import { bbox, pointInPolygon, type Pt } from "./geometry";
import { polygonArea } from "./landmass";
import { MAX_APPROVED_COASTLINE_VERTICES } from "./approved-coastlines";
import { loreBoundary } from "./lore-drafts";
import { landmassRole } from "./atlas-silhouette-lore";
import { namedAreaLayer, namedRegionKind } from "./atlas-named-geography";
import { publicCanonical, resolveGeographicRealms } from "./geographic-realm";

export type BorderLevel = "country" | "state";
export const maxBorders = 48;
type Polygon = Pt[][];
type Multi = Polygon[];
const close = (ring: Pt[]) => [...ring, ring[0]];
const poly = (ring: Pt[]): Polygon => [close(ring)];
function area(shapes: Multi) {
  return shapes.reduce(
    (sum, [shell, ...holes]) =>
      sum + polygonArea(shell) - holes.reduce((s, p) => s + polygonArea(p), 0),
    0,
  );
}
function simple(shape: Polygon) {
  if (shape.length !== 1) return undefined;
  return loreBoundary("region", shape[0].slice(0, -1), MAX_APPROVED_COASTLINE_VERTICES);
}
function between(a: Pt, b: Pt, t: number): Pt {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** Extend both ends of a trace beyond the map. Keep only exact binary cuts:
 * disconnected fragments, tiny slivers and holes cannot be stored as one area. */
function cut(ring: Pt[], path: Pt[]): Pt[][] | null {
  if (path.length < 2) return null;
  const start = path[0],
    end = path[path.length - 1],
    d = Math.hypot(end[0] - start[0], end[1] - start[1]);
  if (d < 1e-7) return null;
  const left = between(end, start, 1 + 3 / d),
    right = between(start, end, 1 + 3 / d);
  const offset = (p: Pt): Pt => [
    p[0] + ((start[1] - end[1]) * 4) / d,
    p[1] + ((end[0] - start[0]) * 4) / d,
  ];
  const side = poly([left, ...path, right, offset(right), offset(left)]);
  const shape = poly(ring);
  const a = clipping.intersection(shape, side);
  if (a.length !== 1) return null;
  const b = clipping.difference(shape, side);
  if (b.length !== 1) return null;
  const one = simple(a[0]),
    two = simple(b[0]);
  if (!one || !two || Math.abs(polygonArea(one) + polygonArea(two) - polygonArea(ring)) > 1e-10)
    return null;
  return [one, two];
}
function split(ring: Pt[], rivers: Pt[][], seed: number, aspect: number) {
  const box = bbox(ring),
    w = box.x1 - box.x0,
    h = box.y1 - box.y0;
  const acceptable = (parts: Pt[][] | null) =>
    parts && Math.min(...parts.map(polygonArea)) >= polygonArea(ring) * 0.16;
  // Prefer a real watercourse that spans the cell. Ignore short tributaries.
  for (const river of rivers) {
    const inside = (p: Pt) => p[0] >= box.x0 && p[0] <= box.x1 && p[1] >= box.y0 && p[1] <= box.y1;
    const path = river.filter(inside);
    if (
      path.length &&
      river.lastIndexOf(path[path.length - 1]) - river.indexOf(path[0]) + 1 !== path.length
    )
      continue;
    if (path.length < 2 || path.length > 256) continue;
    const extent = bbox(path);
    if (extent.x1 - extent.x0 < w * 0.65 && extent.y1 - extent.y0 < h * 0.65) continue;
    const parts = cut(ring, path);
    if (acceptable(parts)) return { pair: parts!, path };
  }
  // Bounded deterministic meanders keep neighbouring borders exactly shared.
  let fallback: { pair: Pt[][]; path: Pt[] } | null = null;
  for (let attempt = 0; attempt < 32; attempt++) {
    const vertical = w * aspect >= h !== (attempt % 2 === 1);
    const phase = seed * 2.31 + attempt * 1.44;
    const path = Array.from({ length: 17 }, (_, i): Pt => {
      const t = i / 16;
      const v =
        0.5 +
        0.17 * Math.sin(phase) +
        0.06 * Math.sin(phase + t * 9) +
        0.024 * Math.sin(t * 36 + phase) +
        (t - 0.5) * 0.23 * Math.cos(phase);
      return [box.x0 + w * (vertical ? v : t), box.y0 + h * (vertical ? t : v)];
    });
    const parts = cut(ring, path);
    if (acceptable(parts)) return { pair: parts!, path };
    if (parts && !fallback) fallback = { pair: parts, path };
  }
  if (fallback) return fallback;
  throw Error(
    "This shape needs a hand-traced border. Trace across one narrow section and try again.",
  );
}

/** A saved inland country leaves a hole. Split the surrounding land through
 * that hole to keep it representable with the existing simple-ring format. */
function openEnclaves(shape: Polygon, depth = 0): Pt[][] {
  const ring = simple(shape);
  if (ring) return [ring];
  if (depth >= maxBorders || shape.length < 2)
    throw Error("Check the remaining land for tiny slivers or overly complex boundaries.");
  const [x, y] = borderAnchor(shape[1]);
  const b = bbox(shape[0]);
  const edge: Pt[] =
    b.x1 - b.x0 > b.y1 - b.y0
      ? [
          [-1, -1],
          [x, -1],
          [x, 2],
          [-1, 2],
        ]
      : [
          [-1, -1],
          [2, -1],
          [2, y],
          [-1, y],
        ];
  const pieces = [
    ...clipping.intersection(shape, poly(edge)),
    ...clipping.difference(shape, poly(edge)),
  ];
  if (pieces.some((piece) => piece.length >= shape.length))
    throw Error("Adjust the enclosed outline before dividing this land.");
  return pieces.flatMap((p) => openEnclaves(p, depth + 1));
}

export type BorderDivider = { index: number; path: Pt[]; line: Pt[] };
type Options = {
  existing?: Pt[][];
  rivers?: Pt[][];
  traces?: Pt[][];
  seed?: number;
  aspect?: number;
  replay?: BorderDivider[];
};

/** Recover only the common edge, stripping any trace beyond the parent.
 * Preserve the direction of the original cut so a move cannot swap names. */
function sharedLine(pair: Pt[][], path: Pt[]): Pt[] {
  const key = (p: Pt) => p[0].toFixed(10) + "," + p[1].toFixed(10);
  const across = new Set(pair[1].map(key));
  const ring = pair[0],
    first = ring.findIndex((p) => !across.has(key(p)));
  const runs: Pt[][] = [];
  let run: Pt[] = [];
  for (let i = 1; i <= ring.length; i++) {
    const p = ring[(i + first) % ring.length];
    if (across.has(key(p))) run.push(p);
    else {
      if (run.length > 1) runs.push(run);
      run = [];
    }
  }
  if (runs.length !== 1) throw Error("Trace one clean border between two edges.");
  const line = runs[0],
    a = line[0],
    b = line[line.length - 1];
  const d = (x: Pt, y: Pt) => Math.hypot(x[0] - y[0], x[1] - y[1]);
  if (d(a, path[0]) + d(b, path[path.length - 1]) > d(a, path[path.length - 1]) + d(b, path[0]))
    line.reverse();
  // Polygon clipping removes collinear vertices. Retain inserted control
  // points on shared segments so they can be dragged even before bending.
  const output: Pt[] = [];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      dx = b[0] - a[0],
      dy = b[1] - a[1];
    output.push(a);
    const middle = path.filter(
      (p) =>
        d(p, a) > 1e-9 &&
        d(p, b) > 1e-9 &&
        Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) < 1e-12 &&
        (p[0] - a[0]) * (p[0] - b[0]) + (p[1] - a[1]) * (p[1] - b[1]) < 0,
    );
    output.push(...middle.sort((p, q) => d(p, a) - d(q, a)));
  }
  output.push(line[line.length - 1]);
  return output;
}
export function planBorders(parent: Pt[], count: number, options: Options = {}) {
  return borderLayout(parent, count, options).parts;
}
export function borderLayout(
  parent: Pt[],
  count: number,
  options: Options = {},
): { parts: Pt[][]; dividers: BorderDivider[] } {
  const dividers: BorderDivider[] = [];
  const { existing = [], rivers = [], traces = [], seed = 1, aspect = 1 } = options;
  if (!Number.isInteger(count) || count < 1 || count > maxBorders)
    throw Error("Choose between 1 and " + maxBorders + " divisions.");
  const outline = loreBoundary("region", parent, MAX_APPROVED_COASTLINE_VERTICES);
  if (!outline) throw Error("Check the selected parent outline for crossings or invalid points.");
  let free: Multi = [poly(outline)];
  for (const border of existing) {
    const valid = loreBoundary("region", border, MAX_APPROVED_COASTLINE_VERTICES);
    if (!valid || area(clipping.difference(poly(valid), free)) > 1e-10)
      throw Error("Existing borders overlap or cross the parent. Review their outlines first.");
    free = clipping.difference(free, poly(valid));
  }
  const parts = free.flatMap((shape) => openEnclaves(shape));
  const total = count - existing.length;
  if (total < parts.length)
    throw Error(
      "Choose at least " +
        (existing.length + parts.length) +
        " to keep existing areas and fill the remaining land.",
    );
  if (!parts.length && total > 0)
    throw Error("Existing borders already cover this outline. Edit those borders to make room.");
  if (traces.length + parts.length > total) throw Error("Increase the count or undo a trace.");
  function divide(index: number, path: Pt[], pair: Pt[][]) {
    dividers.push({ index, path, line: sharedLine(pair, path) });
    parts.splice(index, 1, ...pair);
  }
  for (const divider of options.replay ?? []) {
    const { index, path } = divider;
    const pair = parts[index] && cut(parts[index], path);
    if (!pair) throw Error("That move would break another border. Try a smaller change.");
    divide(index, path, pair);
  }
  if (parts.length > total) throw Error("Reduce the number of borders first.");
  for (const trace of options.replay ? [] : traces) {
    let applied = false;
    for (let i = 0; i < parts.length; i++) {
      // Only extend a line that actually passes through this area.
      if (
        !trace.some(
          (p, j) =>
            pointInPolygon(p, parts[i]) ||
            (j > 0 && pointInPolygon(between(trace[j - 1], p, 0.5), parts[i])),
        )
      )
        continue;
      const pair = cut(parts[i], trace);
      if (pair) {
        divide(i, trace, pair);
        applied = true;
        break;
      }
    }
    if (!applied)
      throw Error(
        "Draw the border across one piece, from edge to edge. Undo the last trace to retry.",
      );
  }
  while (parts.length < total) {
    const index = parts.reduce(
      (best, current, i) => (polygonArea(current) > polygonArea(parts[best]) ? i : best),
      0,
    );
    const { pair, path } = split(parts[index], rivers, seed + parts.length, aspect);
    divide(index, path, pair);
  }
  // Independent coverage check: total area plus exact union catches both
  // unclaimed gaps and duplicated land even when their areas cancel out.
  const all = [...existing, ...parts];
  const union = clipping.union(poly(all[0]), ...all.slice(1).map(poly));
  if (
    Math.abs(all.reduce((n, p) => n + polygonArea(p), 0) - area(union)) > 1e-9 ||
    area(clipping.xor(poly(outline), union)) > 1e-9
  )
    throw Error("Coverage check failed. Try another layout or redraw the last trace.");
  return { parts, dividers };
}

export function borderAnchor(points: Pt[]): Pt {
  const b = bbox(points),
    centre: Pt = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  if (pointInPolygon(centre, points)) return centre;
  // An interior label point for concave outlines.
  let best = points[0],
    width = 0;
  for (let row = 1; row < 12; row++) {
    const y = b.y0 + ((b.y1 - b.y0) * row) / 12;
    const xs: number[] = [];
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length];
      if (p[1] > y !== q[1] > y) xs.push(between(p, q, (y - p[1]) / (q[1] - p[1]))[0]);
    });
    xs.sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i += 2)
      if (xs[i] - xs[i - 1] > width) {
        width = xs[i] - xs[i - 1];
        best = [(xs[i] + xs[i - 1]) / 2, y];
      }
  }
  return best;
}

type Metadata = { atlas_border?: BorderLevel; atlas_parent?: string };
const meta = (f: Feature) => f.style as Feature["style"] & Metadata;
function country(e: LoreEntry) {
  return e.type === "kingdom" || namedAreaLayer(e) === "state";
}
function jurisdiction(e: LoreEntry) {
  return (
    ["territory", "region"].includes(e.type) &&
    !country(e) &&
    namedRegionKind(e) === "land" &&
    ["administrative", "political", "unclassified", "region"].includes(namedAreaLayer(e))
  );
}
export function borderCatalog(
  features: Feature[],
  entries: LoreEntry[],
  layers: Layer[],
  relationships: Relationship[],
) {
  const safe = entries.filter(publicCanonical);
  const byId = new Map(safe.map((e) => [e.id, e]));
  const layerById = new Map(layers.map((l) => [l.id, l]));
  const records = features.filter(
    (f) =>
      f.kind === "area" &&
      f.valid_from === null &&
      f.valid_to === null &&
      f.geometry.length >= 3 &&
      !f.style.region_proposal,
  );
  const placed = new Set(records.map((f) => f.lore_entry_id));
  const scope = resolveGeographicRealms(safe, relationships);
  function kind(f: Feature) {
    const linked = byId.get(f.lore_entry_id ?? "");
    const category = layerById.get(f.layer_id ?? "")?.category;
    if (linked?.type === "continent") return landmassRole(linked) === "major" ? "continent" : null;
    if (linked && country(linked)) return "country";
    if (meta(f).atlas_border) return meta(f).atlas_border;
    if (!f.lore_entry_id && category === "landmass" && !/\b(pole|polar)\b/i.test(f.label ?? ""))
      return "continent";
    if (linked && jurisdiction(linked) && category === "political") return "state";
    if (category === "political" && !f.lore_entry_id) return "country";
    return null;
  }
  const allowed = (f: Feature) => !f.is_secret && (!f.lore_entry_id || byId.has(f.lore_entry_id));
  const parents = records.filter(
    (f) => allowed(f) && ["continent", "country"].includes(kind(f) ?? ""),
  );
  function choices(parent: Feature, level: BorderLevel) {
    if (!parent.lore_entry_id) return [];
    const parentId = parent.lore_entry_id,
      realm = scope.get(parentId)?.realmId;
    return safe
      .filter((e) => {
        if (placed.has(e.id) || !(level === "country" ? country(e) : jurisdiction(e))) return false;
        const location = scope.get(e.id);
        if (
          !location?.ancestors.has(parentId) ||
          location.realmId !== realm ||
          location.realms.length > 1
        )
          return false;
        const directStates = level === "state" && byId.get(parentId)?.type === "continent";
        if (
          directStates &&
          [...location.ancestors].some((id) => {
            const e = byId.get(id);
            return !!e && country(e);
          })
        )
          return false;
        const candidates = [...location.ancestors]
          .map((id) => byId.get(id))
          .filter(
            (p) => p && (level === "country" || directStates ? p.type === "continent" : country(p)),
          );
        return candidates.length === 1;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  function existing(parent: Feature, level: BorderLevel) {
    return records.filter((f) => {
      if (f.id === parent.id || kind(f) !== level) return false;
      if (meta(f).atlas_parent === parent.id) return true;
      return area(clipping.intersection(poly(f.geometry), poly(parent.geometry))) > 1e-10;
    });
  }
  return { parents, choices, kind, existing, allowed, byId };
}
