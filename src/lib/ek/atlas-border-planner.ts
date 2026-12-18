import clipping from "polygon-clipping";
import type { Feature, Layer, LoreEntry, MapRow, Relationship } from "./api";
import { applyAffine, bbox, invertAffine, pointInPolygon, type Pt } from "./geometry";
import { polygonArea } from "./landmass";
import { validMapTransform } from "./atlas-integrity";
import { MAX_APPROVED_COASTLINE_VERTICES } from "./approved-coastlines";
import { loreBoundary } from "./lore-drafts";
import { landmassRole } from "./atlas-silhouette-lore";
import { namedAreaLayer, namedRegionKind } from "./atlas-named-geography";
import { permanentLocation, publicCanonical, resolveGeographicRealms } from "./geographic-realm";

export type BorderLevel = "country" | "state" | "region" | "area";
export type BorderParentKind = "continent" | "country" | "state" | "region";
export const borderLevelNames: Record<BorderLevel, { unit: string; plural: string }> = {
  country: {unit:"Country",plural:"Countries"},
  state: {unit:"State",plural:"States"},
  region: {unit:"Region",plural:"Regions"},
  area: {unit:"Area",plural:"Areas"},
};
export function mapBorderKind(scale: string): BorderParentKind | null {
  switch (scale) {
    case "continent": return "continent";
    case "kingdom": return "country";
    case "province": return "state";
    case "region": return "region";
    default: return null;
  }
}
export function nextBorderLevel(kind: BorderParentKind, directStates = false): BorderLevel {
  return kind === "continent" ? directStates ? "state" : "country" : kind === "country" ? "state" : kind === "state" ? "region" : "area";
}
export function divideMapLabel(scale:string) {
  return scale === "province" ? "Regions" : scale === "region" ? "Subregions" : scale === "kingdom" ? "States" : "Divide";
}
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

export type BorderDivider = { index: number; path: Pt[]; line: Pt[]; manual?: boolean };
type Options = {
  existing?: Pt[][];
  rivers?: Pt[][];
  traces?: Pt[][];
  seed?: number;
  aspect?: number;
  replay?: BorderDivider[];
  undivided?: boolean;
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

// Position along the ring is edge index plus the fraction along that edge.
// Reproject snapped points so that a trace cannot leave a hairline gap.
type ShorePoint = { position: number; point: Pt };
function shorePoint(ring: Pt[], p: Pt): ShorePoint | undefined {
  let best: ShorePoint | undefined;
  let distance = 2e-9;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length];
    if (Math.hypot(p[0] - a[0], p[1] - a[1]) <= 2e-9) return { position: i, point: a };
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
    if (!(t > 0 && t < 1)) continue;
    const point = between(a, b, t),
      d = Math.hypot(point[0] - p[0], point[1] - p[1]);
    if (d <= distance) {
      distance = d;
      // Leave an exact machine-precision intersection untouched. Neighbours
      // traversing this edge in reverse must share an identical junction.
      best = { position: i + t, point: d < 1e-14 && p.every((v) => v >= 0 && v <= 1) ? p : point };
    }
  }
  return best;
}

/** Follow the two actual boundary arcs instead of extending a line through
 * a second headland or the opposite shore of an inlet. Both new polygons
 * use the identical sequence of control points in opposite directions. */
