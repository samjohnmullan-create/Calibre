import { pointInPolygon, type Pt } from "./geometry";
import { manualDivision, maxBorders, type BorderDivider } from "./atlas-border-planner";

const epsilon = 1e-9;
const delta = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const cross = (a: Pt, b: Pt) => a[0] * b[1] - a[1] * b[0];
const along = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const screenDistance = (a: Pt, b: Pt, scale: Pt) =>
  Math.hypot((b[0] - a[0]) * scale[0], (b[1] - a[1]) * scale[1]);

// Measure on screen. A phone-sized country and a large continent should
// both have the same capture radius, even on a wide rectangular world.
function project(p: Pt, a: Pt, b: Pt, scale: Pt) {
  const dx = (b[0] - a[0]) * scale[0],
    dy = (b[1] - a[1]) * scale[1];
  const t =
    ((p[0] - a[0]) * scale[0] * dx + (p[1] - a[1]) * scale[1] * dy) / (dx * dx + dy * dy || 1);
  return t <= 0 ? a : t >= 1 ? b : along(a, b, t);
}

export function snapBorder(
  p: Pt,
  parts: Pt[][],
  scale: Pt,
  radius: number,
  dividers: BorderDivider[] = [],
): Pt | null {
  let best: Pt | null = null;
  // Prefer an established junction to creating a thin sliver just beside it.
  let nearest = radius / 2;
  for (const { line } of dividers) {
    for (const q of [line[0], line[line.length - 1]]) {
      const d = screenDistance(p, q, scale);
      if (d <= nearest) {
        nearest = d;
        best = q;
      }
    }
  }
  if (best) return best;
  for (const ring of parts)
    for (let i = 0; i < ring.length; i++) {
      const q = project(p, ring[i], ring[(i + 1) % ring.length], scale);
      const d = screenDistance(p, q, scale);
      if (d <= radius) {
        radius = d;
        best = q;
      }
    }
  return best;
}

// Retain deliberate bends, filtering finger jitter and redundant events. Only
// drag strokes pass through this reducer. Every point placed by tapping stays.
export function simplifyBorderDrag(path: Pt[], scale: Pt) {
  if (path.length <= 2) return path;
  const chosen = new Set([0, path.length - 1]);
  const stack = [[0, path.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    let index = -1,
      largest = 2.5;
    for (let j = first + 1; j < last; j++) {
      const d = screenDistance(path[j], project(path[j], path[first], path[last], scale), scale);
      if (d > largest) {
        largest = d;
        index = j;
      }
    }
    if (index !== -1) {
      chosen.add(index);
      stack.push([first, index], [index, last]);
    }
  }
  return path.filter((_, i) => chosen.has(i));
}

// A continuous stroke can cross one or more proposed borders. Split it at
// each intersection so neighbouring territories have exactly the same junction.
function intersections(a: Pt, b: Pt, parts: Pt[][]) {
  const result = [0, 1],
    r = delta(b, a);
  for (const ring of parts)
    for (let j = 0; j < ring.length; j++) {
      const c = ring[j],
        d = ring[(j + 1) % ring.length],
        s = delta(d, c),
        q = delta(c, a);
      const den = cross(r, s);
      if (Math.abs(den) < 1e-14) {
        if (Math.abs(cross(q, r)) < 1e-14) {
          const axis = Math.abs(r[0]) > Math.abs(r[1]) ? 0 : 1;
          const t0 = q[axis] / r[axis],
            t1 = (d[axis] - a[axis]) / r[axis];
          if (Math.min(1, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1)) > epsilon)
            throw Error("Draw through the land instead of along an existing edge.");
        }
        continue;
      }
      const t = cross(q, s) / den,
        u = cross(q, r) / den;
      if (t > epsilon && t < 1 - epsilon && u >= -epsilon && u <= 1 + epsilon) result.push(t);
    }
  return result.sort((l, r) => l - r).filter((t, i, ts) => !i || t - ts[i - 1] > epsilon);
}

export function borderSections(parts: Pt[][], path: Pt[]): BorderDivider[] {
  const sections: BorderDivider[] = [];
  if (path.length < 2 || path.length > 256 || path.some((p) => !p.every(Number.isFinite)))
    throw Error("Use a shorter line between two edges.");
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    if (Math.hypot(...delta(a, b)) < epsilon) continue;
    const stops = intersections(a, b, parts);
    for (let j = 1; j < stops.length; j++) {
      const start = stops[j - 1] === 0 ? a : along(a, b, stops[j - 1]);
      const end = stops[j] === 1 ? b : along(a, b, stops[j]);
      const midpoint = along(start, end, 0.5);
      const index = parts.findIndex((ring) => pointInPolygon(midpoint, ring));
      if (index < 0) throw Error("Keep the border on land and outside saved areas.");
      const current = sections.at(-1);
      if (current?.index === index) current.path.push(end);
      else {
        if (parts.length + sections.length >= maxBorders)
          throw Error("This line creates too many divisions. Try a shorter cut.");
        const segment = [start, end];
        sections.push({ index, path: segment, line: segment, manual: true });
      }
    }
  }
  if (!sections.length) throw Error("Choose two different points on the edge.");
  // A meandering border can bring a line back into a region it already split.
  // Locate that section in the correct fragment using the same ordering as replay.
  if (new Set(sections.map((s) => s.index)).size !== sections.length) {
    const current = parts.slice();
    for (const section of sections) {
      const p = along(section.path[0], section.path[1], 0.5);
      const index = current.findIndex((r) => pointInPolygon(p, r));
      if (index < 0) throw Error("This line crosses itself. Try a shorter cut.");
      section.index = index;
      const { pair } = manualDivision(current[index], section, false);
      current[index] = pair[0];
      current.push(pair[1]);
    }
  }
  return sections;
}
