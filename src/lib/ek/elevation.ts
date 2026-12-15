// Elevation model: Spark reads the map art into a few editable anchors (peaks, ridges, plateaus);
// the browser interpolates them into a smooth heightfield. Pure functions; coords are normalised 0..1.
import { applyAffine, invertAffine, pointInPolygon, type Affine, type Pt } from "@/lib/ek/geometry";
import { encodeSculpt, sculptGridSchema, sculptOffset, sculptSamples, type SculptGrid } from "./sculpt-grid";
import {detailedElevation,terrainDetailSchema,type TerrainDetail} from "./terrain-detail";

export type Peak = { x: number; y: number; m: number; r: number; name: string };
export type Ridge = { pts: Pt[]; m: number; w: number };
export type Plateau = { pts: Pt[]; m: number };
export type ElevationModel = { version: 1; lowlandM: number; peaks: Peak[]; ridges: Ridge[]; plateaus: Plateau[]; notes: string; sourceImagePath?: string; detail?: TerrainDetail; sculpt?: SculptGrid };

/** Legacy data belongs to the first artwork only; replacements need an explicit source. */
export function matchesMapArtwork(data: { sourceImagePath?: string } | null | undefined, imagePath: string | null | undefined) {
  if (!data || !imagePath) return false;
  return data.sourceImagePath ? data.sourceImagePath === imagePath : /\/v1\.[^/]+$/.test(imagePath);
}

export const elevationPath = (projectId: string, mapId: string) => `${projectId}/elevation/${mapId}.json`;

/** Bound the longest raster axis so unusually tall maps cannot allocate enormous fields. */
export function terrainGridSize(width: number, height: number, longest = 384) {
  const limit = Math.max(8, Math.min(1024, Number.isFinite(longest) ? Math.round(longest) : 384));
  const w = Number.isFinite(width) && width > 0 ? width : 1;
  const h = Number.isFinite(height) && height > 0 ? height : 1;
  return { gw: Math.max(8, Math.round(limit * w / Math.max(w,h))), gh: Math.max(8, Math.round(limit * h / Math.max(w,h))) };
}
export function automaticContourInterval(maximum: number) {
  return maximum > 3000 ? 500 : maximum > 1200 ? 250 : maximum >= 100 ? 100 : maximum >= 40 ? 25 : 10;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : a));
const cp = (p: Pt): Pt => [clamp(p[0], 0, 1), clamp(p[1], 0, 1)];

/** Sanitise AI or stored data into a safe model (altitudes 0..9000 m, radii 0.005..0.5). */
export function cleanModel(raw: Partial<ElevationModel> | null | undefined): ElevationModel {
  const r = raw ?? {};
  return {
    version: 1,
    ...(typeof r.sourceImagePath === "string" ? { sourceImagePath: r.sourceImagePath } : {}),
    ...(r.detail!==undefined?{detail:terrainDetailSchema.parse(r.detail)}:{}),
    ...(r.sculpt!==undefined?{sculpt:sculptGridSchema.parse(r.sculpt)}:{}),
    lowlandM: clamp(r.lowlandM ?? 80, 0, 2000),
    peaks: (r.peaks ?? []).slice(0, 80).map((p) => ({ x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1), m: clamp(p.m, 0, 9000), r: clamp(p.r, 0.005, 0.5), name: String(p.name ?? "").slice(0, 60) })),
    ridges: (r.ridges ?? []).slice(0, 40).filter((g) => g.pts?.length >= 2).map((g) => ({ pts: g.pts.slice(0, 40).map(cp), m: clamp(g.m, 0, 9000), w: clamp(g.w, 0.005, 0.3) })),
    plateaus: (r.plateaus ?? []).slice(0, 30).filter((g) => g.pts?.length >= 3).map((g) => ({ pts: g.pts.slice(0, 40).map(cp), m: clamp(g.m, 0, 6000) })),
    notes: String(r.notes ?? "").slice(0, 500),
  };
}

