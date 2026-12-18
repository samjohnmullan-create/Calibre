import { supabase } from "@/integrations/supabase/client";
import {
  featuresQuery,
  layersQuery,
  loreIndexQuery,
  type Feature,
  type MapRow,
  type Layer,
  type LoreEntry,
} from "./api";
import { type QueryClient } from "@tanstack/react-query";
import { drawLandSchema, validateLand, type DrawLand } from "./atlas-drawing";
import { layerRevision } from "./atlas-layer-model";
import { isCanonical } from "./canon-status";
import { canDrawContinents, isBlankWorld } from "./atlas-blank";
import { visualHistory } from "./atlas-visual-revisions";
import { pointInPolygon, type Pt } from "./geometry";
import { ringsMeet } from "./world-geology";
import {loadWorldPlan} from "./map-files";
import {worldPlanPath} from "./world-plan";
import {matchesMapArtwork} from "./elevation";

export function isDrawn(f: Feature) {
  return (
    f.kind === "area" &&
    (f.style as { atlas_draw?: { version: number } })?.atlas_draw?.version === 1
  );
}
export function readDrawing(f: Feature): DrawLand | null {
  if (!isDrawn(f) || f.is_secret) return null;
  const result = drawLandSchema.safeParse({
    id: f.id,
    name: f.label,
    ring: f.geometry,
    loreId: f.lore_entry_id,
    strokes: (f.style as { atlas_draw?: { strokes: unknown } }).atlas_draw?.strokes,
  });
  return result.success ? result.data : null;
}
export function selectableContinents(map: MapRow, lore: LoreEntry[]) {
  return lore.filter(
    (e) =>
      e.type === "continent" &&
      e.project_id === map.project_id &&
      (!e.realm_id || !map.realm_id || e.realm_id === map.realm_id) &&
      !e.is_secret &&
      isCanonical(e.properties),
  );
}
/** A revision protects the identity of a landmass, not the editable coastline. */
export function renderedDrawingIds(map: MapRow) {
  return new Set(visualHistory(map)?.revisions.flatMap((r) => Object.keys(r.terrain ?? {})) ?? []);
}

// Keep the ring the artwork was made against. On repeated edits, the saved
// drawing may already differ from that ring. Keep the first one per digest.
// Only geometry is stored, with at most one entry per artwork revision.
export function previousDrawingRing(feature: Feature, digest?: string): Pt[] | null {
  if (!digest || feature.is_secret || !isDrawn(feature)) return null;
  const history = (feature.style as { atlas_draw?: { coasts?: Record<string, unknown> } }).atlas_draw?.coasts;
  if (!history || !Object.hasOwn(history, digest)) return null;
  const result = drawLandSchema.shape.ring.safeParse(history[digest]);
  return result.success ? result.data : null;
}

export function drawingCoasts(map: MapRow, feature: Feature | undefined, next: DrawLand) {
  if (!feature) return undefined;
  const coasts: Record<string, Pt[]> = {};
  const changed = layerRevision(feature.geometry) !== layerRevision(next.ring);
  for (const revision of visualHistory(map)?.revisions ?? []) {
    const digest = revision.terrain?.[feature.id];
    if (!digest || Object.hasOwn(coasts, digest)) continue;
    const ring = previousDrawingRing(feature, digest) ?? (changed ? feature.geometry : null);
    if (ring && layerRevision(ring) !== layerRevision(next.ring)) coasts[digest] = ring;
  }
  return Object.keys(coasts).length ? coasts : undefined;
}

