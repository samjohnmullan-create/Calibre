import { z } from "zod";
import type { clientFromRequest } from "./user-client.server";
import type { DetailContext } from "../atlas-detail-context";
import { isCanonical } from "../canon-status";
import { spanOf } from "../distance";
import { cropSpanKm, scaleWidthKm, settlementFootprint } from "../atlas-map-scale";
import { settlementLoreDefaults } from "../settlement";
import { activeVisual, visualHistory } from "../atlas-visual-revisions";
import type { MapRow } from "../api";
import { applyAffine, rectToAffine } from "../geometry";

type Client = NonNullable<Awaited<ReturnType<typeof clientFromRequest>>>["supabase"];
const coord = z.number().min(0).max(1);
export const detailCropSchema = z
  .object({ x0: coord, y0: coord, x1: coord, y1: coord })
  .refine((r) => r.x0 < r.x1 && r.y0 < r.y1);

export async function artworkSpan(
  db: Client,
  project: string,
  map: { id: string; parent_map_id: string | null; span_km: number | null },
) {
  if (map.span_km || !map.parent_map_id) return map.span_km;
  const { data, error } = await db
    .from("maps")
    .select("id,parent_map_id,span_km,coverage")
    .eq("project_id", project);
  if (error) throw Error("Cannot verify map scale.");
  return spanOf(map.id, data);
}

function detailParent(db: Client, project: string, parentId: string) {
  return db
    .from("maps")
    .select("id,parent_map_id,span_km,realm_id")
    .eq("project_id", project)
    .eq("id", z.string().uuid().parse(parentId))
    .maybeSingle();
}

/** Verify the crop's ground width even when there are no settlement pins. */
export async function verifiedDetailSpan(
  db: Client,
  projectId: string,
  parentId: string,
  region: { x0: number; x1: number },
): Promise<number | null> {
  const { x0, x1 } = region;
  if (!(x0 >= 0 && x0 < x1 && x1 <= 1)) throw Error("Invalid crop width.");
  const { data, error } = await detailParent(db, projectId, parentId);
  if (error || !data) throw Error("Cannot verify map scale.");
  return cropSpanKm(await artworkSpan(db, projectId, data), x1 - x0);
}

// The UI is a preview. Check the saved pin, current public lore and crop again
// before reserving coins. Never use a client-provided diameter or population.
export async function verifyDetailTowns(
  db: Client,
  project: string,
  parentId: string,
  crop: string,
  ctx: DetailContext,
  pixels: number,
  verifiedSpan?: number | null,
) {
  // An uncalibrated parent clears any client-supplied measurement.
  if (verifiedSpan !== undefined) ctx.widthKm = verifiedSpan ?? undefined;
  const towns = ctx.anchors.filter((a) => a.type === "settlement" && a.artwork);
  if (!towns.length) return null;
  const region = detailCropSchema.parse(JSON.parse(crop));
  const tf = rectToAffine(region);
  const ids = towns.map((t) => z.string().uuid().parse(t.placementId));
  const [source, pins] = await Promise.all([
    detailParent(db, project, parentId),
    db
      .from("map_features")
      .select("id,geometry,lore_entry_id")
      .eq("project_id", project)
      .eq("map_id", parentId)
      .eq("kind", "marker")
      .eq("is_secret", false)
      .in("id", ids),
  ]);
  if (source.error || !source.data || pins.error) throw Error("Check saved settlement locations.");
  const linked = pins.data.flatMap((p) => (p.lore_entry_id ? [p.lore_entry_id] : []));
  if (linked.length !== ids.length) throw Error("A settlement marker changed.");
  const [entries, span] = await Promise.all([
    db
      .from("lore_entries")
      .select("id,realm_id,name,properties,updated_at")
      .eq("project_id", project)
      .eq("type", "settlement")
      .eq("is_secret", false)
      .in("id", linked),
    verifiedSpan === undefined ? artworkSpan(db, project, source.data) : null,
  ]);
  if (entries.error) throw Error("Cannot check settlement lore.");
  if (verifiedSpan === undefined) ctx.widthKm = cropSpanKm(span, region.x1 - region.x0) ?? undefined;
  const width = scaleWidthKm(ctx.scale ?? "region", ctx.widthKm);
  let focusPopulation: number | null = null;
  for (const a of towns) {
    const pin = pins.data.find((p) => p.id === a.placementId);
    const item = entries.data.find((e) => e.id === pin?.lore_entry_id);
    if (
      !pin ||
      !item ||
      !isCanonical(item.properties) ||
      a.kind !== "marker" ||
      item.updated_at !== a.entryVersion ||
      item.name.slice(0, 120) !== a.name ||
      (item.realm_id && source.data.realm_id && item.realm_id !== source.data.realm_id)
    )
      throw Error("Settlement lore changed.");
    const [position] = z
      .array(z.tuple([coord, coord]))
      .length(1)
      .parse(pin.geometry);
    const [x, y] = applyAffine(tf, a.point);
    if (Math.hypot(x - position[0], y - position[1]) > 1e-7) throw Error("Settlement moved.");
    const size = settlementFootprint(item.properties, width, pixels);
    if (!size || (size.pixels ?? 0) < 1) throw Error("Settlement scale changed.");
    a.footprint = size;
    if (ctx.focus?.type === "settlement" && ctx.focus.code === a.code && ctx.focus.name === a.name)
      focusPopulation = settlementLoreDefaults(item.properties).population;
  }
  return focusPopulation;
}

