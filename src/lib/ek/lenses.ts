import {
  Coins, BedDouble, TowerControl, Ship, Tent, Anchor, DoorOpen, Castle, Wheat, Trees, Pickaxe, Gem, Fish, Wine, Store, Hammer,
  Sun, Snowflake, CloudRain, Wind, Waves, Thermometer, Church, Languages, Shield, Skull, Swords, Sparkles, Orbit, Moon, Eye, Mountain, Flame,
  Crown, Leaf, CloudSun, ScrollText, Map as MapIcon, type LucideIcon,
} from "lucide-react";
import { pointInPolygon, type Pt } from "@/lib/ek/geometry";

export type DrawTool = "marker" | "area" | "line" | "label";
export type Symbol = { id: string; label: string; icon: LucideIcon };

/** Symbol sets. Ids are stored on features as style.icon, so never rename an id. */
const S = (id: string, label: string, icon: LucideIcon): Symbol => ({ id, label, icon });
export const SYMBOL_SETS: Record<string, { label: string; symbols: Symbol[] }> = {
  waypoints: { label: "Waypoints", symbols: [S("toll", "Toll", Coins), S("inn", "Inn", BedDouble), S("lighthouse", "Lighthouse", TowerControl), S("ferry", "Ferry", Ship), S("waystation", "Waystation", Tent), S("port", "Port", Anchor), S("gate", "Gate / checkpoint", DoorOpen), S("fort", "Fort", Castle)] },
  resources: { label: "Resources", symbols: [S("grain", "Grain", Wheat), S("timber", "Timber", Trees), S("ore", "Ore / mine", Pickaxe), S("gems", "Gems", Gem), S("fishery", "Fishery", Fish), S("vineyard", "Vineyard", Wine), S("market", "Market", Store), S("craft", "Craft / forge", Hammer)] },
  climate: { label: "Climate", symbols: [S("hot", "Hot / arid", Sun), S("cold", "Cold / frozen", Snowflake), S("wet", "Rainy", CloudRain), S("wind", "Prevailing wind", Wind), S("current", "Sea current", Waves), S("temperate", "Temperate", CloudSun), S("extreme", "Extreme weather", Thermometer)] },
  influence: { label: "Influence", symbols: [S("temple", "Temple / faith", Church), S("tongue", "Language", Languages), S("guild", "Guild / faction", Shield), S("danger", "Danger", Skull), S("battle", "Battle", Swords), S("seat", "Seat of power", Crown)] },
  arcana: { label: "Arcana", symbols: [S("nexus", "Ley nexus", Sparkles), S("rift", "Rift / portal", Orbit), S("shrine", "Moon shrine", Moon), S("watcher", "Watcher", Eye), S("ember", "Wild flame", Flame)] },
  nature: { label: "Nature", symbols: [S("peak", "Peak", Mountain), S("forest", "Forest", Trees), S("grove", "Sacred grove", Leaf), S("spring", "Spring", Waves)] },
};
const ALL_SYMBOLS = Object.values(SYMBOL_SETS).flatMap((s) => s.symbols);
export const symbolOf = (id?: string) => (id ? ALL_SYMBOLS.find((s) => s.id === id) : undefined);

