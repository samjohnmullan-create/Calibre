import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { readAllPages } from "./pagination";
import { loreOverlayDefinitions, type LoreOverlayKind } from "./atlas-lore-binding-schema";
import {
  atlasV2ApprovedItems,
  atlasV2FeatureKey,
  atlasV2OwnedFeature,
  atlasV2Style,
  compileAtlasV2Manifest,
  type AtlasV2Feature,
  type AtlasV2ManifestItem,
} from "./atlas-v2-manifest";
import { readAtlasV2Source } from "./atlas-v2-data";
import type { Pt } from "./geometry";

type DB = SupabaseClient<Database>;
export type AtlasV2SaveResult = {
  saved: number;
  updated: number;
  alreadyPlaced: number;
  failed: { entryId: string; name: string; error: string }[];
};
function validGeometry(kind: LoreOverlayKind, geometry: Pt[] | null) {
  if (
    !geometry ||
    geometry.some(
      (p) =>
        !Array.isArray(p) ||
        p.length !== 2 ||
        p.some((v) => typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1),
    )
  )
    return false;
  const shape = loreOverlayDefinitions[kind].shape;
  return shape === "marker"
    ? geometry.length === 1
    : shape === "line"
      ? geometry.length >= 2 && geometry.length <= 500
      : geometry.length >= 3 && geometry.length <= 8000;
}
async function currentFeatures(db: DB, projectId: string, mapId: string) {
  return readAllPages(async (offset, size) => {
    const r = await db
      .from("map_features")
      .select("id,lore_entry_id,kind,geometry,valid_from,valid_to,is_secret,style")
      .eq("project_id", projectId)
      .eq("map_id", mapId)
      .order("id")
      .range(offset, offset + size - 1);
    if (r.error) throw Error("Could not recheck current map features.");
    return (r.data ?? []) as AtlasV2Feature[];
  });
}
/** Idempotent at the V2 feature-key level and non-destructive to legacy rows.
 * Repeating an approved save updates only V2-owned rows; a legacy placement
 * that appears before a retry is respected rather than duplicated. */
export async function materializeAtlasV2(
  db: DB,
  projectId: string,
  mapId: string,
  realmId: string,
  manifest: { items: AtlasV2ManifestItem[]; hash: string },
): Promise<AtlasV2SaveResult> {
  const approved = atlasV2ApprovedItems(manifest),
    result: AtlasV2SaveResult = { saved: 0, updated: 0, alreadyPlaced: 0, failed: [] };
  if (!approved.length) return result;
  const source = await readAtlasV2Source(db, projectId, mapId, realmId);
  const fresh = compileAtlasV2Manifest({
    mapId,
    realmId,
    entries: source.entries,
    edges: source.edges,
    features: source.features,
  });
  const freshById = new Map(fresh.items.map((i) => [i.entryId, i]));
  const layers = new Map<LoreOverlayKind, string>();
  // One recheck per save, then keep the snapshot current from confirmed writes.
  // A later retry reconciles the same stable keys without N+1 map reads.
  const features = await currentFeatures(db, projectId, mapId);
  for (const item of approved) {
    try {
      const current = freshById.get(item.entryId);
      if (!current || current.realmId !== realmId || current.kind !== item.kind)
        throw Error("The lore entry is no longer eligible for this world map.");
      if (current.status === "conflict" || current.status === "excluded")
        throw Error(current.reason ?? "The entry now needs review.");
      if (!validGeometry(item.kind, item.geometry))
        throw Error("The approved geometry is invalid for this layer.");
      const def = loreOverlayDefinitions[item.kind];
      let layerId = layers.get(item.kind);
      if (!layerId) {
        const existing = await db
          .from("overlay_layers")
          .select("id,locked")
          .eq("project_id", projectId)
          .eq("category", def.category)
          .eq("name", def.name)
          .order("id")
          .limit(1)
          .maybeSingle();
        if (existing.error) throw Error("Could not read the destination layer.");
        if (existing.data) {
          if (existing.data.locked) throw Error(`The ${def.name} layer is locked.`);
          layerId = existing.data.id;
        } else {
          const created = await db
            .from("overlay_layers")
            .insert({
              project_id: projectId,
              name: def.name,
              category: def.category,
              color: def.color,
            })
            .select("id")
            .single();
          if (created.error || !created.data)
            throw Error("Could not create the destination layer.");
          layerId = created.data.id;
        }
        layers.set(item.kind, layerId);
      }
      const key = atlasV2FeatureKey(mapId, item.entryId, item.kind);
      const owned = features.find((f) => atlasV2OwnedFeature(f) === key);
      const legacy = features.find(
        (f) =>
          f.lore_entry_id === item.entryId &&
          f.kind === def.shape &&
          !f.is_secret &&
          atlasV2OwnedFeature(f) !== key,
      );
      if (legacy && !owned) {
        result.alreadyPlaced++;
        continue;
      }
      const style = {
        ...(owned?.style && typeof owned.style === "object" ? owned.style : {}),
        ...atlasV2Style(mapId, item, manifest.hash),
        ...(def.shape === "area"
          ? { fill: 0.16, border: item.kind === "culture" ? "dashed" : "solid" }
          : def.shape === "line"
            ? { route: "road" }
            : {}),
      };
      const row = {
        project_id: projectId,
        map_id: mapId,
        layer_id: layerId,
        lore_entry_id: item.entryId,
        kind: def.shape,
        geometry: item.geometry as never,
        label: null,
        note: "Reviewed Atlas V2 placement; canonical lore remains authoritative.",
        valid_from: item.from,
        valid_to: item.to,
        is_secret: false,
        style: style as never,
      };
      if (owned) {
        const updated = await db
          .from("map_features")
          .update(row)
          .eq("project_id", projectId)
          .eq("map_id", mapId)
          .eq("id", owned.id)
          .select("id");
        if (updated.error || updated.data?.length !== 1)
          throw Error("Could not update the existing V2 placement.");
        features[features.indexOf(owned)] = { ...owned, ...row, geometry: item.geometry, style };
        result.updated++;
      } else {
        const inserted = await db.from("map_features").insert(row).select("id").single();
        if (inserted.error || !inserted.data) throw Error("Could not save this placement.");
        features.push({ ...row, id: inserted.data.id, geometry: item.geometry, style });
        result.saved++;
      }
    } catch (error) {
      result.failed.push({
        entryId: item.entryId,
        name: item.name,
        error: error instanceof Error ? error.message : "Placement failed.",
      });
    }
  }
  return result;
}
