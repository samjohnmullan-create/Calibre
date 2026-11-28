// Alphanumeric reference grid for maps: lettered columns (A…) left to right, numbered rows (1…) top to bottom.
// Derived from the image size only, so nothing is stored and a reference never drifts from the artwork.
import { applyAffine, invertAffine, type Affine, type Pt, type Rect } from "./geometry";

export type MapGrid = { cols: number; rows: number };
export type Cell = { col: number; row: number };

/** About this many squares per map: fine enough to locate a town, coarse enough to say aloud at the table. */
const TARGET_CELLS = 160;
const int = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

/** Cells are kept as square as the image allows; columns never exceed the alphabet. */
export function mapGrid(W: number | null | undefined, H: number | null | undefined): MapGrid {
  const aspect = W && H && W > 0 && H > 0 ? W / H : 1;
  const cols = int(Math.sqrt(TARGET_CELLS * aspect), 4, 26);
  return { cols, rows: int(cols / aspect, 3, 26) };
}

export const colLabel = (col: number) => String.fromCharCode(65 + col);
export const cellLabel = (c: Cell) => `${colLabel(c.col)}${c.row + 1}`;

/** The cell holding a normalised image point, or null when the point is off the map. */
export function cellAt(g: MapGrid, p: Pt): Cell | null {
  const [x, y] = p;
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 1 || y > 1) return null;
  return { col: Math.min(g.cols - 1, Math.floor(x * g.cols)), row: Math.min(g.rows - 1, Math.floor(y * g.rows)) };
}
export const cellRef = (g: MapGrid, p: Pt) => { const c = cellAt(g, p); return c ? cellLabel(c) : null; };

/** Read "D4", "d 4" or "D-4"; null when it is not a square of this grid. */
export function parseCell(g: MapGrid, ref: string | null | undefined): Cell | null {
  const m = /^\s*([A-Za-z])\s*-?\s*(\d{1,2})\s*$/.exec(ref ?? "");
  if (!m) return null;
  const col = m[1].toUpperCase().charCodeAt(0) - 65, row = Number(m[2]) - 1;
  return col >= 0 && col < g.cols && row >= 0 && row < g.rows ? { col, row } : null;
}

export function cellRect(g: MapGrid, c: Cell): Rect {
  return { x0: c.col / g.cols, y0: c.row / g.rows, x1: (c.col + 1) / g.cols, y1: (c.row + 1) / g.rows };
}
export const cellCentre = (g: MapGrid, c: Cell): Pt => [(c.col + 0.5) / g.cols, (c.row + 0.5) / g.rows];

/** The squares a shape spans, e.g. "C3" or "C3–D4"; parts off the map are ignored. */
export function refRange(g: MapGrid, pts: Pt[]): string | null {
  const ok = pts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (!ok.length) return null;
  const xs = ok.map((p) => p[0]), ys = ok.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (x1 < 0 || y1 < 0 || x0 > 1 || y0 > 1) return null;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const a = cellAt(g, [clamp(x0), clamp(y0)])!;
  // A shape ending exactly on a grid line does not reach into the next square.
  const b = cellAt(g, [Math.max(clamp(x0), clamp(x1) - 1e-9), Math.max(clamp(y0), clamp(y1) - 1e-9)])!;
  return a.col === b.col && a.row === b.row ? cellLabel(a) : `${cellLabel(a)}–${cellLabel(b)}`;
}

/**
 * Turn an AI answer (a square plus fractional x/y) into one point. Vision models name squares far more
 * reliably than they estimate decimals, so a point outside its stated square falls back to that square's centre.
 */
export function resolveGridPoint(g: MapGrid, ref: string | null | undefined, x: number, y: number): Pt | null {
  const cell = parseCell(g, ref);
  const inMap = Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 1 && y >= 0 && y <= 1;
  if (!cell) return inMap ? [x, y] : null;
  const r = cellRect(g, cell);
  const padX = 0.5 / g.cols, padY = 0.5 / g.rows;
  return inMap && x >= r.x0 - padX && x <= r.x1 + padX && y >= r.y0 - padY && y <= r.y1 + padY ? [x, y] : cellCentre(g, cell);
}

/** One sentence that tells a vision model how to read the grid drawn on its copy of the map. */
export function gridLegend(g: MapGrid): string {
  return `REFERENCE GRID — the image has a grid drawn on it: ${g.cols} columns lettered A–${colLabel(g.cols - 1)} from left to right and ${g.rows} rows numbered 1–${g.rows} from top to bottom. Every square shows its reference (such as C4) in its top-left corner. x = 0 is the left edge and x = 1 the right edge; y = 0 is the top and y = 1 the bottom. Square ${cellLabel({ col: 0, row: 0 })} is the top-left corner, ${cellLabel({ col: g.cols - 1, row: g.rows - 1 })} the bottom-right. Read each square off the grid before you estimate x and y inside it.`;
}

/** Follow a point up through child→parent transforms (nearest parent first); null when a map in the chain is unpositioned. */
export function liftPoint(p: Pt, transforms: (Affine | null)[]): Pt | null {
  let q = p;
  for (const m of transforms) { if (!m) return null; q = applyAffine(m, q); }
  return q;
}

/** Clip a segment to the unit square (Liang–Barsky); null when it misses the map. */
export function clipSegment(a: Pt, b: Pt): [Pt, Pt] | null {
  let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0]], [dx, 1 - a[0]], [-dy, a[1]], [dy, 1 - a[1]]] as [number, number][]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return t1 - t0 < 1e-9 ? null : [[a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy]];
}

/**
 * The parent map's grid as it falls across a child map (child coordinates), so a zoomed-in map can show
 * which wider squares it sits in. `m` is the child→parent transform.
 */
export function parentGridOnChild(parent: MapGrid, m: Affine): { lines: [Pt, Pt][]; labels: { at: Pt; ref: string }[] } {
  const inv = invertAffine(m);
  if (!inv) return { lines: [], labels: [] };
  const lines: [Pt, Pt][] = [];
  const add = (a: Pt, b: Pt) => { const s = clipSegment(applyAffine(inv, a), applyAffine(inv, b)); if (s) lines.push(s); };
  // Extend past the parent frame so a child overhanging its parent still gets straight guides.
  for (let i = 0; i <= parent.cols; i++) add([i / parent.cols, -4], [i / parent.cols, 5]);
  for (let j = 0; j <= parent.rows; j++) add([-4, j / parent.rows], [5, j / parent.rows]);
  const labels: { at: Pt; ref: string }[] = [];
  for (let row = 0; row < parent.rows; row++) for (let col = 0; col < parent.cols; col++) {
    // Label each parent square at the middle of the part of it that is visible on the child.
    const r = cellRect(parent, { col, row });
    const corners = ([[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]] as Pt[]).map((p) => applyAffine(inv, p));
    const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
    const x0 = Math.max(0, Math.min(...xs)), x1 = Math.min(1, Math.max(...xs)), y0 = Math.max(0, Math.min(...ys)), y1 = Math.min(1, Math.max(...ys));
    if (x1 - x0 < 0.04 || y1 - y0 < 0.04) continue;
    const at: Pt = [(x0 + x1) / 2, (y0 + y1) / 2];
    // Rotated children: only label where the middle really lies in that parent square.
    const back = cellAt(parent, applyAffine(m, at));
    if (back && back.col === col && back.row === row) labels.push({ at, ref: cellLabel({ col, row }) });
  }
  return { lines, labels };
}