function segDist(px: number, py: number, a: Pt, b: Pt, ax: number) {
  const x1 = a[0] * ax, y1 = a[1], x2 = b[0] * ax, y2 = b[1];
  const dx = x2 - x1, dy = y2 - y1; const L = dx * dx + dy * dy || 1e-12;
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / L, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** Altitude in metres at a land point. `aspect` = width/height so distances are uniform on screen. */
export function heightAt(m: ElevationModel, x: number, y: number, aspect = 1): number {
  // New detailed terrain retains the original planned aspect, independent of raster rounding.
  aspect=m.detail?.aspect??aspect;
  let h = m.lowlandM,weight=1;
  for (const p of m.plateaus) if (pointInPolygon([x, y], p.pts)) {h = Math.max(h, p.m);weight=0;}
  const px = x * aspect;
  for (const p of m.peaks) {
    const d = Math.hypot(px - p.x * aspect, y - p.y) / p.r;
    if (d < 3) h = Math.max(h, m.lowlandM + (p.m - m.lowlandM) * Math.exp(-d * d));
    if(m.detail)weight=Math.min(weight,d/.4);
  }
  for (const g of m.ridges) {
    let d = Infinity; for (let i = 1; i < g.pts.length; i++) d = Math.min(d, segDist(px, y, g.pts[i - 1], g.pts[i], aspect));
    const t = d / g.w; if (t < 3) h = Math.max(h, m.lowlandM + (g.m - m.lowlandM) * Math.exp(-t * t));
    if(m.detail)weight=Math.min(weight,t/.35);
  }
  const terrain = m.detail ? detailedElevation(h, m.lowlandM, x, y, weight, m.detail) : h;
  // Sculpting is the last operation. Lower and flatten must be able to cut
  // through a previously saved summit, ridge or procedurally detailed slope.
  return m.sculpt ? clamp(terrain + sculptOffset(m.sculpt, x, y), 0, 9000) : terrain;
}

/** Image and text providers receive measured samples, never the encoded grid. */
export function elevationForPrompt(model: ElevationModel) {
  if (!model.sculpt) return model;
  const { sculpt, sourceImagePath: _source, ...anchors } = model;
  const sculptedHeights = sculptSamples(sculpt).map(({ x, y }) => ({
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    metres: Math.round(heightAt(model, x, y, sculpt.width / sculpt.height)),
  }));
  return { ...anchors, sculptedHeights };
}

/** Reject draft terrain that falls outside the land visible in this artwork. */
export function validateElevationLand(model: ElevationModel, mask: Uint8Array, width: number, height: number): ElevationModel {
  const onLand = ([x, y]: Pt) => mask[Math.min(height - 1, Math.floor(y * height)) * width + Math.min(width - 1, Math.floor(x * width))] === 1;
  const followsLand = (points: Pt[]) => points.slice(1).every(([x, y], index) => {
    const [startX, startY] = points[index];
    const steps = Math.max(1, Math.ceil(Math.hypot((x - startX) * width, (y - startY) * height)));
    let land = 0;
    for (let i = 0; i <= steps; i++) {
      if (onLand([startX + (x - startX) * i / steps, startY + (y - startY) * i / steps])) land++;
    }
    return land / (steps + 1) >= 0.8;
  });

  return {
    ...model,
    peaks: model.peaks.filter(({ x, y }) => onLand([x, y])),
    ridges: model.ridges.filter(({ pts }) => followsLand(pts)),
    plateaus: model.plateaus.filter(({ pts }) => followsLand([...pts, pts[0]])),
  };
}

/** Heightfield on a gw×gh grid; water cells (mask 0) are sea level. */
export function heightfield(m: ElevationModel, mask: Uint8Array | null, gw: number, gh: number, aspect = gw / gh): Float32Array {
  const out = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const k = j * gw + i; if (mask && !mask[k]) continue;
    out[k] = heightAt(m, (i + 0.5) / gw, (j + 0.5) / gh, aspect);
  }
  return out;
}

export type ElevationRamp = [number, [number, number, number]][];
export function elevColor(h: number, ramp: ElevationRamp): [number, number, number] {
  if (h <= ramp[0][0]) return ramp[0][1];
  for (let i = 1; i < ramp.length; i++) if (h <= ramp[i][0]) {
    const [a, ca] = ramp[i - 1], [b, cb] = ramp[i]; const t = (h - a) / (b - a);
    return [0, 1, 2].map((c) => Math.round(ca[c] + (cb[c] - ca[c]) * t)) as [number, number, number];
  }
  return ramp[ramp.length - 1][1];
}

