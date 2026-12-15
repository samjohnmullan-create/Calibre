import type { Feature, MapRow } from "./api";
import type { Pt } from "./geometry";
import { isBlankWorld } from "./atlas-blank";
import { readDrawing } from "./atlas-drawing-store";
import { landDigest } from "./atlas-drawing";
import { activeVisual } from "./atlas-visual-revisions";

export type DrawnSurface = {
  landmasses: Pt[][];
  estimatePath: string | null;
};

/** The original canvas contains only water. Geometry stays usable between renders.
 * A visual can be used for estimation only if all of its painted land is still
 * visible and current. Never survey a hidden area via a flattened revision. */
export function drawnSurface(
  map: MapRow,
  visible: Feature[],
  fog: boolean,
): DrawnSurface | undefined {
  if (!isBlankWorld(map)) return undefined;
  if (fog) return { landmasses: [], estimatePath: null };
  const drawings = visible.flatMap((f) =>
    f.map_id === map.id && f.project_id === map.project_id ? (readDrawing(f) ?? []) : [],
  );
  const rendered = activeVisual(map);
  const painted = Object.entries(rendered?.terrain ?? {});
  const current = new Map(drawings.map((d) => [d.id, landDigest(d)]));
  return {
    landmasses: drawings.map((d) => d.ring),
    estimatePath:
      rendered && painted.length && painted.every(([id, digest]) => current.get(id) === digest)
        ? rendered.path
        : null,
  };
}
