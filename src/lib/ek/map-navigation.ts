import { tokenPath } from "./token";
import { bannerPath } from "./banner";

export type NavigationEntry = { id: string; project_id: string; name: string; type: string; summary: string | null; tags: string[]; properties: unknown; is_secret?: boolean; cover_path?: string | null };
export type NavigationFeature = { id: string; lore_entry_id: string | null; kind: string; label: string | null; is_secret?: boolean; style?: { pattern?: string } };
export type ContentSection = { id: string; label: string; types?: string[]; classification?: { keys: string[]; values: string[] }; linked?: boolean; annotations?: boolean; contested?: boolean; presets?: string[] };
export type ContentCategory = { id: string; label: string; icon: "places" | "nature" | "realms" | "routes" | "history" | "lore"; sections: ContentSection[] };
const classified = (id: string, label: string, types: string[], keys: string[], values: string[], presets?: string[]): ContentSection => ({ id, label, types, classification: { keys, values }, presets });

/** Navigation groups only; existing canonical types and classification values are never rewritten. */
export const MAP_CONTENT: ContentCategory[] = [
  { id: "places", label: "Places", icon: "places", sections: [
    { id: "settlements", label: "Settlements", types: ["settlement"], presets: ["settlement"] },
    classified("cities", "Cities", ["settlement"], ["Settlement tier", "Settlement type"], ["city", "walled city", "metropolis", "capital"], ["settlement"]),
    classified("towns", "Towns and villages", ["settlement"], ["Settlement tier", "Settlement type"], ["town", "market town", "village", "hamlet", "outpost"], ["settlement"]),
    classified("buildings", "Buildings", ["landmark"], ["Site type"], ["building", "temple", "tower", "inn", "monastery"], ["landmark"]),
    classified("castles", "Castles and fortifications", ["landmark", "settlement"], ["Site type", "Settlement tier", "Settlement type"], ["castle", "fort", "fortress", "citadel", "stronghold"], ["landmark"]),
    { id: "landmarks", label: "Landmarks", types: ["landmark"], presets: ["landmark"] },
    classified("ruins", "Ruins", ["landmark", "settlement"], ["Site type", "Current status", "Condition"], ["ruin", "ruins", "ruined", "abandoned"], ["landmark"]),
  ] },
  { id: "nature", label: "Nature", icon: "nature", sections: [
    { id: "fauna", label: "Fauna", types: ["fauna"], presets: ["fauna"] },
    { id: "flora", label: "Flora", types: ["flora"], presets: ["flora"] },
    { id: "biomes", label: "Biomes", types: ["biome"] },
    classified("waterways", "Waterways", ["landmark"], ["Site type"], ["river", "lake", "waterway", "waterfall", "spring"]),
    classified("natural-landmarks", "Natural landmarks", ["landmark"], ["Site type"], ["mountain", "cave", "forest", "grove", "natural wonder", "natural", "volcano", "cliff"], ["landmark"]),
  ] },
  { id: "realms", label: "Realms", icon: "realms", sections: [
    { id: "kingdoms", label: "Kingdoms and nations", types: ["kingdom"] },
    { id: "factions", label: "Factions", types: ["faction"] },
    { id: "cultures", label: "Cultures", types: ["civilisation"] },
    { id: "territories", label: "Borders and territories", types: ["territory", "region", "continent"] },
    { id: "contested", label: "Contested regions", types: ["territory", "region"], contested: true },
  ] },
  { id: "routes", label: "Routes", icon: "routes", sections: [
    { id: "roads", label: "Roads", types: ["road"] },
    classified("trade", "Trade routes", ["road"], ["Route kind"], ["trade", "caravan", "trade route"]),
    classified("sea", "Sea routes", ["road"], ["Route kind"], ["sea", "sea lane", "shipping", "shipping lane"]),
    classified("paths", "Travel paths", ["road"], ["Route kind"], ["path", "trail", "track", "cart track", "mountain pass"]),
  ] },
  { id: "history", label: "History", icon: "history", sections: [
    classified("historical-locations", "Historical locations", ["landmark", "settlement"], ["Site type", "Current status", "Condition"], ["historical site", "ruin", "ruins", "ruined", "abandoned"]),
    classified("battles", "Battles", ["event"], ["Event kind"], ["battle", "siege", "war"]),
    { id: "events", label: "Historical events", types: ["event"] },
    classified("disasters", "Disasters", ["event"], ["Event kind"], ["disaster", "cataclysm", "catastrophe", "flood", "earthquake"]),
    classified("discoveries", "Discoveries", ["event"], ["Event kind"], ["discovery", "discoveries", "exploration"]),
  ] },
  { id: "lore", label: "Lore", icon: "lore", sections: [
    { id: "existing", label: "Existing lore entries", presets: ["character", "artefact"] },
    { id: "linked", label: "Linked map entries", linked: true },
    { id: "annotations", label: "Annotations", annotations: true },
  ] },
];