/** Hypsometric tint + hillshade (sun from the north-west) as RGBA; sea cells stay transparent. cellM = metres per grid cell. */
export function reliefImage(hf: Float32Array, mask: Uint8Array | null, gw: number, gh: number, cellM: number, ramp?: ElevationRamp): Uint8ClampedArray {
  const px = new Uint8ClampedArray(gw * gh * 4);
  const at = (i: number, j: number) => hf[clamp(j, 0, gh - 1) * gw + clamp(i, 0, gw - 1)];
  const lx = -0.6, ly = -0.6, lz = 0.53; const ex = 4; // vertical exaggeration so hills read at world scale
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const k = j * gw + i; if (mask && !mask[k]) continue;
    const dx = (at(i + 1, j) - at(i - 1, j)) * ex / (2 * cellM), dy = (at(i, j + 1) - at(i, j - 1)) * ex / (2 * cellM);
    const n = Math.hypot(dx, dy, 1); const shade = clamp((-dx * lx - dy * ly + lz) / n, 0, 1);
    const [r, g, b] = ramp ? elevColor(hf[k], ramp) : [128, 128, 128];
    // Flat terrain matches the legend exactly; slopes only adjust luminance subtly.
    const s = 1 + (shade - lz) * 0.18;
    px[k * 4] = r * s; px[k * 4 + 1] = g * s; px[k * 4 + 2] = b * s; px[k * 4 + 3] = 255;
  }
  return px;
}

/** Contour lines every `step` metres as a mask of boundary cells. */
export function contourCells(hf: Float32Array, gw: number, gh: number, step: number): Uint8Array {
  const o = new Uint8Array(gw * gh);
  for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) {
    const k = j * gw + i; const a = Math.floor(hf[k] / step);
    if (hf[k] > 0 && (a !== Math.floor(hf[k + 1] / step) || a !== Math.floor(hf[k + gw] / step))) o[k] = 1;
  }
  return o;
}

export const fmtAlt = (m: number) => `${Math.round(m).toLocaleString()} m`;

type ContourPoint = { point: Pt; neighbours: number[] };