// A whole-map refresh can retain only the reviewed sites which are still
// placed here. New pins enter artwork via the separate Commit lore review.
export async function refreshTowns(
  db: Client,
  map: Pick<
    MapRow,
    | "id"
    | "project_id"
    | "image_path"
    | "visual_artwork"
    | "width"
    | "height"
    | "realm_id"
    | "scale"
  >,
  widthKm: number | null,
  pixels: number,
) {
  const sites = activeVisual(map)?.sites ?? visualHistory(map)?.originalSites ?? [];
  if (!sites.length) return [];
  const ids = [...new Set(sites.map((s) => s.entryId))];
  const approved = [];
  for (let i = 0; i < ids.length; i += 80) {
    const batch = ids.slice(i, i + 80);
    const [pins, lore] = await Promise.all([
      db
        .from("map_features")
        .select("lore_entry_id,geometry")
        .eq("project_id", map.project_id)
        .eq("map_id", map.id)
        .eq("is_secret", false)
        .eq("kind", "marker")
        .in("lore_entry_id", batch),
      db
        .from("lore_entries")
        .select("id,realm_id,properties")
        .eq("project_id", map.project_id)
        .eq("type", "settlement")
        .eq("is_secret", false)
        .in("id", batch),
    ]);
    if (pins.error || lore.error) throw Error("Cannot verify recorded settlements.");
    for (const pin of pins.data) {
      const item = lore.data.find((e) => e.id === pin.lore_entry_id);
      if (
        !item ||
        !isCanonical(item.properties) ||
        (item.realm_id && map.realm_id && item.realm_id !== map.realm_id)
      )
        continue;
      const marker = z
        .array(z.tuple([coord, coord]))
        .length(1)
        .safeParse(pin.geometry);
      if (!marker.success) continue;
      const [x, y] = marker.data[0];
      const size = settlementFootprint(item.properties, scaleWidthKm(map.scale, widthKm), pixels);
      if (
        size &&
        (size.pixels ?? 0) >= 1 &&
        sites.some(
          (s) => s.entryId === item.id && Math.hypot(s.point[0] - x, s.point[1] - y) < 1e-6,
        )
      )
        approved.push({ x, y, diameterKm: size.diameterKm, pixels: size.pixels });
    }
  }
  if (approved.length > 40) throw Error("Too many settlements to refresh together.");
  return approved;
}