export function manualDivision(ring: Pt[], divider: BorderDivider, moved: boolean) {
  let path = divider.path;
  if (
    path.length < 2 ||
    path.length > MAX_APPROVED_COASTLINE_VERTICES ||
    path.some((p) => p.length !== 2 || !p.every(Number.isFinite))
  )
    throw Error("Trace a continuous border between two edges.");
  let start = shorePoint(ring, path[0]),
    end = shorePoint(ring, path[path.length - 1]);
  if (!start || !end) {
    // A moved border can change the edge where a later divider ended.
    // Only reclip a previously attached line. A new cut must begin on land edges.
    const pair = moved && cut(ring, path);
    if (!pair) throw Error("Start and finish on the outline of the selected area.");
    path = sharedLine(pair, path);
    start = shorePoint(ring, path[0]);
    end = shorePoint(ring, path[path.length - 1]);
  }
  if (!start || !end || start.position === end.position)
    throw Error("Connect two different points on the outline.");
  const middle = path.slice(1, -1);
  const line = [start.point, ...middle, end.point];
  if (
    middle.some((p) => !pointInPolygon(p, ring) || shorePoint(ring, p)) ||
    line.some((p, i) => i > 0 && !pointInPolygon(between(line[i - 1], p, 0.5), ring))
  )
    throw Error("Stay inside the selected area until reaching the other edge.");
  function arc(a: ShorePoint, b: ShorePoint, returnPath: Pt[]) {
    const stop = b.position + (b.position < a.position ? ring.length : 0);
    const points = [a.point];
    for (let k = Math.floor(a.position) + 1; k < stop; k++) points.push(ring[k % ring.length]);
    // The simple ring check catches self-crossings and segments passing
    // through an inlet even when all sample points are inside.
    const valid = loreBoundary(
      "region",
      [...points, b.point, ...returnPath],
      MAX_APPROVED_COASTLINE_VERTICES,
    );
    if (!valid) throw Error("Trace one border without crossings or tiny fragments.");
    return valid;
  }
  const pair = [arc(start, end, middle.slice().reverse()), arc(end, start, middle)];
  if (Math.abs(polygonArea(pair[0]) + polygonArea(pair[1]) - polygonArea(ring)) > 1e-10)
    throw Error("Keep the entire border inside the selected area.");
  // Keep the first division on the same side as cut(), even if editing
  // changes a polygon's starting vertex, size or winding.
  const signed = ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length];
    return sum + p[0] * q[1] - p[1] * q[0];
  }, 0);
  if (signed > 0) pair.reverse();
  return { pair, line };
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
  const { existing = [], rivers = [], seed = 1, aspect = 1 } = options;
  const replay = options.undivided ? [] : options.replay;
  const traces = replay ? [] : (options.traces ?? []);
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
  const total = options.undivided ? parts.length : count - existing.length;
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
  let moved = false;
  for (const divider of replay ?? []) {
    const { index, path } = divider;
    if (!Number.isInteger(index) || !parts[index]) throw Error("Select an area to divide.");
    const changed = (next: Pt[]) =>
      divider.line.length !== next.length ||
      divider.line.some((p, i) => p[0] !== next[i][0] || p[1] !== next[i][1]);
    if (divider.manual) {
      moved ||= changed(path);
      const { pair, line } = manualDivision(parts[index], divider, moved);
      dividers.push({ index, path: line, line, manual: true });
      // Manual cuts are appended after generated divisions. Keep unrelated
      // placements and their assigned names at their original indexes.
      parts[index] = pair[0];
      parts.push(pair[1]);
      continue;
    }
    const pair = cut(parts[index], path);
    if (!pair) throw Error("That move would break another border. Try a smaller change.");
    divide(index, path, pair);
    moved ||= changed(dividers[dividers.length - 1].line);
  }
  if (parts.length > total) throw Error("Reduce the number of borders first.");
  for (const trace of traces) {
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
    if (meta(f).atlas_border) return meta(f).atlas_border;
    if (linked && country(linked)) return "country";
    if (!f.lore_entry_id && category === "landmass" && !/\b(pole|polar)\b/i.test(f.label ?? ""))
      return "continent";
    if (linked && jurisdiction(linked) && category === "political") return namedAreaLayer(linked)==="region"?"region":"state";
    if (category === "political" && !f.lore_entry_id) return "country";
    return null;
  }
  const allowed = (f: Feature) => !f.is_secret && (!f.lore_entry_id || byId.has(f.lore_entry_id));
  const parents = records.filter(
    (f) => allowed(f) && ["continent", "country", "state", "region"].includes(kind(f) ?? ""),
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
        if (level === "region" || level === "area") {
          // The author must explicitly locate a region within this state
          // (or an area within this region), not merely within the same world.
          const direct=relationships.filter(r=>permanentLocation(r)&&r.source_id===e.id);
          const ancestors=scope.get(parentId)?.ancestors;
          return direct.some(r=>r.target_id===parentId)&&direct.every(r=>r.target_id===parentId||ancestors?.has(r.target_id));
        }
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


/** A named rendered child uses its own registered outline as the default.
 * Padding may contain neighbouring political borders: never choose those as
 * the division parent just because they intersect the crop. */
export function borderParentsForMap(catalog: ReturnType<typeof borderCatalog>, map: Pick<MapRow,"scale"|"name"|"lore_entry_id">, visible: readonly Feature[]) {
  const ids=new Set(visible.map(f=>f.id));
  const candidates=catalog.parents.filter(f=>ids.has(f.id));
  const parentKind=mapBorderKind(map.scale);
  if(map.scale==="world")return {parents:candidates,own:null as Feature|null};
  if(!parentKind)return {parents:[],own:null as Feature|null};
  const rank=(k:string|null|undefined)=>["continent","country","state","region","area"].indexOf(k??"");
  const ownMatches=candidates.filter(f=>map.lore_entry_id?f.lore_entry_id===map.lore_entry_id:!!map.name&&f.label===map.name);
  const own=ownMatches.length===1?ownMatches[0]:null;
  const insideOwn=(f:Feature)=>{
    if(!own)return true;
    try{return area(clipping.difference(poly(f.geometry),poly(own.geometry)))<1e-10;}catch{return false;}
  };
  const parents=candidates.filter(f=>ownMatches.includes(f)||rank(catalog.kind(f))>rank(parentKind)&&insideOwn(f));
  return {parents,own};
}


/** A linked render historically omitted its own lore polygon when copying
 * features. Recover the exact outline from the calibrated parent rather
 * than treating the padded rectangle as the state or requiring a retrace.
 * This is a review-only proxy, not a persisted duplicate. */
export function registeredDivisionOutline(map:MapRow,parent:MapRow|undefined,features:readonly Feature[],layers:readonly Layer[],lore:readonly LoreEntry[],hidden?:ReadonlySet<string>):Feature|null {
  if(!parent||!mapBorderKind(map.scale)||map.calibration_status!=="calibrated"||map.parent_map_id!==parent.id||map.project_id!==parent.project_id||map.realm_id!==parent.realm_id)return null;
  const tf=validMapTransform(map.transform),inv=tf&&invertAffine(tf);
  if(!inv)return null;
  const eligible=new Set(layers.filter(l=>l.visible&&l.category!=="fog"&&!hidden?.has(l.id)).map(l=>l.id));
  const entries=new Map(lore.filter(publicCanonical).map(e=>[e.id,e]));
  const matches=features.filter(f=>{
    if(f.map_id!==parent.id||f.project_id!==map.project_id||f.kind!=="area"||f.is_secret||f.valid_from!=null||f.valid_to!=null||f.style?.region_proposal||f.style?.atlas_world_mask||f.layer_id&&!eligible.has(f.layer_id))return false;
    if(map.lore_entry_id)return f.lore_entry_id===map.lore_entry_id&&entries.has(map.lore_entry_id);
    const kind=mapBorderKind(map.scale);
    return !f.lore_entry_id&&f.label===map.name&&(kind==="continent"?layers.some(l=>l.id===f.layer_id&&l.category==="landmass"):f.style?.atlas_border===kind);
  });
  if(matches.length!==1)return null;
  const source=matches[0],vertices=source.geometry.map(p=>applyAffine(inv,p));
  if(!vertices.every(p=>p.every(n=>Number.isFinite(n)&&n>=-1e-8&&n<=1+1e-8)))return null;
  const geometry=loreBoundary("region",vertices.map(p=>p.map(n=>Math.max(0,Math.min(1,n))) as Pt),MAX_APPROVED_COASTLINE_VERTICES);
  if(!geometry)return null;
  return {...source,id:"registered:"+source.id,map_id:map.id,geometry,label:map.name,style:{...source.style,atlas_parent:undefined}};
}
