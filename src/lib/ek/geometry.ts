// Spatial math for Everkindle. All map positions are normalised image coords (0..1).
// A child->parent transform is an affine matrix [a,b,c,d,e,f]:
//   px = a*x + b*y + c ;  py = d*x + e*y + f
export type Pt = [number, number];
export type Affine = [number, number, number, number, number, number];
export type CalibrationStatus = "uncalibrated" | "approximate" | "calibrated";
export interface Anchor { child: Pt; parent: Pt }
export interface Rect { x0: number; y0: number; x1: number; y1: number }

export const CALIBRATED_RMS = 0.01;

export function applyAffine(m: Affine, p: Pt): Pt {
  return [m[0] * p[0] + m[1] * p[1] + m[2], m[3] * p[0] + m[4] * p[1] + m[5]];
}

export function invertAffine(m: Affine): Affine | null {
  const [a, b, c, d, e, f] = m;
  const det = a * e - b * d;
  if (Math.abs(det) < 1e-12) return null;
  return [e / det, -b / det, (b * f - c * e) / det, -d / det, a / det, (c * d - a * f) / det];
}

export function normRect(r: Rect): Rect {
  return { x0: Math.min(r.x0, r.x1), y0: Math.min(r.y0, r.y1), x1: Math.max(r.x0, r.x1), y1: Math.max(r.y0, r.y1) };
}

export function rectToAffine(r: Rect): Affine {
  const n = normRect(r);
  return [n.x1 - n.x0, 0, n.x0, 0, n.y1 - n.y0, n.y0];
}

export function coverageFromAffine(m: Affine): Pt[] {
  return ([[0, 0], [1, 0], [1, 1], [0, 1]] as Pt[]).map((p) => applyAffine(m, p));
}

export function rmsError(m: Affine, anchors: Anchor[]): number {
  if (!anchors.length) return 0;
  const s = anchors.reduce((acc, an) => {
    const q = applyAffine(m, an.child);
    return acc + (q[0] - an.parent[0]) ** 2 + (q[1] - an.parent[1]) ** 2;
  }, 0);
  return Math.sqrt(s / anchors.length);
}

function solve3(M: number[][], v: number[]): number[] | null {
  // Cramer's rule for 3x3
  const det = (A: number[][]) =>
    A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) -
    A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) +
    A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
  const D = det(M);
  if (Math.abs(D) < 1e-12) return null;
  return [0, 1, 2].map((i) => det(M.map((row, r) => row.map((val, c) => (c === i ? v[r] : val)))) / D);
}

/**
 * Fit a child->parent transform.
 * - no anchors + coverage rect: approximate (rect placement)
 * - 1 anchor: needs coverage rect for scale; shifts rect so the anchor matches; approximate
 * - 2 anchors: similarity transform in pixel space (rotation + uniform scale); approximate
 * - 3+ anchors: least-squares affine; calibrated when RMS error < CALIBRATED_RMS
 */
export function fitTransform(opts: {
  anchors: Anchor[];
  coverage?: Rect | null;
  childSize?: { w: number; h: number };
  parentSize?: { w: number; h: number };
}): { matrix: Affine | null; status: CalibrationStatus; error: number | null } {
  const { anchors, coverage } = opts;
  if (anchors.length === 0) {
    if (!coverage) return { matrix: null, status: "uncalibrated", error: null };
    return { matrix: rectToAffine(coverage), status: "approximate", error: null };
  }
  if (anchors.length === 1) {
    if (!coverage) return { matrix: null, status: "uncalibrated", error: null };
    const m = rectToAffine(coverage);
    const q = applyAffine(m, anchors[0].child);
    m[2] += anchors[0].parent[0] - q[0];
    m[5] += anchors[0].parent[1] - q[1];
    return { matrix: m, status: "approximate", error: null };
  }
  if (anchors.length === 2) {
    const cw = opts.childSize?.w ?? 1, ch = opts.childSize?.h ?? 1;
    const pw = opts.parentSize?.w ?? 1, ph = opts.parentSize?.h ?? 1;
    const [A, B] = anchors;
    const c1 = { x: A.child[0] * cw, y: A.child[1] * ch }, c2 = { x: B.child[0] * cw, y: B.child[1] * ch };
    const p1 = { x: A.parent[0] * pw, y: A.parent[1] * ph }, p2 = { x: B.parent[0] * pw, y: B.parent[1] * ph };
    const dcx = c2.x - c1.x, dcy = c2.y - c1.y, dpx = p2.x - p1.x, dpy = p2.y - p1.y;
    const den = dcx * dcx + dcy * dcy;
    if (den < 1e-12) return { matrix: null, status: "uncalibrated", error: null };
    const sa = (dcx * dpx + dcy * dpy) / den; // s*cos
    const sb = (dcx * dpy - dcy * dpx) / den; // s*sin
    const tx = p1.x - (sa * c1.x - sb * c1.y);
    const ty = p1.y - (sb * c1.x + sa * c1.y);
    // pixel: P = [sa -sb; sb sa] C + t, convert to normalised
    const m: Affine = [(sa * cw) / pw, (-sb * ch) / pw, tx / pw, (sb * cw) / ph, (sa * ch) / ph, ty / ph];
    return { matrix: m, status: "approximate", error: 0 };
  }
  // least squares affine
  let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0;
  let bx = [0, 0, 0], by = [0, 0, 0];
  for (const an of anchors) {
    const [x, y] = an.child, [X, Y] = an.parent;
    sxx += x * x; sxy += x * y; syy += y * y; sx += x; sy += y;
    bx = [bx[0] + x * X, bx[1] + y * X, bx[2] + X];
    by = [by[0] + x * Y, by[1] + y * Y, by[2] + Y];
  }
  const N = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, anchors.length]];
  const r1 = solve3(N, bx), r2 = solve3(N, by);
  if (!r1 || !r2) return { matrix: null, status: "uncalibrated", error: null };
  const m: Affine = [r1[0], r1[1], r1[2], r2[0], r2[1], r2[2]];
  const err = rmsError(m, anchors);
  return { matrix: m, status: err < CALIBRATED_RMS ? "calibrated" : "approximate", error: err };
}

