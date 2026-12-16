import { ringsMeet } from "./world-geology";
import type { Feature, LoreEntry, MapRow } from "./api";
import { isCanonical } from "./canon-status";
import { bbox, pointInPolygon, type Pt, type Rect } from "./geometry";

export function zoomCrop(visible: Rect | null, zoom: number, w: number, h: number): Rect | null {
  if (!visible || !(zoom >= 1.8) || !(w > 0 && h > 0)) return null;
  const x0 = Math.max(0, visible.x0),
    y0 = Math.max(0, visible.y0);
  const x1 = Math.min(1, visible.x1),
    y1 = Math.min(1, visible.y1);
  const width = (x1 - x0) * w,
    height = (y1 - y0) * h;
  if (!(width >= 48 && height >= 48)) return null;
  // Inscribe the closest supported output format. Never include land hidden off-screen.
  const ratio = width / height;
  const aspect = ratio > Math.sqrt(1.5) ? 1.5 : ratio < Math.sqrt(2 / 3) ? 2 / 3 : 1;
  const dx = (Math.min(width, height * aspect) * 0.5) / w;
  const dy = (Math.min(height, width / aspect) * 0.5) / h;
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  return { x0: cx - dx, y0: cy - dy, x1: cx + dx, y1: cy + dy };
}

export const nextScale: Record<string, string> = {
  world: "continent",
  continent: "kingdom",
  kingdom: "region",
  region: "province",
  province: "settlement",
  settlement: "district",
  district: "building",
};

type Placement = Pick<Feature, "lore_entry_id" | "kind" | "geometry" | "is_secret">;
type Entry = Pick<LoreEntry, "id" | "name" | "type" | "is_secret" | "properties">;
export function zoomDefaults(
  parent: { name: string; scale: string },
  rect: Rect,
  placements: readonly Placement[],
  lore: readonly Entry[],
  gridRef: string | null,
  existing: ReadonlySet<string>,
) {
  const dx = rect.x1 - rect.x0,
    dy = rect.y1 - rect.y0;
  const cx = rect.x0 + dx / 2,
    cy = rect.y0 + dy / 2;
  const byId = new Map(
    lore
      .filter((e) => !e.is_secret && !existing.has(e.id) && isCanonical(e.properties))
      .map((e) => [e.id, e]),
  );
  const choices: { entry: Entry; score: number }[] = [];
  for (const f of placements) {
    const entry = f.lore_entry_id && byId.get(f.lore_entry_id);
    if (f.is_secret || !entry || !f.geometry.length) continue;
    if (f.kind === "marker" && ["settlement", "landmark"].includes(entry.type)) {
      const [x, y] = f.geometry[0];
      const score = Math.hypot((x - cx) / dx, (y - cy) / dy);
      if (score < 0.28) choices.push({ entry, score });
    } else if (
      f.kind === "area" &&
      ["continent", "kingdom", "region", "territory"].includes(entry.type)
    ) {
      const box = bbox(f.geometry);
      // Link only to a whole visible area, never to its much smaller interior.
      const coverage = ((box.x1 - box.x0) * (box.y1 - box.y0)) / (dx * dy);
      if (
        box.x0 >= rect.x0 &&
        box.y0 >= rect.y0 &&
        box.x1 <= rect.x1 &&
        box.y1 <= rect.y1 &&
        coverage >= 0.28 &&
        pointInPolygon([cx, cy], f.geometry)
      )
        choices.push({ entry, score: 2 - coverage });
    }
  }
  choices.sort((a, b) => a.score - b.score);
  const best = choices[0],
    second = choices[1];
  const entry = best && (!second || second.score - best.score >= 0.06) ? best.entry : undefined;
  const scale =
    entry?.type === "landmark"
      ? "building"
      : entry?.type === "territory"
        ? "province"
        : (entry?.type ??
          (parent.scale === "province" ? "district" : (nextScale[parent.scale] ?? "region")));
  return {
    entryId: entry?.id ?? null,
    scale,
    name: entry?.name ?? [parent.name, gridRef || "Close-up"].join(" · "),
  };
}

// A centre test avoids entering a child when only a corner intersects the visible rectangle.
export function childCoverage(visible: Rect, ring: Pt[]): number {
  const sample = (x: number, y: number): Pt => [
    visible.x0 + x * (visible.x1 - visible.x0),
    visible.y0 + y * (visible.y1 - visible.y0),
  ];
  if (!pointInPolygon(sample(0.5, 0.5), ring)) return 0;
  const cells = [0.1, 0.3, 0.5, 0.7, 0.9];
  let hits = 0;
  for (const x of cells) for (const y of cells) if (pointInPolygon(sample(x, y), ring)) hits++;
  return hits / 25;
}

// A coastal crop can include water at its centre. Check the full crop against saved, rendered land.
export function overlapsRenderedLand(
  rect: Rect,
  features: readonly Pick<Feature, "id" | "geometry" | "kind" | "is_secret">[],
  terrain?: Record<string, string>,
) {
  if (!terrain) return false;
  const { x0, x1, y0, y1 } = rect;
  const frame: Pt[] = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  return features.some(
    (f) =>
      f.kind === "area" &&
      !f.is_secret &&
      !!terrain[f.id] &&
      f.geometry.length >= 3 &&
      ringsMeet(frame, f.geometry),
  );
}

/** A newly generated close-up is its own artwork. Do not automatically
 * cover the parent continent with an unapproved AI image. The parent
 * artwork review handles deliberate blending. Imported maps retain insets. */
export function showChildArtworkOnParent(child: Pick<MapRow, "generated">) {
  return !child.generated;
}
