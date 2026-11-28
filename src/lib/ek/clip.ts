// Polygon trimming for proposed borders: a rough outline is cut to the land or parent it belongs to,
// so borders follow the traced coast exactly and nested places can never spill outside their parent.
import polygonClipping from "polygon-clipping";
import type { Pt } from "./geometry";
import { simplify } from "./landmass";
import { polygonArea } from "./placement";

type Ring = [number, number][];
const open = (ring: Ring): Pt[] => {
  const pts = ring.map(([x, y]): Pt => [x, y]);
  const a = pts[0], b = pts[pts.length - 1];
  if (pts.length > 1 && a && b && a[0] === b[0] && a[1] === b[1]) pts.pop();
  return pts;
};

/** Reduce a ring to at most `max` points, keeping its shape (coastlines keep their largest features). */
export function limitPoints(points: Pt[], max: number): Pt[] {
  let out = points;
  for (let eps = 0.0005; out.length > max && eps < 0.2; eps *= 1.6) out = simplify(points, eps);
  return out.length > max ? out.filter((_, i) => i % Math.ceil(out.length / max) === 0) : out;
}

function largest(pieces: Ring[][], max: number): Pt[] | undefined {
  // Outer rings only: a border drawn around a lake is still one border.
  const rings = pieces.map((polygon) => open(polygon[0] ?? [])).filter((r) => r.length >= 3);
  const best = rings.sort((a, b) => polygonArea(b) - polygonArea(a))[0];
  if (!best) return;
  const out = limitPoints(best, max);
  return out.length >= 3 && polygonArea(out) > 1e-6 ? out : undefined;
}

/** The largest part of `shape` lying inside `within`; undefined when they barely overlap. */
export function clipTo(shape: Pt[], within: Pt[], max = 160): Pt[] | undefined {
  if (shape.length < 3 || within.length < 3) return;
  try {
    const piece = largest(polygonClipping.intersection([shape as Ring], [within as Ring]), max);
    return piece && polygonArea(piece) >= polygonArea(shape) * 0.02 ? piece : undefined;
  } catch { return; }
}

/** `shape` with `others` cut out of it (neighbours never overlap); keeps the original when little would remain. */
export function cutOut(shape: Pt[], others: Pt[][], max = 160): Pt[] {
  const blocks = others.filter((o) => o.length >= 3);
  if (shape.length < 3 || !blocks.length) return shape;
  try {
    const piece = largest(polygonClipping.difference([shape as Ring], ...blocks.map((o) => [o as Ring])), max);
    return piece && polygonArea(piece) >= polygonArea(shape) * 0.4 ? piece : shape;
  } catch { return shape; }
}
