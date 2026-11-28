// Placement rules for the map: what each "Place" preset creates, which places enclose a point
// ("Found in"), and how auto-written located_within links are kept in sync. Pure functions.
import { centroid, pointInPolygon, type Pt } from "@/lib/ek/geometry";

export type PlacePreset = { id: string; label: string; loreType: string; layers: string[] };
/** Place tool subtools: each creates (or links) a lore entry of its type and prefers fitting layers. */
export const PLACE_PRESETS: PlacePreset[] = [
  { id: "settlement", label: "Settlement", loreType: "settlement", layers: ["settlements"] },
  { id: "landmark", label: "Landmark", loreType: "landmark", layers: ["settlements", "natural"] },
  { id: "fauna", label: "Fauna", loreType: "fauna", layers: ["fauna", "biomes", "natural"] },
  { id: "flora", label: "Flora", loreType: "flora", layers: ["flora", "biomes", "natural"] },
  { id: "character", label: "Character", loreType: "character", layers: ["influence", "settlements"] },
  { id: "artefact", label: "Item", loreType: "artefact", layers: ["magical", "settlements"] },
];
export const presetOf = (id: string | null | undefined) => PLACE_PRESETS.find((p) => p.id === id) ?? null;

/** Lore types that can live in many places at once, so each placement adds a place rather than moving it. */
export const MULTI_PLACE_TYPES = ["fauna", "flora", "species", "biome", "civilisation", "religion", "language"];

/** Relationship note marking links the map wrote itself; manual links never carry it. */
export const AUTO_FOUND_NOTE = "Placed on map";

export function polygonArea(poly: Pt[]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  return Math.abs(a / 2);
}

export type AreaLike = { id: string; kind: string; lore_entry_id: string | null; geometry: Pt[] };
/** Point a feature stands for: the marker itself, an area's centroid, or a route's midpoint. */
export function anchorOf(f: { kind: string; geometry: Pt[] }): Pt {
  if (f.kind === "area") return centroid(f.geometry);
  return f.geometry[Math.floor((f.geometry.length - 1) / 2)] ?? f.geometry[0];
}
/** Lore entries of the areas enclosing `p`, smallest first, without duplicates or `selfId`. */
export function enclosingEntries(p: Pt, areas: AreaLike[], selfId?: string | null): string[] {
  const hits = areas.filter((a) => a.kind === "area" && a.lore_entry_id && a.lore_entry_id !== selfId && a.geometry.length >= 3 && pointInPolygon(p, a.geometry))
    .sort((a, b) => polygonArea(a.geometry) - polygonArea(b.geometry));
  return [...new Set(hits.map((a) => a.lore_entry_id as string))];
}

export type RelLike = { id: string; source_id: string; target_id: string; rel_type: string; notes: string | null };
/** What to change so `entryId` is recorded as found in `nearest`. Manual links are never removed. */
export function foundInChanges(entryId: string, nearest: string | null, rels: RelLike[], multi: boolean): { add: string | null; remove: string[] } {
  const mine = rels.filter((r) => r.rel_type === "located_within" && r.source_id === entryId);
  const remove = multi ? [] : mine.filter((r) => r.notes === AUTO_FOUND_NOTE && r.target_id !== nearest).map((r) => r.id);
  if (!nearest || nearest === entryId) return { add: null, remove };
  // Never create a loop (the place is already inside this entry).
  const loop = rels.some((r) => r.rel_type === "located_within" && r.source_id === nearest && r.target_id === entryId);
  const exists = mine.some((r) => r.target_id === nearest);
  return { add: exists || loop ? null : nearest, remove };
}

/** Marker within `px` screen pixels of `p` (for snapping road ends to towns). */
export function nearestMarker<T extends { kind: string; geometry: Pt[] }>(p: Pt, markers: T[], W: number, H: number, k: number, px = 22): T | null {
  let best: T | null = null, bd = px;
  for (const m of markers) {
    if (m.kind !== "marker") continue;
    const d = Math.hypot((m.geometry[0][0] - p[0]) * W * k, (m.geometry[0][1] - p[1]) * H * k);
    if (d <= bd) { bd = d; best = m; }
  }
  return best;
}
