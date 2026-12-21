import { useEffect, useState } from "react";
import { catalog, pattern } from "./terrain-biomes";
import { noise, unit, type Mark } from "./terrain-lab";
import type { TerrainScale } from "./terrain-scale";
export type Detail = {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
  factor: number;
  base: HTMLCanvasElement;
};
export function detailWindow(
  w: number,
  h: number,
  zoom: number,
  cx: number,
  cy: number,
) {
  if (zoom < 1.4) return null;
  const factor = zoom < 2.8 ? 2 : 4;
  const width = Math.min(
      w,
      Math.ceil((w * 1.35) / zoom),
      Math.floor(1536 / factor),
    ),
    height = Math.min(
      h,
      Math.ceil((h * 1.35) / zoom),
      Math.floor(1536 / factor),
    );
  return {
    x: Math.max(0, Math.min(w - width, Math.round(cx * w - width / 2))),
    y: Math.max(0, Math.min(h - height, Math.round(cy * h - height / 2))),
    width,
    height,
    factor,
  };
}
// Rebuild only the visible crop. The previous frame stays interactive while
// the new texture is shaded in small slices, and stale jobs are cancelled.
export function useDetail(
  base: HTMLCanvasElement,
  ids: Uint16Array,
  sea: Uint8Array,
  marks: Mark[],
  physical: TerrainScale,
  view: { cx: number; cy: number; zoom: number },
  enabled: boolean,
) {
  const [ready, set] = useState<Detail | null>(null);
  useEffect(() => {
    const w = base.width,
      h = base.height,
      box = detailWindow(w, h, view.zoom, view.cx, view.cy);
    if (!box || !enabled) {
      set(null);
      return;
    }
    const { x, y, width, height, factor } = box;
    let job = 0;
    const timer = setTimeout(() => {
      const c = document.createElement("canvas"),
        W = (c.width = width * factor),
        H = (c.height = height * factor);
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.imageSmoothingQuality = "high";
      g.drawImage(base, x, y, width, height, 0, 0, W, H);
      const pixels = g.getImageData(0, 0, W, H),
        data = pixels.data;
      const { frame, canopy } = physical,
        step = frame.metres / w / factor,
        cos = Math.cos(frame.angle),
        sin = Math.sin(frame.angle);
      const brushes = marks.map((m) =>
        m.recipe
          ? {
              ...m.recipe,
              family: catalog.get(m.recipe.biome)!.family,
              scale: m.canopyM ?? canopy,
            }
          : null,
      );
      let j = 0;
      function shade() {
        const start = performance.now();
        do {
          for (let i = 0; i < W; i++) {
            const a = x + (i + 0.5) / factor,
              b = y + (j + 0.5) / factor,
              k = Math.floor(b) * w + Math.floor(a),
              p = (j * W + i) * 4;
            const brush = brushes[ids[k] - 1];
            if (sea[k] && !brush) continue;
            const u = frame.origin[0] + (a * cos - b * sin) * step * factor,
              v = frame.origin[1] + (a * sin + b * cos) * step * factor;
            const grain = (noise(u / step / 1.5, v / step / 1.5) - 0.5) * 15;
            let detail = grain;
            if (brush) {
              const size = Math.max(brush.scale * 0.42, step * 2);
              detail +=
                pattern(
                  brush.family,
                  u / size,
                  v / size,
                  brush.variant,
                  brush.density,
                ) * 46;
            } else detail += (noise(u / step / 4, v / step / 4) - 0.5) * 12;
            const alpha =
              unit(Math.min(i, j, W - 1 - i, H - 1 - j) / 32) *
              unit(view.zoom - 1.35);
            for (let q = 0; q < 3; q++) data[p + q] += detail * alpha;
          }
          j++;
        } while (j < H && performance.now() - start < 6);
        if (j < H) {
          job = requestAnimationFrame(shade);
          return;
        }
        g.putImageData(pixels, 0, 0);
        set({
          base,
          canvas: c,
          x: x / w,
          y: y / h,
          w: width / w,
          h: height / h,
          factor,
        });
      }
      job = requestAnimationFrame(shade);
    }, 150);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(job);
    };
  }, [base, ids, sea, marks, physical, view, enabled]);
  return ready?.base === base && enabled && view.zoom >= 1.4 ? ready : null;
}
