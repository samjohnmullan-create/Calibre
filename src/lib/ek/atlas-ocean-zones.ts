import { clipDetailGeometry, clipDetailOutline } from "./atlas-detail-context";
import { orderWorldMasks, type WorldMask, type WorldMaskType } from "./atlas-world-masks";
import { FULL_FRAME, maskInFrame } from "./atlas-world-paint";
import { bbox, rectToAffine, type Pt, type Rect } from "./geometry";
import { plannedLandMask } from "./world-geography";

type Channel = "depth" | "reef" | "magic";
const marine: Partial<Record<WorldMaskType, [Channel, 1 | -1]>> = {
  shelf: ["depth", 1], "deep-ocean": ["depth", -1],
  reef: ["reef", 1], shallows: ["reef", -1],
  "magical-sea": ["magic", 1], "eternal-storm": ["magic", -1],
};

function smooth(value: number) {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

// Distance to the nearest point on a stroke, including its round ends.
// Restrict long diagonals to the part of each scanline the stroke can touch.
function scanStroke(lines: Pt[][], w: number, h: number, reach: number,
  sample: (index: number, distance: number) => void) {
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const ax = line[i-1][0] * w, ay = line[i-1][1] * h;
    const vx = line[i][0] * w - ax, vy = line[i][1] * h - ay;
    const length2 = vx * vx + vy * vy || 1;
    const top = Math.max(0, Math.floor(Math.min(ay, ay + vy) - reach));
    const bottom = Math.min(h, Math.ceil(Math.max(ay, ay + vy) + reach));
    for (let y = top; y < bottom; y++) {
      const py = y + .5 - ay;
      const u = vy ? Math.min(1, Math.max(0, (py - reach) / vy)) : 0;
      const v = vy ? Math.min(1, Math.max(0, (py + reach) / vy)) : 1;
      const left = Math.max(0, Math.floor(ax + Math.min(u * vx, v * vx) - reach));
      const right = Math.min(w, Math.ceil(ax + Math.max(u * vx, v * vx) + reach));
      for (let x = left; x < right; x++) {
        const px = x + .5 - ax;
        const t = Math.min(1, Math.max(0, (px * vx + py * vy) / length2));
        const d2 = (px - vx * t) ** 2 + (py - vy * t) ** 2;
        if (d2 < reach * reach) sample(y * w + x, Math.sqrt(d2));
      }
    }
  }
}

/** Signed strengths at cell centres. The renderer samples these planes only
 * over registered ocean, so reducing the paint resolution never moves land. */