export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function bbox(points: Pt[]): Rect {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

export function centroid(points: Pt[]): Pt {
  const n = points.length || 1;
  return [points.reduce((s, p) => s + p[0], 0) / n, points.reduce((s, p) => s + p[1], 0) / n];
}

/** Is a feature active in a given year? null bounds mean open-ended. */
export function activeInYear(year: number | null, from: number | null, to: number | null): boolean {
  if (year === null) return true;
  if (from !== null && year < from) return false;
  if (to !== null && year > to) return false;
  return true;
}

/** Map parent-normalised points into a child map's normalised coords using its child->parent transform. */
export function toChildCoords(m: Affine, pts: Pt[]): Pt[] | null {
  const inv = invertAffine(m);
  return inv ? pts.map((p) => applyAffine(inv, p)) : null;
}

/** Expand a rect (normalised, in an image of W x H px) so its pixel aspect equals `aspect`, staying within the image. */
export function rectToAspect(r: Rect, aspect: number, W: number, H: number): Rect {
  const n = normRect(r);
  let w = (n.x1 - n.x0) * W, h = (n.y1 - n.y0) * H;
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  if (w > W) { w = W; h = w / aspect; }
  if (h > H) { h = H; w = h * aspect; }
  const cx = ((n.x0 + n.x1) / 2) * W, cy = ((n.y0 + n.y1) / 2) * H;
  const x0 = Math.min(Math.max(0, cx - w / 2), W - w), y0 = Math.min(Math.max(0, cy - h / 2), H - h);
  return { x0: x0 / W, y0: y0 / H, x1: (x0 + w) / W, y1: (y0 + h) / H };
}

/** A user-drawn re-render rectangle is an outer limit. Fit a supported
 * raster inside it, without pulling in pixels beyond either chosen corner. */
export function aspectInsideSelection(r: Rect, aspect: number, W: number, H: number): Rect {
  const n = normRect(r);
  const dx = n.x1 - n.x0, dy = n.y1 - n.y0;
  const insetX = Math.max(0, (dx - dy * H * aspect / W) / 2);
  const insetY = Math.max(0, (dy - dx * W / (aspect * H)) / 2);
  return { x0:n.x0+insetX, y0:n.y0+insetY, x1:n.x1-insetX, y1:n.y1-insetY };
}

/**
 * Project parent-map shapes into a child map (child = inverse of child→parent transform).
 * Scale rule: keep shapes that touch the child frame; drop areas that swallow the whole frame
 * (they are the context the child sits in, not something to draw on it).
 */
export function projectIntoChild<T extends { geometry: Pt[]; kind: string }>(m: Affine, items: T[]): (T & { childGeom: Pt[] })[] {
  const out: (T & { childGeom: Pt[] })[] = [];
  for (const it of items) {
    const g = toChildCoords(m, it.geometry); if (!g) continue;
    const xs = g.map((p) => p[0]), ys = g.map((p) => p[1]);
    const b = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    if (b.x1 < 0 || b.y1 < 0 || b.x0 > 1 || b.y0 > 1) continue;
    if (it.kind === "area" && b.x0 <= 0 && b.y0 <= 0 && b.x1 >= 1 && b.y1 >= 1) continue;
    out.push({ ...it, childGeom: g });
  }
  return out;
}

/**
 * Lift child-map shapes (towns, areas, routes) up onto the parent using the child→parent transform,
 * so anything drawn while zoomed in renders on the wider map at the right scale.
 * Scale rule: markers always show; areas/routes smaller than `minSize` (parent-normalised) are dropped
 * because they would be sub-pixel clutter at the parent's scale.
 */
export function projectIntoParent<T extends { geometry: Pt[]; kind: string }>(m: Affine, items: T[], minSize = 0.004): (T & { parentGeom: Pt[]; parentPt: Pt })[] {
  const out: (T & { parentGeom: Pt[]; parentPt: Pt })[] = [];
  for (const it of items) {
    if (!it.geometry?.length || it.kind === "label") continue;
    const g = it.geometry.map((p) => applyAffine(m, p));
    const b = bbox(g);
    if (b.x1 < 0 || b.y1 < 0 || b.x0 > 1 || b.y0 > 1) continue;
    if (it.kind !== "marker" && Math.max(b.x1 - b.x0, b.y1 - b.y0) < minSize) continue;
    out.push({ ...it, parentGeom: g, parentPt: g[0] });
  }
  return out;
}
