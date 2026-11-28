// Landmass outlining and polygon slicing. Pure functions; coords are normalised 0..1.
import type { Pt } from "@/lib/ek/geometry";

/** Blue/cyan water and desaturated parchment seas; warm ochre terrain stays land. */
export const isWater = (r: number, g: number, b: number) =>
  (b > r + 18 && b + 10 >= g)
  || (g > r + 18 && b > r + 18)
  || (r >= 70 && r < 215 && g >= r - (r >= 145 ? 12 : 2) && g - b >= 8 && g - b <= 35);

/** Land mask (1 = land) from RGBA pixels. */
export function landMask(rgba: Uint8ClampedArray | number[], w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) m[i] = rgba[i * 4 + 3] === 0 || isWater(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) ? 0 : 1;
  return m;
}

/** Fill tiny holes / remove specks with one majority-filter pass, so rivers and noise don't split land. */
export function smoothMask(m: Uint8Array, w: number, h: number): Uint8Array {
  const o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; n++; s += m[yy * w + xx];
    }
    o[y * w + x] = s * 2 > n ? 1 : 0;
  }
  return o;
}

/** Douglas–Peucker simplification on a closed ring. */
export function simplify(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 4) return pts;
  const dp = (a: number, b: number, out: Pt[]) => {
    let best = -1, bi = -1; const [ax, ay] = pts[a], [bx, by] = pts[b]; const L = Math.hypot(bx - ax, by - ay) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L; if (d > best) { best = d; bi = i; } }
    if (best > eps) { dp(a, bi, out); out.push(pts[bi]); dp(bi, b, out); }
  };
  // split ring at its farthest point from the start so both halves are open chains
  let far = 0, fd = -1; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > fd) { fd = d; far = i; } }
  const ring = [...pts, pts[0]]; const end = ring.length - 1;
  const out: Pt[] = [ring[0]]; dp(0, far, out); out.push(ring[far]);
  const save = pts; pts = ring; const out2: Pt[] = []; dp(far, end, out2); pts = save;
  return [...out, ...out2];
}

/** Outer contour of one component (Moore-neighbour tracing) in pixel coords. */
function trace(lab: Int32Array, w: number, h: number, id: number, sx: number, sy: number): Pt[] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && lab[y * w + x] === id;
  const D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const pts: Pt[] = [[sx, sy]]; let x = sx, y = sy, dir = 7;
  for (let guard = 0; guard < w * h * 4; guard++) {
    let found = false;
    for (let k = 0; k < 8; k++) {
      const d = (dir + 6 + k) % 8; const nx = x + D[d][0], ny = y + D[d][1];
      if (at(nx, ny)) { x = nx; y = ny; dir = d; found = true; break; }
    }
    if (!found || (x === sx && y === sy)) break;
    pts.push([x, y]);
  }
  return pts;
}

/** Trace every landmass bigger than minFrac of the image into a simplified polygon (largest first). */
export function traceLandmasses(mask: Uint8Array, w: number, h: number, opts: { minFrac?: number; max?: number; eps?: number } = {}): Pt[][] {
  const minPx = Math.max(4, (opts.minFrac ?? 0.002) * w * h), max = opts.max ?? 24, eps = opts.eps ?? 0.004;
  const lab = new Int32Array(w * h); const comps: { id: number; size: number; sx: number; sy: number }[] = [];
  let next = 1; const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || lab[i]) continue;
    const id = next++; let size = 0; lab[i] = id; stack.push(i);
    while (stack.length) {
      const j = stack.pop()!; size++; const x = j % w, y = (j - x) / w;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const k = ny * w + nx;
        if (mask[k] && !lab[k]) { lab[k] = id; stack.push(k); }
      }
    }
    comps.push({ id, size, sx: i % w, sy: Math.floor(i / w) });
  }
  // a component covering nearly the whole image is "no sea found" — skip it
  return comps.filter((c) => c.size >= minPx && c.size < w * h * 0.92).sort((a, b) => b.size - a.size).slice(0, max)
    .map((c) => simplify(trace(lab, w, h, c.id, c.sx, c.sy).map(([x, y]) => [(x + 0.5) / w, (y + 0.5) / h] as Pt), eps))
    .filter((p) => p.length >= 3);
}

const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Cut a polygon with the line through a→b. Returns two polygons, or null if the line doesn't cross it cleanly. */
export function splitPolygon(poly: Pt[], a: Pt, b: Pt): [Pt[], Pt[]] | null {
  if (poly.length < 3 || (a[0] === b[0] && a[1] === b[1])) return null;
  const hits: { i: number; p: Pt }[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const s1 = cross(a, b, p), s2 = cross(a, b, q);
    if ((s1 < 0 && s2 >= 0) || (s1 >= 0 && s2 < 0)) { const t = s1 / (s1 - s2); hits.push({ i, p: [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])] }); }
  }
  if (hits.length !== 2) return null;
  const [h1, h2] = hits; const A: Pt[] = [h1.p], B: Pt[] = [h2.p];
  for (let i = h1.i + 1; i <= h2.i; i++) A.push(poly[i]); A.push(h2.p);
  for (let i = h2.i + 1; i < poly.length + h1.i + 1; i++) B.push(poly[i % poly.length]); B.push(h1.p);
  return A.length >= 3 && B.length >= 3 ? [A, B] : null;
}

export function polygonArea(p: Pt[]): number {
  let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(s) / 2;
}