export function oceanZones(width: number, height: number, masks: readonly WorldMask[], crop: Rect = FULL_FRAME,
  current?: (x: number, y: number) => number) {
  if (!masks.some(m => marine[m.meta.type])) return null;
  const dx = crop.x1 - crop.x0, dy = crop.y1 - crop.y0;
  if (!(dx > 0 && dy > 0 && width > 0 && height > 0 && Number.isFinite(width * height * dx * dy)))
    throw Error("Invalid ocean mask dimensions.");
  const ordered = orderWorldMasks(masks.filter(m => marine[m.meta.type] && maskInFrame(m, crop, width/dx, height/dy)));
  if (!ordered.length) return null;
  const scale = Math.min(1, 768 / Math.max(width, height));
  const w = Math.max(2, Math.round(width * scale)), h = Math.max(2, Math.round(height * scale));
  const zones = { width: w, height: h, depth: new Int8Array(w*h), reef: new Int8Array(w*h), magic: new Int8Array(w*h) };
  const transform = rectToAffine(crop);
  const project = ([x,y]: Pt): Pt => [(x - crop.x0) / dx, (y - crop.y0) / dy];
  const stroke = new Uint16Array(w*h);
  // The signed mask data remains exact. For presentation only, vary how far
  // pigment falls away inside a mark. Cache in parent coordinates so a
  // retraced path, neighbouring crop or second channel sees the same water.
  const flow = current && new Uint8Array(w*h);
  const under = current && new Int8Array(w*h);
  function edge(j: number, t: number) {
    if (t >= 1) return 1;
    if (!flow || !current) return smooth(t);
    if (!flow[j]) {
      const x = crop.x0 + (j % w + .5) / w * dx;
      const y = (crop.y0 + (Math.floor(j/w) + .5) / h * dy) * height * dx / (width * dy);
      flow[j] = 1 + Math.round(254 * current(x,y));
    }
    const variation = flow[j] / 256 - .5;
    return smooth(t + variation * 3.6 * t * (1 - t));
  }
  for (const [index, mask] of ordered.entries()) {
    const { type, strength, feather, mode } = mask.meta;
    const [channel, sign] = marine[type]!;
    const values = zones[channel];
    const weight = (coverage: number) => sign * Math.max(1, Math.round(strength * coverage));
    if (mode === "brush") {
      // Match the parent's brush diameter, even inside an asymmetric crop.
      const radius = mask.meta.width * Math.min(w/dx, h/dy) / 2;
      const fade = radius * (current ? .72 + .28 * feather / 100 : feather / 100);
      scanStroke(clipDetailGeometry(mask.geometry, "line", transform), w, h, radius + .5, (j, d) => {
        const coverage = Math.min(1, radius + .5 - d, 2 * radius);
        const alpha = coverage * (fade ? edge(j, Math.min(1,(radius - d + .5) / fade)) : 1);
        if (under && stroke[j] !== index + 1) under[j] = values[j];
        const prior = under?.[j] ?? 0;
        const value = prior ? Math.round(prior + (sign * strength - prior) * alpha) : weight(alpha);
        // A pass over the same stroke must not compound its opacity. Newer
        // strokes still replace older, stronger paint in their own channel.
        if (stroke[j] !== index + 1 || Math.abs(value-prior) > Math.abs(values[j]-prior)) values[j] = value;
        stroke[j] = index + 1;
      });
      continue;
    }

    const ring = mask.geometry.map(project), bounds = bbox(ring);
    const span = Math.min((bounds.x1 - bounds.x0) * w, (bounds.y1 - bounds.y0) * h);
    // Restrict polygon work to the touched rectangle. Supersample narrow
    // polygons so a single tap between four cells can still mark the sea.
    const x0 = Math.max(0, Math.floor(bounds.x0 * w)), y0 = Math.max(0, Math.floor(bounds.y0 * h));
    const cols = Math.min(w, Math.ceil(bounds.x1 * w)) - x0, rows = Math.min(h, Math.ceil(bounds.y1 * h)) - y0;
    if (cols <= 0 || rows <= 0) continue;
    const sub = Math.min(cols, rows) <= 4 ? 4 : 1;
    const local = ring.map(([x,y]): Pt => [(x * w - x0) / cols, (y * h - y0) / rows]);
    const area = plannedLandMask({landmasses: [local], lakes: []}, cols * sub, rows * sub);
    if (sub > 1) {
      // Collapse into the front of the same buffer, in scan order.
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        let n = 0;
        for (let a = 0; a < sub; a++) for (let b = 0; b < sub; b++)
          n += area[(y * sub + a) * cols * sub + x * sub + b];
        area[y * cols + x] = n;
      }
    }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const coverage = area[y * cols + x];
      if (coverage) {
        const j = (y + y0) * w + x + x0;
        if (under) under[j] = values[j];
        values[j] = weight(coverage / (sub * sub));
      }
    }
    // Fade inward only from real polygon edges. The crop rectangle must
    // never introduce a new rim through a continuous shelf or lagoon.
    const fade = span * (current ? .23 + .21 * feather / 100 : .35 * feather / 100);
    if (fade > 0) scanStroke(clipDetailOutline(mask.geometry, true, transform), w, h, fade, (j, d) => {
      const x = j % w - x0, y = Math.floor(j / w) - y0;
      if (x >= 0 && x < cols && y >= 0 && y < rows && area[y * cols + x]) {
        const t = edge(j,d / fade), prior = under?.[j] ?? 0;
        const value = prior ? Math.round(prior + (sign * strength - prior) * t) : weight(t);
        if (Math.abs(value-prior) < Math.abs(values[j]-prior)) values[j] = value;
      }
    });
  }
  return zones;
}