/** Layer archetypes: which tools and symbol sets each kind of layer offers. */
export type Archetype = { category: string; label: string; color: string; tools: DrawTool[]; symbols: string[]; routes: boolean; hint: string };
export const ARCHETYPES: Archetype[] = [
  { category: "landmass", label: "Landmasses", color: "#a08c5b", tools: ["area", "label"], symbols: [], routes: false, hint: "Continents & islands — select one, then add states or regions inside without changing it" },
  { category: "political", label: "Political borders", color: "#c0504d", tools: ["area", "line", "marker", "label"], symbols: ["influence", "waypoints"], routes: false, hint: "Kingdoms, provinces, contested fronts" },
  { category: "settlements", label: "Settlements & places", color: "#d4a24c", tools: ["marker", "area", "label"], symbols: ["waypoints", "influence"], routes: false, hint: "Towns, cities, points of interest" },
  { category: "infrastructure", label: "Roads & trade", color: "#b07a3c", tools: ["line", "marker"], symbols: ["waypoints", "resources"], routes: true, hint: "Highways, shipping lanes, tolls" },
  { category: "natural", label: "Natural geography", color: "#5f8f5a", tools: ["area", "line", "marker", "label"], symbols: ["nature", "climate"], routes: false, hint: "Mountains, rivers, forests" },
  { category: "biomes", label: "Biomes", color: "#6f9a4b", tools: ["area", "marker", "label"], symbols: ["nature", "climate"], routes: false, hint: "Ecoregions and wildlands" },
  { category: "fauna", label: "Fauna", color: "#c1683f", tools: ["marker", "label"], symbols: ["nature"], routes: false, hint: "Animals, beasts and creatures" },
  { category: "flora", label: "Flora", color: "#3f8f6b", tools: ["marker", "label"], symbols: ["nature"], routes: false, hint: "Plants, trees and harvests" },
  { category: "climate", label: "Climate & weather", color: "#4f86b0", tools: ["area", "line", "marker", "label"], symbols: ["climate"], routes: false, hint: "Climate zones, winds, currents" },
  { category: "economy", label: "Economy & resources", color: "#c9a227", tools: ["marker", "area", "line"], symbols: ["resources", "waypoints"], routes: true, hint: "Mines, farmland, markets, trade flows" },
  { category: "influence", label: "Influence & culture", color: "#a0566f", tools: ["area", "marker", "label"], symbols: ["influence"], routes: false, hint: "Faiths, languages, guild reach, danger" },
  { category: "magical", label: "Magic & arcana", color: "#3fa7a0", tools: ["area", "line", "marker"], symbols: ["arcana"], routes: false, hint: "Leylines, rifts, wild magic" },
  { category: "fog", label: "Fog of war (revealed lands)", color: "#9a8f7a", tools: ["area"], symbols: [], routes: false, hint: "Draw areas to reveal them in view mode" },
  { category: "notes", label: "Personal notes", color: "#8fa3b8", tools: ["marker", "label"], symbols: [], routes: false, hint: "Private reminders" },
  { category: "custom", label: "Freeform", color: "#8fa3b8", tools: ["marker", "area", "line", "label"], symbols: Object.keys(SYMBOL_SETS), routes: true, hint: "Anything goes" },
];
export const archetype = (category?: string): Archetype => ARCHETYPES.find((a) => a.category === category) ?? ARCHETYPES[ARCHETYPES.length - 1];
export const toolAllowed = (category: string | undefined, tool: DrawTool) => archetype(category).tools.includes(tool);
export const symbolsFor = (category?: string) => archetype(category).symbols.map((k) => SYMBOL_SETS[k]).filter(Boolean);

/** Shapes on these layers can be sliced into smaller territories. */
export const SLICEABLE = ["landmass", "political", "biomes", "natural", "climate", "economy", "influence", "magical", "custom"];
export const canSlice = (category: string | undefined, kind: string) => kind === "area" && SLICEABLE.includes(category ?? "custom");

/** Lenses: one-tap views showing a set of layer categories and scoping the toolbar. */
export type Lens = { id: string; label: string; icon: LucideIcon; categories: string[] | null; prefer?: string };
export const LENSES: Lens[] = [
  { id: "all", label: "Everything", icon: MapIcon, categories: null },
  { id: "political", label: "Political", icon: Crown, categories: ["political", "landmass", "settlements", "influence"] },
  { id: "physical", label: "Climate & land", icon: Leaf, categories: ["natural", "landmass", "biomes", "fauna", "flora", "climate", "settlements"] },
  { id: "economy", label: "Economy & trade", icon: Coins, categories: ["infrastructure", "economy", "settlements"] },
  { id: "arcana", label: "Arcana", icon: Sparkles, categories: ["magical", "settlements"] },
  { id: "fog", label: "Fog of war", icon: ScrollText, categories: ["fog", "settlements", "political", "natural", "infrastructure"], prefer: "fog" },
];
export const lensOf = (id: string) => LENSES.find((l) => l.id === id) ?? LENSES[0];
/** A layer is in a lens if its category is listed; custom layers always show. Fog only shows in the fog lens or "all". */
export const inLens = (lens: Lens, category: string) => !lens.categories || lens.categories.includes(category) || category === "custom";

/** Best layer for a tool: keep the current one if it allows the tool, else the first unlocked in-lens layer that does. */
export function layerForTool<L extends { id: string; category: string; locked: boolean }>(layers: L[], tool: DrawTool, currentId: string, lens: Lens): string {
  const pref = lens.prefer && layers.find((l) => l.category === lens.prefer && !l.locked && toolAllowed(l.category, tool));
  if (pref) return pref.id;
  const cur = layers.find((l) => l.id === currentId);
  if (cur && !cur.locked && inLens(lens, cur.category) && toolAllowed(cur.category, tool)) return cur.id;
  const ok = (l: L) => !l.locked && toolAllowed(l.category, tool);
  return (layers.find((l) => ok(l) && inLens(lens, l.category) && l.category !== "custom") ?? layers.find((l) => ok(l) && inLens(lens, l.category)) ?? layers.find(ok))?.id ?? currentId;
}

/** Fog of war: a point is visible if no fog is active, or it lies inside any revealed area. */
export function isRevealed(p: Pt, reveals: Pt[][]): boolean {
  return reveals.some((r) => r.length >= 3 && pointInPolygon(p, r));
}
