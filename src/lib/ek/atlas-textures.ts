import { useEffect, useMemo, useSyncExternalStore } from "react";
import { DRAW_BRUSH_COLOURS, DRAW_LAND_FILL, drawFrame, landPath } from "./ai/atlas-draw-palette";
import { GRAIN_SIZE, PATCHES, mixTerrainGrain, terrainTileSpan } from "./terrain-grain";
import { paintBrush } from "./atlas-brush";
import { landDigest, type Brush, type DrawLand, type Stroke } from "./atlas-drawing";

// Resolve old colour strokes by brush ID at display time. Leave their original
// data intact so previously rendered artwork and its digest still match.
export const DEFAULT_GROUND = "grassland" as const;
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

const softEdges = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
const edgeInks = new WeakMap<CanvasPattern, CanvasPattern>();
function aerialTile(tile: HTMLCanvasElement) {
  if (tile.width !== tile.height) return tile;
  try {
    const source = tile.getContext("2d");
    const sheet = document.createElement("canvas");
    sheet.width = sheet.height = GRAIN_SIZE;
    const ctx = sheet.getContext("2d");
    if (!source || !ctx) return tile;
    const result = ctx.createImageData(GRAIN_SIZE, GRAIN_SIZE);
    // Downsample the feather layer once to keep the entire palette small.
    const edge = document.createElement("canvas");
    edge.width = edge.height = GRAIN_SIZE / 2;
    const fade = edge.getContext("2d");
    if (!fade) return tile;
    const fringe = fade.createImageData(edge.width, edge.height);
    mixTerrainGrain(source.getImageData(0, 0, tile.width, tile.height), result, fringe);
    ctx.putImageData(result, 0, 0);
    fade.putImageData(fringe, 0, 0);
    softEdges.set(sheet, edge);
    return sheet;
  } catch {
    // Browsers with canvas readback disabled can still paint the seamless tile.
    return tile;
  }
}

const listeners = new Set<() => void>();
function subscribe(ready: () => void) {
  listeners.add(ready);
  return () => {
    listeners.delete(ready);
  };
}

// Opening a map can decode dozens of materials at once. Redraw at most once
// per frame, even if several of those images have finished together.
let scheduled = false;
function notifyReady() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    for (const notify of listeners) notify();
  });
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
          tiles.set(brush, brush === "river" || brush === "lake" ? tile : aerialTile(tile));
          notifyReady();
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

export function terrainInk(
  ctx: CanvasRenderingContext2D,
  brush: Brush,
  textures: TerrainTextures,
  worldHeight = ctx.canvas.height,
) {
  const material = brush === "erase" ? DEFAULT_GROUND : brush;
  const tile = textures.get(material);
  if (tile) {
    const pattern = ctx.createPattern(tile, "repeat");
    if (pattern) {
      // Fixed in map coordinates, even across separate strokes and zoom levels.
      const edge = softEdges.get(tile);
      const span = terrainTileSpan(material) * (edge ? PATCHES : 1);
      const s = (span * worldHeight) / tile.width;
      pattern.setTransform({ a: s, b: 0, c: 0, d: s, e: 0, f: 0 });
      if (edge) {
        const fade = ctx.createPattern(edge, "repeat");
        if (fade) {
          const scale = (span * worldHeight) / edge.width;
          fade.setTransform({ a: scale, d: scale });
          edgeInks.set(pattern, fade);
        }
      }
      return pattern;
    }
  }
  return brush === DEFAULT_GROUND || brush === "erase" ? DRAW_LAND_FILL : DRAW_BRUSH_COLOURS[brush];
}

/** Load the same materials used by the editor before starting a paid render. */
export async function loadTerrainTextures(brushes: readonly Brush[]): Promise<TerrainTextures> {
  const materials = [...new Set(brushes.filter(textureUrl))];
  await Promise.all(materials.map(load));
  const result = new Map<Brush, HTMLCanvasElement>();
  for (const brush of materials) {
    const tile = tiles.get(brush);
    if (!tile) throw Error("Could not load the " + brush + " texture. Try again before rendering.");
    result.set(brush, tile);
  }
  return result;
}

/** A transparent, registered correction layer. It never fills unpainted land.
 * Eraser strokes remove earlier paint from the correction, revealing AI art. */
export function paintAuthoredMaterials(
  ctx: CanvasRenderingContext2D,
  land: DrawLand,
  textures: TerrainTextures,
  preserve: (brush: Brush) => boolean = () => true,
) {
  const { x, y, span } = drawFrame(land);
  const width = ctx.canvas.width / span;
  const height = ctx.canvas.height / span;
  ctx.save();
  ctx.translate(-x * width, -y * height);
  landPath(ctx, land, width, height);
  ctx.clip();
  const inks = new Map<Brush, string | CanvasPattern>();
  let hasCorrection = false;
  for (const stroke of land.strokes) {
    const keep = stroke.brush !== "erase" && preserve(stroke.brush);
    // A later forest or other uncorrected brush still occludes earlier sand.
    // Use the original stroke (including scatter/feather) as an erasing mask.
    if (!keep && !hasCorrection) continue;
    if (keep) hasCorrection = true;
    let ink = inks.get(stroke.brush);
    if (!ink) {
      ink = terrainInk(ctx, stroke.brush, textures, height);
      inks.set(stroke.brush, ink);
    }
    const clearsCorrection = !keep && stroke.brush !== "erase";
    if (clearsCorrection) {
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
    }
    paintBrush(ctx, stroke, ink, width, height, {
      overArt: true,
      edge: typeof ink === "string" ? undefined : edgeInks.get(ink),
    });
    if (clearsCorrection) ctx.restore();
  }
  ctx.restore();
}

function paint(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  ink: string | CanvasPattern,
  overArt: boolean,
) {
  paintBrush(ctx, stroke, ink, ctx.canvas.width, ctx.canvas.height, {
    overArt,
    edge: typeof ink === "string" ? undefined : edgeInks.get(ink),
  });
}

export function paintTerrainStroke(
  ctx: CanvasRenderingContext2D,
  land: DrawLand,
  stroke: Stroke,
  textures: TerrainTextures,
  overArt = false,
) {
  ctx.save();
  landPath(ctx, land);
  ctx.clip();
  paint(ctx, stroke, terrainInk(ctx, stroke.brush, textures), overArt);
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
    ctx.fillStyle = terrainInk(ctx, DEFAULT_GROUND, textures);
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  const inks = new Map<Brush, string | CanvasPattern>();
  for (let i = prefix ?? 0; i < land.strokes.length; i++) {
    const stroke = land.strokes[i];
    let ink = inks.get(stroke.brush);
    if (!ink) {
      ink = terrainInk(ctx, stroke.brush, textures);
      inks.set(stroke.brush, ink);
    }
    paint(ctx, stroke, ink, prefix !== null);
  }
  ctx.restore();
}