export type ContentNavigation = { category: string | null; section: string | null; query: string; filters: Record<string, string>; recent: string[] };
export const initialContentNavigation = (): ContentNavigation => ({ category: null, section: null, query: "", filters: {}, recent: [] });
export function navigateContent(state: ContentNavigation, category: string | null, section: string | null = null): ContentNavigation {
  const path = category ? `${category}/${section ?? ""}` : "";
  return { ...state, category, section, query: "", filters: {}, recent: path ? [path, ...state.recent.filter((p) => p !== path)].slice(0, 4) : state.recent };
}
export function propertyValues(entry: NavigationEntry, key: string): string[] {
  if (!Array.isArray(entry.properties)) return [];
  return entry.properties.flatMap((p) => p && typeof p.key === "string" && p.key.toLowerCase() === key.toLowerCase() && typeof p.value === "string" ? p.value.split(",").map((v: string) => v.trim()).filter(Boolean) : []);
}
export function permittedContent(entries: NavigationEntry[], projectId: string, canReadSecrets: boolean): NavigationEntry[] {
  return entries.filter((e) => e.project_id === projectId && (canReadSecrets || !e.is_secret));
}
const normal = (s: string) => s.trim().toLowerCase();
export function sectionEntries(entries: NavigationEntry[], section: ContentSection | undefined, features: NavigationFeature[]): NavigationEntry[] {
  if (!section) return entries;
  if (section.annotations) return [];
  return entries.filter((e) => {
    if (section.types && !section.types.includes(e.type)) return false;
    if (section.linked && !features.some((f) => f.lore_entry_id === e.id)) return false;
    if (section.contested && !propertyValues(e, "Status").some((v) => normal(v) === "contested") && !features.some((f) => f.lore_entry_id === e.id && f.style?.pattern === "stripes")) return false;
    if (section.classification && !section.classification.keys.some((k) => propertyValues(e, k).some((v) => section.classification?.values.some((x) => normal(v) === normal(x))))) return false;
    return true;
  });
}
export const FILTER_KEYS = ["Habitat", "Diet", "Movement", "Temperament", "Habits", "Rarity", "Biology", "Domestication", "Size", "Settlement tier", "Settlement type", "Site type", "Route kind", "Event kind", "Status", "Biome kind", "Growth form", "Effects", "Lifecycle", "Growing conditions", "Cultivation"];
export function availableFilters(entries: NavigationEntry[]): { key: string; values: string[] }[] {
  const unique = (xs: string[]) => [...new Map(xs.map((v) => [normal(v), v])).values()].sort((a, b) => a.localeCompare(b));
  return [...FILTER_KEYS.map((key) => ({ key, values: unique(entries.flatMap((e) => propertyValues(e, key))) })), { key: "Tags", values: unique(entries.flatMap((e) => e.tags)) }].filter((f) => f.values.length > 0);
}
export function filterContent(entries: NavigationEntry[], query: string, filters: Record<string, string>): NavigationEntry[] {
  const terms = normal(query).split(/\s+/).filter(Boolean);
  return entries.filter((e) => terms.every((t) => normal([e.name, e.summary, e.type, ...e.tags].join(" ")).includes(t)) && Object.entries(filters).every(([key, value]) => !value || (key === "Tags" ? e.tags : propertyValues(e, key)).some((v) => normal(v) === normal(value))));
}
/** Resolve only canonical references; previews/placement remain the existing renderer's responsibility. */
export function contentArtwork(entry: NavigationEntry) {
  return { token: tokenPath(entry.properties), banner: bannerPath(entry.properties), cover: entry.cover_path ?? undefined };
}