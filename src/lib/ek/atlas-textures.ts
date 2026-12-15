import { useEffect, useMemo, useSyncExternalStore } from "react";
import { DRAW_BRUSH_COLOURS, DRAW_LAND_FILL, landPath } from "./ai/atlas-draw-palette";
import { landDigest, type Brush, type DrawLand, type Stroke } from "./atlas-drawing";

// Strokes store a brush identity and its finish, never a URL. The model's
// input remains the exact flat-colour paintLandGuide, including erasures.
export function textureUrl(brush: Brush): string | undefined {
  if (brush === "erase" || !Object.hasOwn(DRAW_BRUSH_COLOURS, brush)) return;
  return "/atlas-textures/" + brush + ".webp";
}

export type TerrainTextures = ReadonlyMap<Brush, HTMLCanvasElement>;
const tiles = new Map<Brush, HTMLCanvasElement>();
const loading = new Map<Brush, Promise<void>>();

// Crossfade opposite strips in each axis. The last sample of the repeat is
// adjacent to the first sample in the source. No mirrored rows or hard seams.
export function seamlessTile(image: HTMLImageElement) {
  const width = image.naturalWidth,
    height = image.naturalHeight;
  if (width < 8 || height < 8 || width > 1024 || height > 1024) return;
  const overlap = Math.floor(Math.min(width, height) / 6);
  let source: HTMLImageElement | HTMLCanvasElement = image;
  for (const horizontal of [true, false]) {
    const sheet = document.createElement("canvas");
    const ctx = sheet.getContext("2d");
    if (!ctx) return;
    sheet.width = width - overlap;
    sheet.height = horizontal ? height : height - overlap;
    const end = horizontal ? sheet.width : sheet.height;
    const fade = ctx.createLinearGradient(
      horizontal ? end - overlap : 0,
      horizontal ? 0 : end - overlap,
      horizontal ? end : 0,
      horizontal ? 0 : end,
    );
    fade.addColorStop(0, "transparent");
    fade.addColorStop(1, "#000");
    ctx.drawImage(source, horizontal ? end - overlap : 0, horizontal ? 0 : end - overlap);
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.globalCompositeOperation = "destination-over";
    ctx.drawImage(source, horizontal ? -overlap : 0, horizontal ? 0 : -overlap);
    source = sheet;
  }
  return source as HTMLCanvasElement;
}

const listeners = new Set<() => void>();
function subscribe(ready: () => void) {
  listeners.add(ready);
  return () => {
    listeners.delete(ready);
  };
}

function load(brush: Brush) {
  const url = textureUrl(brush);
  if (!url || tiles.has(brush)) return;
  const active = loading.get(brush);
  if (active) return active;
  const job = new Promise<void>((resolve) => {
    const image = new Image();
    image.onload = () => {
      try {
        const tile = seamlessTile(image);
        if (tile) {
          tiles.set(brush, tile);
          for (const notify of listeners) notify();
        }
      } catch {
        // A canvas allocation failure leaves a usable solid brush.
      } finally {
        resolve();
      }
    };
    image.onerror = () => resolve();
    image.src = url;
  }).finally(() => loading.delete(brush));
  loading.set(brush, job);
  return job;
}

/** One shared decode per material, independent of the number of strokes. */
export function useTerrainTextures(brushes: readonly Brush[]): TerrainTextures {
  const key = [...new Set(brushes.filter(textureUrl))].sort().join(",");

  const materials = useMemo(() => (key ? (key.split(",") as Brush[]) : []), [key]);
  useEffect(() => {
    for (const brush of materials) void load(brush);
  }, [materials]);
  const decoded = useSyncExternalStore(
    subscribe,
    () => materials.filter((b) => tiles.has(b)).join(","),
    () => "",
  );
  return useMemo(() => {
    const textures = new Map<Brush, HTMLCanvasElement>();
    if (decoded)
      for (const brush of decoded.split(",") as Brush[]) {
        const tile = tiles.get(brush);
        if (tile) textures.set(brush, tile);
      }
    return textures;
  }, [decoded]);
}

