import type { Feature } from "./api";
import type { Brush } from "./atlas-drawing";
import { readDrawing } from "./atlas-drawing-store";
import { scatterDabs } from "./atlas-scatter";
import type { Pt } from "./geometry";
import { visitBrushCells } from "./sculpt-brush";
import { plannedLandMask } from "./world-geography";

function suggestedHeight(brush: Brush, distance: number) {
  // Distance is a fraction of the radius, from the centre line to the edge.
  // Round mountain shoulders, a steeper cone and a level crest with steep sides.
  switch (brush) {
    case "mountain":
      return 2500 * (1 - distance * distance * (3 - 2 * distance));
    case "volcano":
      return 3500 * (1 - distance);
    case "cliff":
      return 450 * (1 - distance ** 6);
    default:
      return 0;
  }
}

/** Pass only the map's visible drawings. An optional lift uses the maximum of
 * these absolute suggestions and the current height, never an additive bump.
 * As in paintLandGuide, later paint (including an eraser) replaces earlier paint.
 * The caller owns both the preview and whether any change is saved. */
export function paintedRelief(
  features: readonly Feature[],
  land: Uint8Array,
  width: number,
  height: number,
): Float32Array | null {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 2 ||
    height < 2 ||
    width * height > 1_048_576 ||
    width * height !== land.length
  )
    return null;

  let result: Float32Array | undefined;
  for (const feature of features) {
    const drawing = readDrawing(feature);
    if (!drawing) continue;
    const start = drawing.strokes.findIndex((stroke) => suggestedHeight(stroke.brush, 0) > 0);
    if (start < 0) continue;
    const clip = plannedLandMask({ landmasses: [drawing.ring], lakes: [] }, width, height);
    const heights = (result ??= new Float32Array(land.length));
    // One stamp per stroke, including repeated samples at corners and crossings.
    const last = new Uint16Array(land.length);
    for (let i = start; i < drawing.strokes.length; i++) {
      const stroke = drawing.strokes[i];
      const scatter = stroke.tip === "scatter" && stroke.brush !== "erase";
      const paint = (points: Pt[], radius: number) => {
        if (!radius) return;
        visitBrushCells(
          clip,
          width,
          height,
          points,
          radius,
          (k, distanceSquared) => {
            if (land[k] !== 1) return;
            const metres = Math.round(
              suggestedHeight(stroke.brush, Math.min(1, Math.sqrt(distanceSquared) / radius)),
            );
            if (last[k] !== i + 1 || metres > heights[k]) heights[k] = metres;
            last[k] = i + 1;
          },
          scatter,
        );
      };
      if (scatter) {
        // A scattered forest removes only the covered spots on a painted
        // mountain. Never join the separate dabs into one solid swathe.
        for (const { point, radius } of scatterDabs(stroke)) paint([point], radius * height);
      } else paint(stroke.points, stroke.width * height * 0.5);
    }
  }
  return result?.some((m) => m > 0) ? result : null;
}
