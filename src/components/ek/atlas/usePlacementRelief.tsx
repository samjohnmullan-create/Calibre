import { useMemo } from "react";
import { heightAt, heightfield, type ElevationModel } from "@/lib/ek/elevation";
import type { Pt } from "@/lib/ek/geometry";
import { placementShade } from "@/lib/ek/placement-relief";
import { plannedLandMask } from "@/lib/ek/world-geography";

type PlacementInput = {
  width: number;
  height: number;
  model: ElevationModel | null;
  mask?: Uint8Array | null;
  savedHeights?: Float32Array | null;
  visibleLand?: Pt[][];
  importedLakes?: { name: string; pts: Pt[] }[];
};

export function usePlacementRelief({
  width,
  height,
  model,
  mask,
  savedHeights,
  visibleLand,
  importedLakes,
}: PlacementInput) {
  return useMemo(() => {
    if (!model || !mask) return null;
    // Accepted world plans may contain more land than the currently visible
    // drawings. Imported image masks can also include newly saved lakes.
    let land = mask;
    if (visibleLand || importedLakes?.length) {
      const clip = plannedLandMask(
        {
          landmasses: visibleLand ?? [
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ],
          ],
          lakes: importedLakes ?? [],
        },
        width,
        height,
      );
      land = mask.map((pixel, i) => pixel && clip[i]);
    }
    if (!land.includes(1)) return null;
    const heights = savedHeights ?? heightfield(model, land, width, height);
    const rgba = placementShade(heights, land, width, height);
    return {
      // A callback ref paints each mounted canvas before the first frame and
      // only changes when its pixels change. Map and Stamps share one grid.
      under: (
        <canvas
          role="img"
          aria-label="Saved elevation relief"
          className="pointer-events-none absolute inset-0 size-full select-none"
          width={width}
          height={height}
          ref={(canvas) => {
            const context = canvas?.getContext("2d");
            if (!context) return;
            const image = context.createImageData(width, height);
            image.data.set(rgba);
            context.putImageData(image, 0, 0);
          }}
        />
      ),
      sample: ([x, y]: Pt) => {
        if (!(x >= 0 && y >= 0 && x <= 1 && y <= 1)) return null;
        const i = Math.min(width - 1, Math.floor(x * width));
        const j = Math.min(height - 1, Math.floor(y * height));
        return land[j * width + i] ? heightAt(model, x, y, width / height) : null;
      },
    };
  }, [width, height, model, mask, savedHeights, visibleLand, importedLakes]);
}