const tileSpan = 0.16;
function material(ctx: CanvasRenderingContext2D, stroke: Stroke, textures: TerrainTextures) {
  const tile = stroke.texture && textures.get(stroke.brush);
  if (tile) {
    const pattern = ctx.createPattern(tile, "repeat");
    if (pattern) {
      // Fixed in map coordinates, even across separate strokes and zoom levels.
      const s = (tileSpan * ctx.canvas.height) / tile.width;
      pattern.setTransform({ a: s, b: 0, c: 0, d: s, e: 0, f: 0 });
      return pattern;
    }
  }
  return DRAW_BRUSH_COLOURS[stroke.brush];
}

function paint(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  ink: string | CanvasPattern,
  overArt: boolean,
) {
  if (!stroke.points.length) return;
  const { width, height } = ctx.canvas;
  const diameter = stroke.width * height;
  const [x, y] = stroke.points[0];
  ctx.save();
  if (overArt && stroke.brush === "erase") ctx.globalCompositeOperation = "destination-out";
  ctx.strokeStyle = ctx.fillStyle = ink;
  ctx.lineCap = ctx.lineJoin = "round";
  const dot = stroke.points.length === 1;
  if (!dot) {
    ctx.beginPath();
    ctx.moveTo(x * width, y * height);
    for (let i = 1; i < stroke.points.length; i++) {
      const p = stroke.points[i];
      ctx.lineTo(p[0] * width, p[1] * height);
    }
  }
  const pass = (fraction: number, opacity: number) => {
    ctx.globalAlpha = opacity;
    if (dot) {
      ctx.beginPath();
      ctx.arc(x * width, y * height, (diameter * fraction) / 2, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      ctx.lineWidth = diameter * fraction;
      ctx.stroke();
    }
  };
  if (typeof ink !== "string" && diameter >= 8) {
    // Feather inwards so the brush never escapes its footprint.
    pass(1, 0.13);
    pass(0.95, 0.28);
    pass(0.9, 0.5);
    pass(0.85, 0.7);
    pass(0.8, 1);
  } else pass(1, 1);
  ctx.restore();
}

export function paintTerrainStroke(
  ctx: CanvasRenderingContext2D,
  land: DrawLand,
  stroke: Stroke,
  textures: TerrainTextures,
) {
  ctx.save();
  landPath(ctx, land);
  ctx.clip();
  paint(ctx, stroke, material(ctx, stroke, textures), false);
  ctx.restore();
}

/** A render records the digest of a prefix of the painting. Locate it by
 * canonical length, then verify the full hash. Never repaint a rendered
 * continent beige just because one new stroke was added on top of it. */
export function renderedPrefix(land: DrawLand, digest?: string): number | null {
  if (!digest) return null;
  const size = (hash: string) => Number(hash.split(":")[2]);
  const target = size(digest);
  if (!Number.isSafeInteger(target)) return null;
  let from = 0,
    to = land.strokes.length;
  const full = landDigest(land);
  if (digest === full) return to;
  if (target >= size(full)) return null;
  to--;
  while (from <= to) {
    const mid = (from + to) >>> 1;
    const trial = landDigest({ ...land, strokes: land.strokes.slice(0, mid) });
    if (trial === digest) return mid;
    if (size(trial) < target) from = mid + 1;
    else to = mid - 1;
  }
  return null;
}

export function renderTerrain(
  ctx: CanvasRenderingContext2D,
  land: DrawLand,
  textures: TerrainTextures,
  renderedDigest?: string,
) {
  const prefix = renderedPrefix(land, renderedDigest);
  if (prefix === land.strokes.length) return;
  ctx.save();
  landPath(ctx, land);
  ctx.clip();
  if (prefix === null) {
    ctx.fillStyle = DRAW_LAND_FILL;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  const inks = new Map<Brush, string | CanvasPattern>();
  for (let i = prefix ?? 0; i < land.strokes.length; i++) {
    const stroke = land.strokes[i];
    let ink = stroke.texture ? inks.get(stroke.brush) : undefined;
    if (!ink) {
      ink = material(ctx, stroke, textures);
      if (stroke.texture) inks.set(stroke.brush, ink);
    }
    paint(ctx, stroke, ink, prefix !== null);
  }
  ctx.restore();
}