function contourLinework(points: Map<number, ContourPoint>) {
  const visited = new Set<number>();
  const paths: string[] = [];
  const trace = (start: number) => {
    let index: number | undefined = start;
    const line: Pt[] = [];
    let closed = false;
    while (index !== undefined) {
      const current: ContourPoint = points.get(index)!;
      const last = line.at(-1);
      if (!last || last[0] !== current.point[0] || last[1] !== current.point[1]) line.push(current.point);
      visited.add(index);
      const previous: number = index;
      index = current.neighbours.find((neighbour) => !visited.has(neighbour));
      if (index === undefined) closed = current.neighbours.length === 2 && previous !== start && current.neighbours.includes(start) && line.length > 2;
    }
    if (line.length > 1) {
      const coordinates = line.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`);
      paths.push(`M${coordinates.join("L")}${closed ? "Z" : ""}`);
    }
  };

  // Coastlines and map edges produce open contours. Start from those endpoints, then trace loops.
  for (const [index, point] of points) {
    if (point.neighbours.length === 1 && !visited.has(index)) trace(index);
  }
  for (const index of points.keys()) if (!visited.has(index)) trace(index);
  return paths.join("");
}

/** Continuous contours of the same terrain samples used by the heatmap. */
export function contourPaths(hf: Float32Array, mask: Uint8Array, gw: number, gh: number, step: number) {
  let major = "", minor = "";
  if (!Number.isFinite(step) || step <= 0 || gw < 2 || gh < 2 || hf.length !== gw * gh || mask.length !== hf.length) return { major, minor };
  const max = hf.reduce((a, b) => Math.max(a, b), 0);
  // Avoid freezing the editor with excessively dense contour requests.
  if (max / step > 100) return { major, minor };
  for (let level = step; level <= max; level += step) {
    const points = new Map<number, ContourPoint>();
    for (let y = 0; y < gh - 1; y++) for (let x = 0; x < gw - 1; x++) {
      const k = y * gw + x;
      const right = k + 1, below = k + gw, diagonal = below + 1;
      if (!mask[k] || !mask[right] || !mask[below] || !mask[diagonal]) continue;
      const a = hf[k], b = hf[right], c = hf[diagonal], d = hf[below];
      if (Math.min(a, b, c, d) >= level || Math.max(a, b, c, d) < level) continue;
      const values = [a - level, b - level, c - level, d - level];
      const high = values.map((height) => height >= 0);

      // Shared raster edges use the same ID in both adjacent squares.
      const edgeIds = [k * 2, (k + 1) * 2 + 1, (k + gw) * 2, k * 2 + 1];
      const corners: Pt[] = [[x + 0.5, y + 0.5], [x + 1.5, y + 0.5], [x + 1.5, y + 1.5], [x + 0.5, y + 1.5]];
      const hits: number[] = [];
      for (let edge = 0; edge < 4; edge++) {
        const next = (edge + 1) % 4;
        if (high[edge] === high[next]) continue;
        const id = edgeIds[edge];
        hits.push(id);
        if (points.has(id)) continue;
        const [ax, ay] = corners[edge], [bx, by] = corners[next];
        const t = -values[edge] / (values[next] - values[edge]);
        points.set(id, { point: [ax + (bx - ax) * t, ay + (by - ay) * t], neighbours: [] });
      }
      // In a saddle, use the bilinear surface to decide which crossings join.
      if (hits.length === 4 && values[0] * values[2] < values[1] * values[3]) hits.unshift(hits.pop()!);
      for (let i = 0; i + 1 < hits.length; i += 2) {
        points.get(hits[i])!.neighbours.push(hits[i + 1]);
        points.get(hits[i + 1])!.neighbours.push(hits[i]);
      }
    }
    const path = contourLinework(points);
    if (Math.round(level / step) % 5 === 0) major += path; else minor += path;
  }
  return { major, minor };
}

/** Parent terrain re-expressed in a child map's coordinates. `m` maps child -> parent coords.
 *  Anchors well outside the child are dropped; sizes scale with the zoom. */
export function resampleElevation(parent: ElevationModel, m: Affine, sourceImagePath?: string): ElevationModel | null {
  const inv = invertAffine(m); if (!inv) return null;
  const sx = Math.hypot(inv[0], inv[3]); const T = (p: Pt) => applyAffine(inv, p);
  const near = (p: Pt, pad: number) => p[0] > -pad && p[0] < 1 + pad && p[1] > -pad && p[1] < 1 + pad;
  const peaks = parent.peaks.map((p) => { const [x, y] = T([p.x, p.y]); return { ...p, x, y, r: p.r * sx }; }).filter((p) => near([p.x, p.y], p.r * 3));
  const ridges = parent.ridges.map((g) => ({ ...g, pts: g.pts.map(T), w: g.w * sx })).filter((g) => g.pts.some((p) => near(p, g.w * 3)));
  const plateaus = parent.plateaus.map((g) => ({ ...g, pts: g.pts.map(T) })).filter((g) => g.pts.some((p) => near(p, 0.2)) || pointInPolygon([0.5, 0.5], g.pts));
  const child = cleanModel({ lowlandM: parent.lowlandM, peaks, ridges, plateaus, notes: "Carried from the wider map's terrain.", sourceImagePath });
  const grid = parent.sculpt;
  if (!grid) return child;
  if (m[0] === 1 && m[4] === 1 && !m[1] && !m[2] && !m[3] && !m[5]) {
    return cleanModel({ ...child, sculpt: grid, ...(parent.detail ? { detail: parent.detail } : {}) });
  }

  // A cropped, editable anchor can move to the edge, or be capped in size.
  // Preserve the actual parent surface there, including flattened summits.
  // The common case of a flat base only needs the signed edit itself.
  const { gw, gh } = terrainGridSize(
    Math.hypot(m[0] * grid.width, m[3] * grid.height),
    Math.hypot(m[1] * grid.width, m[4] * grid.height),
  );
  const delta = new Float32Array(gw * gh);
  const shaped = parent.detail || parent.peaks.length || parent.ridges.length || parent.plateaus.length;
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const u = (i + 0.5) / gw, v = (j + 0.5) / gh;
    const [x, y] = applyAffine(m, [u, v]);
    if (x < 0 || x > 1 || y < 0 || y > 1) continue;
    delta[j * gw + i] = shaped
      ? heightAt(parent, x, y, grid.width / grid.height) - heightAt(child, u, v, gw / gh)
      : sculptOffset(grid, x, y);
  }
  const sculpt = encodeSculpt(delta, gw, gh);
  return sculpt ? cleanModel({ ...child, sculpt }) : child;
}
