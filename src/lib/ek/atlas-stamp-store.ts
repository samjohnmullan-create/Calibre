import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { layersQuery, qk, type Feature, type Layer, type MapRow } from "./api";
import { stampImage, type StampPlacement } from "./atlas-stamps";
import { displayArtworkPath } from "./atlas-visual-revisions";
import { lensOf } from "./lenses";
import { markerLayers } from "./marker-library";

function stampLayer(layers: Layer[]) {
  const allowed = markerLayers(layers, lensOf("all"));
  const natural = allowed.find((layer) => layer.category === "natural");
  if (natural) return natural.id;
  if (layers.some((layer) => layer.category === "natural"))
    throw Error("Make a Natural geography layer visible and unlock it to save stamps.");
  // Older maps may predate the natural layer. Keep scenery off settlement,
  // private notes and fog layers even when those are the only available ones.
  return (
    allowed.find((layer) => layer.category === "biomes")?.id ??
    allowed.find((layer) => layer.category === "custom")?.id ??
    null
  );
}

/** Persist only this batch as ordinary unlinked markers in placement order.
 * Variant and scale are frozen before the first asynchronous read. */
export async function saveMapStamps(
  qc: QueryClient,
  map: MapRow,
  stamps: StampPlacement[],
): Promise<Feature[]> {
  if (!map.image_path) throw Error("Open the map artwork before adding stamps.");
  if (!stamps.length || stamps.length > 200) throw Error("Place 1 to 200 stamps per save.");
  const key = qk.features(map.id);
  const firstSort = (qc.getQueryData<Feature[]>(key) ?? []).reduce(
    (n, feature) => Math.max(n, feature.sort + 1),
    0,
  );
  const batch = Array.from(stamps, ({ point, icon, scale, rotation = 0 }, i) => {
    if (!Number.isInteger(rotation) || rotation < 0 || rotation >= 360)
      throw Error("Choose a rotation from 0 to 359 degrees.");
    if (!stampImage(icon) || !Number.isFinite(scale) || scale < 0.5 || scale > 3)
      throw Error("Choose a valid stamp and size.");
    if (
      !Array.isArray(point) ||
      point.length !== 2 ||
      ![point[0], point[1]].every((n) => Number.isFinite(n) && n >= 0 && n <= 1)
    )
      throw Error("Place stamps inside the map.");
    return {
      id: crypto.randomUUID(),
      map_id: map.id,
      project_id: map.project_id,
      kind: "marker",
      geometry: [[point[0], point[1]]],
      style: { icon, marker_scale: scale, ...(rotation ? { stamp_rotation: rotation } : {}) },
      lore_entry_id: null,
      label: null,
      is_secret: false,
      sort: firstSort + i,
    };
  });

  const [fresh, layers] = await Promise.all([
    supabase
      .from("maps")
      .select("id,project_id,image_path,width,height,visual_artwork")
      .eq("project_id", map.project_id)
      .eq("id", map.id)
      .single(),
    qc.fetchQuery({ ...layersQuery(map.project_id), staleTime: 0 }),
  ]);
  const current = fresh.data;
  if (
    fresh.error ||
    !current ||
    current.id !== map.id ||
    current.project_id !== map.project_id ||
    current.image_path !== map.image_path ||
    current.width !== map.width ||
    current.height !== map.height ||
    displayArtworkPath(current) !== displayArtworkPath(map)
  )
    throw Error("Map artwork changed or could not be verified. Reopen Stamps before saving.");

  const layer_id = stampLayer(layers.filter((layer) => layer.project_id === map.project_id));
  const { data, error } = await supabase
    .from("map_features")
    .insert(batch.map((row) => ({ ...row, layer_id })))
    .select("*");
  if (error) throw Error(error.message);
  const returned = new Map((data ?? []).map((row) => [row.id, row as unknown as Feature]));
  if (returned.size !== batch.length || batch.some((row) => !returned.has(row.id))) {
    void qc.invalidateQueries({ queryKey: key });
    throw Error("Could not confirm every stamp. Reload the map before placing more.");
  }
  const saved = batch.map((row) => returned.get(row.id)!);
  // A background map read may have finished with or without the new rows.
  await qc.cancelQueries({ queryKey: key });
  const merged = qc.setQueryData<Feature[]>(key, (old) =>
    old ? [...old.filter((f) => !returned.has(f.id)), ...saved] : undefined,
  );
  if (!merged) void qc.invalidateQueries({ queryKey: key });
  void qc.invalidateQueries({
    predicate: (query) =>
      [
        "entryFeatures",
        "childFeatures",
        "enclosingAreas",
        "ingredient-placements",
        "atlas-shared-context",
      ].includes(String(query.queryKey[0])),
  });
  return saved;
}
