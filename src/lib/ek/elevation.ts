// Elevation model: Spark reads the map art into a few editable anchors (peaks, ridges, plateaus);
// the browser interpolates them into a smooth heightfield. Pure functions; coords are normalised 0..1.
import { applyAffine, invertAffine, pointInPolygon, type Affine, type Pt } from "@/lib/ek/geometry";

export type Peak = { x: number; y: number; m: number; r: number; name: string };
export type Ridge = { pts: Pt[]; m: number; w: number };
export type Plateau = { pts: Pt[]; m: number };
export type ElevationModel = { version: 1; lowlandM: number; peaks: Peak[]; ridges: Ridge[]; plateaus: Plateau[]; notes: string; sourceImagePath?: string };

/** Legacy data belongs to the first artwork only; replacements need an explicit source. */
export function matchesMapArtwork(data: { sourceImagePath?: string } | null | undefined, imagePath: string | null | undefined) {
  if (!data || !imagePath) return false;
  return data.sourceImagePath ? data.sourceImagePath === imagePath : /\/v1\.[^/]+$/.test(imagePath);
}

export const elevationPath = (projectId: string, mapId: string) => `${projectId}/elevation/${mapId}.json`;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : a));
const cp = (p: Pt): Pt => [clamp(p[0], 0, 1), clamp(p[1], 0, 1)];

/** Sanitise AI or stored data into a safe model (altitudes 0..9000 m, radii 0.005..0.5). */
export function cleanModel(raw: Partial<ElevationModel> | null | undefined): ElevationModel {
  const r = raw ?? {};
  return {
    version: 1,
    ...(typeof r.sourceImagePath === "string" ? { sourceImagePath: r.sourceImagePath } : {}),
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
  let h = m.lowlandM;
  for (const p of m.plateaus) if (pointInPolygon([x, y], p.pts)) h = Math.max(h, p.m);
  const px = x * aspect;
  for (const p of m.peaks) { const d = Math.hypot(px - p.x * aspect, y - p.y) / p.r; if (d < 3) h = Math.max(h, m.lowlandM + (p.m - m.lowlandM) * Math.exp(-d * d)); }
  for (const g of m.ridges) {
    let d = Infinity; for (let i = 1; i < g.pts.length; i++) d = Math.min(d, segDist(px, y, g.pts[i - 1], g.pts[i], aspect));
    const t = d / g.w; if (t < 3) h = Math.max(h, m.lowlandM + (g.m - m.lowlandM) * Math.exp(-t * t));
  }
  return h;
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

/** Interpolated marching-squares contours: vector paths stay crisp at any map zoom. */
export function contourPaths(hf: Float32Array, mask: Uint8Array, gw: number, gh: number, step: number) {
  let major = "", minor = "";
  const max = hf.reduce((a, b) => Math.max(a, b), 0);
  for (let level = step; level <= max; level += step) {
    let path = "";
    for (let y = 0; y < gh - 1; y++) for (let x = 0; x < gw - 1; x++) {
      const k = y * gw + x;
      const ids = [k, k + 1, k + gw + 1, k + gw];
      if (ids.some((id) => !mask[id])) continue;
      const points: Pt[] = [[x + 0.5, y + 0.5], [x + 1.5, y + 0.5], [x + 1.5, y + 1.5], [x + 0.5, y + 1.5]];
      const hits: Pt[] = [];
      for (let e = 0; e < 4; e++) {
        const next = (e + 1) % 4, a = hf[ids[e]], b = hf[ids[next]];
        if ((a >= level) === (b >= level)) continue;
        const t = (level - a) / (b - a);
        hits.push([points[e][0] + (points[next][0] - points[e][0]) * t, points[e][1] + (points[next][1] - points[e][1]) * t]);
      }
      for (let h = 0; h + 1 < hits.length; h += 2) {
        path += `M${hits[h][0].toFixed(2)},${hits[h][1].toFixed(2)}L${hits[h + 1][0].toFixed(2)},${hits[h + 1][1].toFixed(2)}`;
      }
    }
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
  return cleanModel({ lowlandM: parent.lowlandM, peaks, ridges, plateaus, notes: "Carried from the wider map's terrain.", sourceImagePath });
}
