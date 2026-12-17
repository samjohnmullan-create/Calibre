import type { Pt, Rect } from "../geometry";
import type { WorldMaskCoast } from "../atlas-world-masks";
import { plannedLandMask } from "../world-geography";
import { encodeAtlasPng } from "./atlas-geography-png.server";

/** Only examine pixels in the requested frame. Never disclose an unclipped
 * ring, or assume its centroid is land (e.g. a crescent or an atoll). */
export function islandGuide(coast: WorldMaskCoast, crop: Rect, aspect: number, painted: boolean) {
  const w = Math.max(2, Math.round(1024 * Math.min(1, aspect)));
  const h = Math.max(2, Math.round(1024 * Math.min(1, 1 / aspect)));
  const project = ([x, y]: Pt): Pt => [
    (x - crop.x0) / (crop.x1 - crop.x0), (y - crop.y0) / (crop.y1 - crop.y0),
  ];
  const mask = plannedLandMask({
    landmasses: coast.landmasses?.map(r => r.map(project)),
    lakes: coast.lakes.map(l => ({ ...l, pts: l.pts.map(project) })),
  }, w, h);
  const count = mask.reduce((sum, v) => sum + v, 0);
  if (!count || count >= mask.length * .15) return null;

  // Preserve every footprint in the raster. Give the largest six visible
  // components a short numeric cue, even on the smallest prompt budget.
  const points: { size: number; xy: Pt }[] = [];
  const queue = new Uint32Array(count);
  let end = 0;
  function visit(i: number) {
    if (mask[i] !== 1) return;
    mask[i] = 2;
    queue[end++] = i;
  }
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1) continue;
    end = 0;
    visit(start);
    let sx = 0, sy = 0;
    for (let j = 0; j < end; j++) {
      const i = queue[j], x = i % w;
      sx += x;
      sy += Math.floor(i / w);
      if (x) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i + w < mask.length) visit(i + w);
    }
    if (points.length === 6 && end <= points[5].size) continue;
    let best = Infinity, pixel = start;
    for (let j = 0; j < end; j++) {
      const i = queue[j];
      const d = (i % w - sx / end) ** 2 + (Math.floor(i / w) - sy / end) ** 2;
      if (d < best) { best = d; pixel = i; }
    }
    const xy: Pt = [
      +((pixel % w + .5) / w).toFixed(4),
      +((Math.floor(pixel / w) + .5) / h).toFixed(4),
    ];
    points.push({ size: end, xy });
    points.sort((a, b) => b.size - a.size);
    if (points.length > 6) points.pop();
  }

  let stencil: Blob | null = null;
  if (!painted) {
    const rgba = new Uint8ClampedArray(mask.length * 4);
    for (let i = 0; i < mask.length; i++) {
      rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = mask[i] ? 255 : 0;
      rgba[i * 4 + 3] = 255;
    }
    stencil = new Blob([new Uint8Array(encodeAtlasPng(w, h, rgba))], { type: "image/png" });
  }
  const instructions = [
    !painted && "Reference 1 is a stencil. White is land, black is water. Reference 2 is the aligned crop. Remove stencil colours.",
    "Registered land covers about " + Number((100 * count / mask.length).toPrecision(3)) +
      "% of this crop. Dry points (x,y from top left, 0-1) " + JSON.stringify(points.map(p => p.xy)) + ".",
    "Fill every island to its shore, including tiny and partial islands. Keep all positions and sizes. An offshore sample describes one point only.",
  ].filter(Boolean).join(" ");
  return { instructions, stencil };
}
