import type { Feature, LoreEntry, Relationship } from "./api";
import { activeInYear } from "./geometry";
import { BANNER_GROUPS } from "./banner";

/** Shared region boundaries remain live; missing sources retain the last saved shape. */
export function withRegionBoundaries(features: Feature[]): Feature[] {
  const byId = new Map(features.map((f) => [f.id, f]));
  const geometryOf = (f: Feature, visited: Set<string>): Feature["geometry"] => {
    const source = byId.get(f.style.region_feature_id ?? "");
    if (!source || source.kind !== "area" || visited.has(source.id)) return f.geometry;
    return geometryOf(source, new Set([...visited, source.id]));
  };
  return features.map((f) => f.kind === "area" && f.style.region_feature_id
    ? { ...f, geometry: geometryOf(f, new Set([f.id])) } : f);
}

/** A state/region drawn inside a continent is a new placement, never a cut or copy of the parent. */
export function nestedRegionFeature(parent: Pick<Feature, "kind">, init: {
  id: string; projectId: string; mapId: string; layerId: string; geometry: Feature["geometry"]; sort: number; now: string;
}): Feature {
  if (parent.kind !== "area") throw new Error("Choose a continent or landmass first.");
  return {
    id: init.id, project_id: init.projectId, map_id: init.mapId, layer_id: init.layerId,
    lore_entry_id: null, kind: "area", geometry: init.geometry.map(([x, y]) => [x, y]),
    style: { fill: 0.18, border: "dashed" }, label: null, note: null, valid_from: null, valid_to: null,
    sort: init.sort, created_at: init.now, updated_at: init.now,
  };
}

export function territoryGroup(entryId: string | null, lore: LoreEntry[], relationships: Relationship[], year: number | null): LoreEntry | undefined {
  if (!entryId) return;
  const entry = lore.find((e) => e.id === entryId);
  if (entry && BANNER_GROUPS.includes(entry.type)) return entry;
  const controller = relationships.find((r) => r.target_id === entryId && r.rel_type === "controls" && activeInYear(year, r.valid_from, r.valid_to));
  return controller ? lore.find((e) => e.id === controller.source_id) : undefined;
}