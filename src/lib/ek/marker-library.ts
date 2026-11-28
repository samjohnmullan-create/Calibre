import type { Feature, Layer } from "./api";
import type { NavigationEntry } from "./map-navigation";
import { archetype, inLens, lensOf, type Lens } from "./lenses";
import { presetOf } from "./placement";
import type { Pt } from "./geometry";

export function markerLayers(layers: Layer[], lens: Lens) {
  return layers.filter((l) => !l.locked && l.visible && inLens(lens, l.category) && archetype(l.category).tools.includes("marker"));
}
export function libraryLayer(layers: Layer[], lens: Lens, entry: NavigationEntry, current: string) {
  const allowed = markerLayers(layers, lens);
  const preferred = presetOf(entry.type)?.layers ?? [];
  // Dedicated nature layers must never be silently bypassed when locked or hidden.
  if (["fauna", "flora"].includes(entry.type) && layers.some((l) => l.category === entry.type)) {
    return allowed.find((l) => l.category === entry.type);
  }
  return preferred.flatMap((category) => allowed.filter((l) => l.category === category))[0] ?? allowed.find((l) => l.id === current) ?? allowed[0];
}

/** Link identity and layer together; tokens continue to resolve from the canonical entry. */
export function markerLink(feature: Feature, entry: NavigationEntry, layers: Layer[]): Partial<Feature> {
  if (entry.project_id !== feature.project_id) throw new Error("This lore belongs to another world.");
  if (feature.kind !== "marker") {
    if (["fauna", "flora"].includes(entry.type)) throw new Error(`${entry.name} needs a marker, not a ${feature.kind === "area" ? "territory" : feature.kind}. Choose Place → Nature → ${entry.type === "fauna" ? "Fauna" : "Flora"}.`);
    return { lore_entry_id: entry.id, label: null };
  }
  const layer = libraryLayer(layers, lensOf("all"), entry, feature.layer_id ?? "");
  if (!layer) throw new Error(`No available ${entry.type} marker layer. Make its layer visible and unlock it before placing.`);
  return { lore_entry_id: entry.id, layer_id: layer.id, label: null, is_secret: !!feature.is_secret || !!entry.is_secret };
}
/** Every copy is a new placement of the same lore, never a copy of artwork or lore. */
export function libraryMarker(entry: NavigationEntry, projectId: string, mapId: string, layerId: string, point: Pt, sort: number): Feature {
  if (entry.project_id !== projectId) throw new Error("This lore belongs to another world.");
  if (point.some((n) => !Number.isFinite(n) || n < 0 || n > 1)) throw new Error("Choose a position inside the map.");
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), project_id: projectId, map_id: mapId, layer_id: layerId, lore_entry_id: entry.id, kind: "marker", geometry: [[...point]], style: {}, label: null, note: null, is_secret: !!entry.is_secret, valid_from: null, valid_to: null, sort, created_at: now, updated_at: now };
}