export function drawingLocks(_map: MapRow, features: Feature[], layers: Layer[]) {
  const locked = new Set<string>();
  const political = new Set(layers.filter((l) => l.category === "political").map((l) => l.id));
  const boundaries = features.filter(
    (f) => f.kind === "area" && f.layer_id && political.has(f.layer_id),
  );
  for (const f of features.filter(isDrawn)) {
    if (
      boundaries.some(
        (b) =>
          (b.style as { atlas_parent?: string }).atlas_parent === f.id ||
          (b.geometry.length >= 3 &&
            (pointInPolygon(b.geometry[0], f.geometry) || ringsMeet(b.geometry, f.geometry))),
      )
    )
      locked.add(f.id);
  }
  return locked;
}
export function drawingBasis(features: Feature[]) {
  return layerRevision(
    features
      .filter((f) => f.kind === "area")
      .map((f) => [
        f.id,
        f.updated_at,
        f.lore_entry_id,
        f.geometry,
        f.style,
        f.label,
        f.layer_id,
        f.is_secret,
      ])
      .sort(([a], [b]) => String(a).localeCompare(String(b))),
  );
}
export async function loadDrawingState(qc: QueryClient, map: MapRow) {
  const [fresh, features, layers, lore, savedPlan] = await Promise.all([
    supabase
      .from("maps")
      .select("image_path,updated_at")
      .eq("project_id", map.project_id)
      .eq("id", map.id)
      .single(),
    qc.fetchQuery({ ...featuresQuery(map.id), staleTime: 0 }),
    qc.fetchQuery({ ...layersQuery(map.project_id), staleTime: 0 }),
    qc.fetchQuery({ ...loreIndexQuery(map.project_id), staleTime: 0 }),
    isBlankWorld(map)?Promise.resolve(null):loadWorldPlan(worldPlanPath(map.project_id,map.id)),
  ]);
  if (
    fresh.error ||
    !canDrawContinents(map) ||
    fresh.data.image_path !== map.image_path ||
    fresh.data.updated_at !== map.updated_at
  )
    throw Error("Map changed. Reopen the drawing to use its latest artwork.");
  const plan=matchesMapArtwork(savedPlan,map.image_path)&&(!savedPlan?.elevation.sourceImagePath||savedPlan.elevation.sourceImagePath===map.image_path)?savedPlan:null;
  return { features, layers, lore, plan };
}
export function checkDrawings(
  map: MapRow,
  features: Feature[],
  layers: Layer[],
  lore: LoreEntry[],
  lands: DrawLand[],
  registeredLand:Pt[][]=[],
) {
  const landLayers = layers.filter(
    (l) => l.project_id === map.project_id && l.category === "landmass" && l.visible && !l.locked,
  );
  if (!landLayers.length) throw Error("Show and unlock a landmass layer to draw.");
  const allowed = new Set(selectableContinents(map, lore).map((e) => e.id));
  const locked = drawingLocks(map, features, layers);
  const rendered = renderedDrawingIds(map);
  const ids = new Set(lands.map((l) => l.id));
  if (ids.size !== lands.length) throw Error("Two drawings have the same identifier.");
  for (const f of features.filter(isDrawn)) {
    if (!readDrawing(f) || !landLayers.some((l) => l.id === f.layer_id))
      throw Error("Check the saved drawings and unlock their landmass layers before saving.");
    const next = lands.find((l) => l.id === f.id);
    if (locked.has(f.id) && (!next || layerRevision(next.ring) !== layerRevision(f.geometry)))
      throw Error("Reconcile this continent’s political boundaries before moving its coast.");
    if (rendered.has(f.id) && !next)
      throw Error("A rendered continent can be reshaped but cannot be removed or merged away.");
  }
  const otherLand = features.filter(
    (f) =>
      f.kind === "area" &&
      !isDrawn(f) &&
      layers.some((l) => l.id === f.layer_id && l.category === "landmass"),
  );
  if(map.scale==="world"&&!isBlankWorld(map)&&!registeredLand.length&&!otherLand.length)
    throw Error("Trace the existing continents before adding new land, so their coastlines stay protected.");
  for (const land of lands) {
    const error = validateLand(land, lands);
    if (error) throw Error(error);
    if (land.loreId && !allowed.has(land.loreId))
      throw Error("Choose a public, established continent in this world.");
    if (registeredLand.some(r=>ringsMeet(r,land.ring))||otherLand.some((f) => f.geometry.length >= 3 && ringsMeet(f.geometry, land.ring)))
      throw Error("An existing land outline overlaps this drawing.");
  }
  return landLayers[0];
}
export async function saveDrawings(qc: QueryClient, map: MapRow, basis: string, lands: DrawLand[]) {
  const { features, layers, lore, plan } = await loadDrawingState(qc, map);
  if (drawingBasis(features) !== basis)
    throw Error("Outlines changed. Reopen the drawing before saving.");
  const layer = checkDrawings(map, features, layers, lore, lands,plan?.landmasses);
  const existing = features.filter(isDrawn);
  const rows = lands.map((land, i) => {
    const old = existing.find((f) => f.id === land.id);
    return {
      old,
      land,
      fields: {
        label: land.name.trim(),
        lore_entry_id: land.loreId ?? null,
        geometry: land.ring as never,
        style: {
          ...(!old ? { fill: 0.12 } : old.style),
          atlas_draw: { version: 1, strokes: land.strokes, coasts: drawingCoasts(map, old, land) },
        } as never,
      },
      sort: features.length + i,
    };
  });
  const removals = existing.filter((f) => !lands.some((l) => l.id === f.id));
  if (
    removals.length &&
    !window.confirm(
      "Delete " + removals.length + " saved, unrendered land outline(s)? Linked lore will stay.",
    )
  )
    throw Error("Deletion cancelled.");
  const additions = rows
    .filter((r) => !r.old)
    .map((r) => ({
      ...r.fields,
      id: r.land.id,
      layer_id: layer.id,
      project_id: map.project_id,
      map_id: map.id,
      kind: "area",
      sort: r.sort,
    }));
  const failure =
    "Not all changes could be confirmed. Reopen the drawing to check the saved outlines.";
  for (const { old, land, fields } of rows) {
    if (
      !old ||
      layerRevision(readDrawing(old)) === layerRevision({ ...land, loreId: land.loreId ?? null })
    )
      continue;
    const { data, error } = await supabase
      .from("map_features")
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq("map_id", map.id)
      .eq("project_id", map.project_id)
      .eq("id", old.id)
      .eq("updated_at", old.updated_at)
      .select("id")
      .single();
    if (error || !data) throw Error(failure);
  }
  if (additions.length) {
    const { data, error } = await supabase.from("map_features").insert(additions).select("id");
    if (error || data?.length !== additions.length) throw Error(failure);
  }
  for (const f of removals) {
    const { error, data } = await supabase
      .from("map_features")
      .delete()
      .eq("project_id", map.project_id)
      .eq("map_id", map.id)
      .eq("id", f.id)
      .eq("updated_at", f.updated_at)
      .select("id")
      .single();
    if (error || !data) throw Error(failure);
  }
  const saved = await qc.fetchQuery({ ...featuresQuery(map.id), staleTime: 0 });
  const fresh = saved.filter(isDrawn).map(readDrawing);
  if (
    fresh.length !== lands.length ||
    lands.some(
      (l) =>
        !fresh.some(
          (f) =>
            f?.id === l.id &&
            layerRevision(f) ===
              layerRevision({ ...l, name: l.name.trim(), loreId: l.loreId ?? null }),
        ),
    )
  )
    throw Error(failure);
  return drawingBasis(saved);
}
