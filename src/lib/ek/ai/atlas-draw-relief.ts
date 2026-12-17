import type { MapRow } from "../api";
import type { DrawLand } from "../atlas-drawing";
import {
  elevationPath,
  heightAt,
  matchesMapArtwork,
  reliefImage,
  type ElevationModel,
  type ElevationRamp,
} from "../elevation";
import { hydrologyPath, type Hydrology } from "../hydrology";
import type { Pt } from "../geometry";
import {
  DRAW_BRUSH_COLOURS,
  DRAW_LAND_FILL,
  drawFrame,
  landPath,
  paintLandGuide,
} from "./atlas-draw-palette";

type Physical = { elevation: ElevationModel | null; water: Hydrology | null };
type Source = Pick<MapRow, "project_id" | "id" | "image_path">;

// Deliberately read private, accepted files at render time. An unsaved preview
// or elevation from an older source image must never go into a paid render.
export async function loadDrawGeography(map: Source): Promise<Physical> {
  const { loadElevation, loadWater } = await import("../map-files");
  const [elevation, water] = await Promise.all([
    loadElevation(elevationPath(map.project_id, map.id)),
    loadWater(hydrologyPath(map.project_id, map.id)),
  ]);
  return {
    elevation: matchesMapArtwork(elevation, map.image_path) ? elevation : null,
    water:
      matchesMapArtwork(water, map.image_path) &&
      water &&
      (water.rivers.length || water.lakes.length)
        ? water
        : null,
  };
}

// Distinguish height bands from brush colours. White is reserved for the
// separate, exact coastline stencil. The continuous ramp avoids contour bands.
const ramp: ElevationRamp = [
  [0, [111, 157, 109]],
  [300, [165, 179, 113]],
  [1000, [206, 177, 112]],
  [2400, [161, 122, 91]],
  [4300, [132, 126, 120]],
  [9000, [229, 226, 217]],
];

export function drawReliefPixels(
  model: ElevationModel,
  land: DrawLand,
  spanKm: number | null,
  width: number,
  height: number,
) {
  const frame = drawFrame(land);
  const field = new Float32Array(width * height);
  // Sample a bounded crop in world coordinates, including across its coast.
  // Clipping happens after lighting so a sea-level padding cell never adds a cliff.
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      field[y * width + x] = heightAt(
        model,
        frame.x + (frame.span * (x + 0.5)) / width,
        frame.y + (frame.span * (y + 0.5)) / height,
        2,
      );
    }
  // Limit the spacing used for relief lighting so large-scale mountain belts
  // read clearly. The physical elevations and contours remain unmodified.
  const cellM = spanKm ? Math.max(50, Math.min(1500, (spanKm * 1000 * frame.span) / width)) : 1000;
  return reliefImage(field, null, width, height, cellM, ramp);
}

function surface(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Could not prepare the saved terrain guide.");
  return ctx;
}

/** Reuse the accepted courses and lake rings in both the guide and output.
 * Widths are fractions of world height, not the current viewport. */
export function paintRegisteredWater(
  ctx: CanvasRenderingContext2D,
  water: Hydrology,
  width: number,
  height: number,
  riverInk: string | CanvasPattern,
  lakeInk: string | CanvasPattern,
  defaultWidth: number,
  minimumWidth: number,
) {
  ctx.save();
  function path(points: Pt[]) {
    ctx.beginPath();
    points.forEach(([u, v], i) => {
      if (i) ctx.lineTo(u * width, v * height);
      else ctx.moveTo(u * width, v * height);
    });
  }
  ctx.fillStyle = lakeInk;
  for (const lake of water.lakes) {
    path(lake.pts);
    ctx.closePath();
    ctx.fill();
  }
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.strokeStyle = riverInk;
  for (const river of water.rivers) {
    ctx.lineWidth = river.width === undefined
      ? defaultWidth
      : Math.max(minimumWidth, river.width * height);
    path(river.pts);
    ctx.stroke();
  }
  ctx.restore();
}

export function paintPhysicalGuide(
  guide: CanvasRenderingContext2D,
  land: DrawLand,
  physical: Physical,
  spanKm: number | null,
  parchmentWash = false,
) {
  const { x, y, span } = drawFrame(land);
  const width = guide.canvas.width / span,
    height = guide.canvas.height / span;
  guide.save();
  let base: CanvasRenderingContext2D | undefined;
  try {
    guide.translate(-x * width, -y * height);
    const { elevation, water } = physical;
    if (!elevation && !water) {
      paintLandGuide(guide, land, width, height, DRAW_LAND_FILL, parchmentWash);
      return;
    }
    base = surface(1024, 512);
    if (elevation) {
      const relief = surface(384, 192);
      try {
        const image = relief.createImageData(384, 192);
        image.data.set(drawReliefPixels(elevation, land, spanKm, 384, 192));
        relief.putImageData(image, 0, 0);
        base.imageSmoothingQuality = "high";
        base.drawImage(relief.canvas, 0, 0, 1024, 512);
      } finally {
        relief.canvas.width = 1;
      }
    } else {
      base.fillStyle = DRAW_LAND_FILL;
      base.fillRect(0, 0, 1024, 512);
    }
    const texture = guide.createPattern(base.canvas, "no-repeat");
    if (!texture) throw Error("Could not register the saved terrain guide.");
    // The land painter uses world coordinates. Invert its crop translation
    // here so both the base and eraser reveal the same registered relief.
    texture.setTransform({
      a: guide.canvas.width / 1024,
      d: guide.canvas.height / 512,
      e: x * width,
      f: y * height,
    });
    paintLandGuide(guide, land, width, height, texture, parchmentWash);
    // Hydrology is an independent authoritative layer, not an underpainting.
    // A later land-cover brush (including erase) must not hide a saved river.
    if (water) {
      guide.save();
      landPath(guide, land, width, height);
      guide.clip();
      paintRegisteredWater(
        guide, water, width, height,
        DRAW_BRUSH_COLOURS.river, DRAW_BRUSH_COLOURS.lake,
        4, 2,
      );
      guide.restore();
    }
  } finally {
    guide.restore();
    if (base) base.canvas.width = 1;
  }
}
