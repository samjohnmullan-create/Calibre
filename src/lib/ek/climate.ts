// Planetary climate: latitude (from the map's equator placement) + elevation + prevailing winds
// give temperature, rainfall and a natural biome per land cell. Pure, deterministic functions.
import type { Property } from "@/lib/ek/api";
import { pointInPolygon } from "@/lib/ek/geometry";
import type { Affine } from "@/lib/ek/geometry";

/** Latitude at the top and bottom edge of the map image, in degrees (+N, −S). */
export type Latitudes = { version: 1; north: number; south: number; wind?: "auto" | "west" | "east" };
export const climatePath = (projectId: string, mapId: string) => `${projectId}/climate/${mapId}.json`;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : a));

export const LAT_PRESETS: { id: string; label: string; north: number; south: number }[] = [
  { id: "globe", label: "Whole world (pole to pole)", north: 90, south: -90 },
  { id: "north", label: "Northern hemisphere", north: 90, south: 0 },
  { id: "south", label: "Southern hemisphere", north: 0, south: -90 },
  { id: "temperate", label: "Temperate north (25°–65°N)", north: 65, south: 25 },
  { id: "tropics", label: "Tropics (25°N–25°S)", north: 25, south: -25 },
];

export function cleanLatitudes(raw: Partial<Latitudes> | null | undefined): Latitudes {
  let north = clamp(raw?.north ?? 90, -90, 90), south = clamp(raw?.south ?? -90, -90, 90);
  if (north <= south) [north, south] = [Math.min(90, south + 1), north];
  // Equal values at the north pole must still span a valid band.
  if (north <= south) south = Math.max(-90, north - 1);
  return { version: 1, north, south, ...(raw?.wind === "west" || raw?.wind === "east" ? { wind: raw.wind } : {}) };
}
/** Latitude at normalised image y (0 = top). */
export const latAt = (l: Latitudes, y: number) => l.north + (l.south - l.north) * clamp(y, 0, 1);
/** A north-up child covers only its parent's corresponding latitude band. */
export function childLatitudes(parent: Latitudes, transform: Affine | null): Latitudes | null {
  if (!transform || Math.abs(transform[3]) > 0.000001 || transform[4] <= 0) return null;
  return cleanLatitudes({ wind: parent.wind, north: latAt(parent, transform[5]), south: latAt(parent, transform[5] + transform[4]) });
}
/** Image y of the equator, or null when the map doesn't cross it. */
export const equatorY = (l: Latitudes) => (l.north >= 0 && l.south <= 0 ? l.north / (l.north - l.south) : null);

/** Which latitude each grid row sits at, for vision prompts that read a gridded copy of the map. */
export function latitudeRows(l: Latitudes, rows: number): string {
  const fmt = (v: number) => `${Math.abs(Math.round(v))}°${v > 0.5 ? "N" : v < -0.5 ? "S" : ""}`;
  const eq = equatorY(l);
  const at = (row: number) => fmt(latAt(l, (row + 0.5) / rows));
  const mid = Math.floor((rows - 1) / 2);
  return `LATITUDE — north is up. The top edge is ${fmt(l.north)} and the bottom edge ${fmt(l.south)}: row 1 lies near ${at(0)}, row ${mid + 1} near ${at(mid)}, row ${rows} near ${at(rows - 1)}. ` +
    (eq !== null ? `The equator crosses row ${Math.min(rows, Math.floor(eq * rows) + 1)}. ` : "This map does not reach the equator. ") +
    "Cold, polar or frozen places belong toward the poles, tropical and jungle places near the equator, deserts around 15°–35°.";
}

/** Mean annual temperature °C: ~27 at the equator, ~−25 at the poles, −6.5 °C per km of altitude. */
export function temperatureC(lat: number, heightM: number) {
  const a = Math.abs(lat) / 90;
  return 27 - 52 * a * a * (1.4 - 0.4 * a) - 6.5 * (Math.max(0, heightM) / 1000);
}

/** Prevailing wind (direction the air moves, +x east): trades, westerlies, polar easterlies. */
export function windAt(lat: number, wind?: Latitudes["wind"]): { dx: number; dy: number; belt: string } {
  if (wind === "west") return { dx: 1, dy: 0, belt: "From west → east" };
  if (wind === "east") return { dx: -1, dy: 0, belt: "From east → west" };
  const a = Math.abs(lat), towardEq = lat >= 0 ? 1 : -1; // +y is south on the image
  if (a < 30) return { dx: -1, dy: 0.35 * towardEq, belt: "Trade winds" };
  if (a < 60) return { dx: 1, dy: -0.25 * towardEq, belt: "Westerlies" };
  return { dx: -1, dy: 0.25 * towardEq, belt: "Polar easterlies" };
}

/** Latitude-band rainfall factor 0..1: wet ITCZ, dry horse latitudes, wet polar front, dry poles. */
export function bandMoisture(lat: number) {
  const a = Math.abs(lat);
  const g = (c: number, w: number) => Math.exp(-(((a - c) / w) ** 2));
  return clamp(0.15 + 0.85 * g(0, 12) + 0.55 * g(55, 12) - 0.25 * g(28, 8), 0.05, 1);
}

export type Climate = { temp: Float32Array; rain: Float32Array };

/**
 * Rainfall (mm/yr) per cell: air starts saturated at sea, rains out as it climbs (orographic
 * rain), and leeward slopes stay dry (rain shadow). `hf` metres, `mask` 1 = land.
 */
/** How green each cell looks in the map art (0..1). Painted farmland/forest is ground truth for rainfall. */
export function greennessOf(rgba: Uint8ClampedArray | Uint8Array, n: number): Float32Array {
  const out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const r = rgba[k * 4], g = rgba[k * 4 + 1], b = rgba[k * 4 + 2];
    out[k] = clamp((g - Math.max(r, b)) / 40, 0, 1) * clamp((g - 40) / 60, 0, 1);
  }
  return out;
}

/** Box-blur a cell field so scattered painted trees/fields read as one green region. */
export function blurField(f: Float32Array, gw: number, gh: number, r = 3): Float32Array {
  const tmp = new Float32Array(f.length), out = new Float32Array(f.length);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { let s = 0, n = 0; for (let d = -r; d <= r; d++) { const x = i + d; if (x >= 0 && x < gw) { s += f[j * gw + x]; n++; } } tmp[j * gw + i] = s / n; }
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { let s = 0, n = 0; for (let d = -r; d <= r; d++) { const y = j + d; if (y >= 0 && y < gh) { s += tmp[y * gw + i]; n++; } } out[j * gw + i] = s / n; }
  return out;
}

/** Mark mapped farmland/forest (areas, or ~2-cell spots for markers) as fully green on the cell field. */
export function markFertile(green: Float32Array | null | undefined, shapes: { kind: "area" | "marker"; geometry: [number, number][] }[], gw: number, gh: number): Float32Array | null {
  if (!shapes.length) return green ?? null;
  const out = green ? Float32Array.from(green) : new Float32Array(gw * gh);
  for (const s of shapes) {
    if (s.kind === "marker" && s.geometry[0]) {
      const ci = Math.floor(s.geometry[0][0] * gw), cj = Math.floor(s.geometry[0][1] * gh);
      for (let j = cj - 2; j <= cj + 2; j++) for (let i = ci - 2; i <= ci + 2; i++) if (i >= 0 && j >= 0 && i < gw && j < gh) out[j * gw + i] = 1;
    } else if (s.geometry.length >= 3) {
      const xs = s.geometry.map((p) => p[0]), ys = s.geometry.map((p) => p[1]);
      for (let j = Math.max(0, Math.floor(Math.min(...ys) * gh)); j <= Math.min(gh - 1, Math.ceil(Math.max(...ys) * gh)); j++)
        for (let i = Math.max(0, Math.floor(Math.min(...xs) * gw)); i <= Math.min(gw - 1, Math.ceil(Math.max(...xs) * gw)); i++)
          if (pointInPolygon([(i + 0.5) / gw, (j + 0.5) / gh], s.geometry)) out[j * gw + i] = 1;
    }
  }
  return out;
}

export function simulate(hf: Float32Array, mask: Uint8Array, gw: number, gh: number, lat: Latitudes, cellKm: number, green?: Float32Array | null, wrapLongitude = false): Climate {
  const temp = new Float32Array(gw * gh), rain = new Float32Array(gw * gh);
  const steps = Math.max(4, Math.min(120, Math.round(1500 / Math.max(cellKm, 1)))); // ~1500 km fetch
  const stride = Math.max(1, Math.round(steps / 60));
  for (let j = 0; j < gh; j++) {
    const la = latAt(lat, (j + 0.5) / gh); const w = windAt(la, lat.wind); const band = bandMoisture(la);
    for (let i = 0; i < gw; i++) {
      const k = j * gw + i; if (!mask[k]) continue;
      temp[k] = temperatureC(la, hf[k]);
      // Walk upwind; moisture is lost over land and lost faster when climbing.
      let m = 0, x = i, y = j, prevH = hf[k], seaFound = false;
      const path: number[] = [];
      for (let s = 0; s < steps; s += stride) {
        x -= w.dx * stride; y -= w.dy * stride;
        const xi = Math.round(x), yi = Math.round(y);
        if (yi < 0 || yi >= gh || (!wrapLongitude && (xi < 0 || xi >= gw))) break;
        const column = wrapLongitude ? ((xi % gw) + gw) % gw : xi;
        const kk = yi * gw + column; if (!mask[kk]) { seaFound = true; break; }

        path.push(kk);
      }
      m = seaFound ? 1 : 0.35;
      prevH = seaFound ? 0 : path.length ? hf[path[path.length - 1]] : hf[k];
      for (let p = path.length - 1; p >= 0; p--) { // replay downwind from the source
        const h = hf[path[p]]; const climb = Math.max(0, h - prevH);
        m *= Math.exp(-(stride * cellKm) / 4500 - climb / 1800); prevH = h;
      }
      const lift = Math.max(0, hf[k] - prevH); // windward slope here → extra orographic rain
      const shadow = Math.max(0, prevH - hf[k]);
      const warm = clamp((temp[k] + 15) / 40, 0.2, 1.1);
      const convective = 1800 * Math.exp(-((la / 10) ** 2)) * warm; // ITCZ storms rain inland too
      rain[k] = clamp(2600 * band * m * warm * (1 + lift / 600) * Math.exp(-shadow / 3000) + convective * m * Math.exp(-shadow / 3000), 0, 6000);
      // Respect the art: land painted green (farmland, forest) is never classed as desert.
      if (green && green[k] > 0.12) rain[k] = rain[k] + 0.2 * Math.max(0, 550 + 1500 * Math.min(1, green[k] * 1.5) - rain[k]);
    }
  }
  return { temp, rain };
}

export type BiomeDef = { id: string; label: string; color: string; climate: string; resources: string };
export const NATURAL_BIOMES: BiomeDef[] = [
  { id: "ice", label: "Ice sheet", color: "#e8eef2", climate: "Permanently frozen", resources: "Ice, seals" },
  { id: "tundra", label: "Tundra", color: "#a9b8a2", climate: "Long frozen winters", resources: "Fur, reindeer" },
  { id: "alpine", label: "Alpine", color: "#b9b2a6", climate: "Thin, cold mountain air", resources: "Stone, ore" },
  { id: "taiga", label: "Boreal taiga", color: "#4f6f52", climate: "Cold snowy forest", resources: "Timber, fur" },
  { id: "steppe", label: "Cold steppe", color: "#b7b27a", climate: "Dry, cold grassland", resources: "Horses, wool" },
  { id: "temperate-forest", label: "Temperate forest", color: "#5d8a4e", climate: "Four seasons, steady rain", resources: "Timber, grain" },
  { id: "temperate-rainforest", label: "Temperate rainforest", color: "#2f6b4a", climate: "Mild and very wet", resources: "Great timber" },
  { id: "grassland", label: "Grassland", color: "#a8b860", climate: "Warm summers, dry spells", resources: "Grain, cattle" },
  { id: "mediterranean", label: "Mediterranean scrub", color: "#a99a5a", climate: "Hot dry summers, wet winters", resources: "Wine, olives" },
  { id: "desert", label: "Desert", color: "#d9bb7e", climate: "Hot and arid", resources: "Salt, glass sand" },
  { id: "savanna", label: "Savanna", color: "#c2a64a", climate: "Hot, wet and dry seasons", resources: "Cattle, ivory" },
  { id: "tropical-forest", label: "Tropical rainforest", color: "#1f6b3a", climate: "Hot and wet all year", resources: "Spice, hardwood" },
];
const NB = Object.fromEntries(NATURAL_BIOMES.map((b) => [b.id, b]));

/** Whittaker-style classification from mean temperature (°C), rainfall (mm/yr) and altitude (m). */
export function classifyBiome(t: number, rain: number, heightM = 0): BiomeDef {
  if (t < -10) return NB.ice;
  if (heightM > 3200 && t < 5) return NB.alpine;
  if (t < -2) return NB.tundra;
  if (t < 5) return rain < 300 ? NB.steppe : NB.taiga;
  if (t < 18) {
    if (rain < 300) return t > 12 ? NB.desert : NB.steppe;
    if (rain < 600) return t > 13 ? NB.mediterranean : NB.grassland;
    return rain > 1800 ? NB["temperate-rainforest"] : NB["temperate-forest"];
  }
  if (rain < 350) return NB.desert;
  if (rain < 1300) return NB.savanna;
  return NB["tropical-forest"];
}

// ---------- Fantasy biomes: authored anomalies that override the natural climate ----------
export type FantasyBiome = { id: string; label: string; color: string; origin: string; hazard: string; resources: string; travel: string };
export const FANTASY_BIOMES: FantasyBiome[] = [
  { id: "mana-waste", label: "Mana wastes", color: "#6fd3c7", origin: "Magical cataclysm", hazard: "Mana sickness, wild surges", resources: "Raw aether, glass", travel: "Warding charms" },
  { id: "crystal-crags", label: "Crystal crags", color: "#9fd8ef", origin: "Living crystal growth", hazard: "Razor shards, glare", resources: "Gems, singing crystal", travel: "Hardened boots, guides" },
  { id: "fungal-canopy", label: "Glow-fungus forest", color: "#7fbf6a", origin: "Spore bloom", hazard: "Hallucinogenic spores", resources: "Glow-lichen, alchemy reagents", travel: "Masks or respirators" },
  { id: "ashlands", label: "Ashlands", color: "#8a5a4a", origin: "Volcanic or fire curse", hazard: "Choking ash, fire storms", resources: "Obsidian, sulphur", travel: "Fire wards" },
  { id: "shadowmire", label: "Shadow mire", color: "#4a5a52", origin: "Planar leak", hazard: "Lightless fog, lost travellers", resources: "Nightbloom, bog iron", travel: "Light sources, bound guides" },
  { id: "feywild", label: "Fey glade", color: "#c9d97a", origin: "Fey crossing", hazard: "Time slips, bargains", resources: "Fey fruit, moonwater", travel: "Cold iron, courtesy" },
  { id: "floating-isles", label: "Floating isles", color: "#a7c1d9", origin: "Broken gravity", hazard: "Falls, gravity shifts", resources: "Skystone, cloud silk", travel: "Flight or tethers" },
  { id: "titan-remains", label: "Titan's remains", color: "#c49a7a", origin: "Fallen primordial", hazard: "Lingering divine wrath", resources: "Godbone, ichor", travel: "Rites of passage" },
];

/** Lore property keys a biome entry uses; values stay plain text so the user can edit them. */
export const BIOME_KEYS = { kind: "Biome kind", nature: "Biome nature", color: "Map colour", analogue: "Closest natural biome", climate: "Climate", origin: "Origin", hazard: "Hazards", resources: "Resources", travel: "Travel needs" } as const;
export const BIOME_NATURES = ["Natural", "Fantasy anomaly"] as const;

const get = (ps: Property[] | null | undefined, key: string) => ps?.find((p) => p.key.toLowerCase() === key.toLowerCase())?.value?.trim() ?? "";
export const biomeKindOf = (ps: Property[] | null | undefined) => get(ps, BIOME_KEYS.kind);
export const biomeFact = (ps: Property[] | null | undefined, key: keyof typeof BIOME_KEYS) => get(ps, BIOME_KEYS[key]);

/** A catalog biome by id or label, with whether it is a fantasy anomaly. */
export function catalogBiome(text: string | null | undefined): { id: string; label: string; color: string; fantasy: boolean } | undefined {
  const t = (text ?? "").trim().toLowerCase();
  if (!t) return undefined;
  const f = FANTASY_BIOMES.find((b) => b.id === t || b.label.toLowerCase() === t);
  if (f) return { id: f.id, label: f.label, color: f.color, fantasy: true };
  const n = NATURAL_BIOMES.find((b) => b.id === t || b.label.toLowerCase() === t);
  return n ? { id: n.id, label: n.label, color: n.color, fantasy: false } : undefined;
}

export const isHexColor = (v: string | null | undefined): v is string => /^#[0-9a-f]{6}$/i.test((v ?? "").trim());
/** A steady, map-friendly tint for a biome the catalog doesn't know, so it is never left uncoloured. */
export function autoBiomeColor(label: string): string {
  let h = 2166136261;
  for (const ch of label.trim().toLowerCase()) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  const hue = (h >>> 0) % 360, sat = 0.42, light = 0.52;
  const f = (n: number) => { const k = (n + hue / 30) % 12; const a = sat * Math.min(light, 1 - light); return Math.round(255 * (light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/**
 * Colour a biome area takes on the map from its linked lore entry: the author's own Map colour first,
 * then the catalog, then a steady tint derived from the kind. Entries with no biome facts keep their layer colour.
 */
export function biomeColorOf(ps: Property[] | null | undefined): string | undefined {
  const own = get(ps, BIOME_KEYS.color);
  if (isHexColor(own)) return own.toLowerCase();
  const kind = biomeKindOf(ps);
  return kind ? catalogBiome(kind)?.color ?? autoBiomeColor(kind) : undefined;
}

const UNNATURAL = /\b(magic|mana|arcane|curse|planar|fey|fae|undead|necro|spirit|divine|god|titan|eldritch|void|aether|enchant|blight|demon|haunt|rift|wild surge)/i;
/** A biome written in lore, in the form maps need: stable id, colour, whether it is an anomaly, and how it looks. */
export type LoreBiome = { id: string; entryId: string; name: string; kind: string; fantasy: boolean; color: string; analogue?: string; look: string };
export const loreBiomeId = (entryId: string) => `lore:${entryId}`;
export const LORE_BIOME_ID = /^lore:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Describe a lore biome entry for map planning. Catalog kinds keep their catalog colour and nature; anything else is taken from the entry itself. */
export function loreBiome(entry: { id: string; name: string; summary?: string | null; properties?: unknown }): LoreBiome {
  const ps = (Array.isArray(entry.properties) ? entry.properties : []) as Property[];
  const kind = biomeKindOf(ps) || entry.name;
  const known = catalogBiome(kind);
  const nature = get(ps, BIOME_KEYS.nature).toLowerCase();
  const text = [kind, get(ps, BIOME_KEYS.origin), get(ps, BIOME_KEYS.hazard), entry.summary ?? ""].join(" ");
  const fantasy = nature.startsWith("fantasy") ? true : nature.startsWith("natural") ? false : known ? known.fantasy : UNNATURAL.test(text);
  const analogue = known && !known.fantasy ? known.id : catalogBiome(get(ps, BIOME_KEYS.analogue))?.id;
  const look = [entry.summary, get(ps, BIOME_KEYS.climate) && `Climate: ${get(ps, BIOME_KEYS.climate)}`, get(ps, BIOME_KEYS.hazard) && `Hazards: ${get(ps, BIOME_KEYS.hazard)}`, get(ps, BIOME_KEYS.origin) && `Origin: ${get(ps, BIOME_KEYS.origin)}`]
    .filter(Boolean).join(" ").replace(/\s+/g, " ").trim().slice(0, 280);
  return { id: loreBiomeId(entry.id), entryId: entry.id, name: entry.name.slice(0, 80), kind: kind.slice(0, 80), fantasy, color: biomeColorOf(ps) ?? autoBiomeColor(kind), ...(analogue ? { analogue } : {}), look };
}

/** A Spark-written biome profile, reviewed by the author before any of it is applied. */
export type BiomeProfile = { kind: string; nature: (typeof BIOME_NATURES)[number]; color: string; analogue: string; climate: string; origin: string; hazards: string; resources: string; travel: string };
const PROFILE_KEYS: [keyof BiomeProfile, string][] = [["kind", BIOME_KEYS.kind], ["nature", BIOME_KEYS.nature], ["color", BIOME_KEYS.color], ["analogue", BIOME_KEYS.analogue], ["climate", BIOME_KEYS.climate], ["origin", BIOME_KEYS.origin], ["hazards", BIOME_KEYS.hazard], ["resources", BIOME_KEYS.resources], ["travel", BIOME_KEYS.travel]];
/** The profile fields that would actually change: only ones the author left empty. */
export function biomeProfileGaps(ps: Property[], profile: BiomeProfile): { key: string; value: string }[] {
  return PROFILE_KEYS.flatMap(([field, key]) => { const value = String(profile[field] ?? "").trim(); return value && !get(ps, key) ? [{ key, value }] : []; });
}
/** Apply a reviewed profile, filling empty facts only; anything the author wrote is left exactly as it is. */
export function applyBiomeProfile(ps: Property[], profile: BiomeProfile): Property[] {
  let out = [...ps];
  for (const { key, value } of biomeProfileGaps(ps, profile)) {
    const i = out.findIndex((p) => p.key.toLowerCase() === key.toLowerCase());
    out = i < 0 ? [...out, { key, value }] : out.map((p, j) => (j === i ? { key: p.key, value } : p));
  }
  return out;
}

/** Apply a catalog biome: sets its kind and fills only empty traits, never overwriting what the user wrote. */
export function applyBiome(ps: Property[], id: string): Property[] {
  const f = FANTASY_BIOMES.find((b) => b.id === id); const n = NATURAL_BIOMES.find((b) => b.id === id);
  if (!f && !n) return ps;
  const fill: [string, string][] = f
    ? [[BIOME_KEYS.origin, f.origin], [BIOME_KEYS.hazard, f.hazard], [BIOME_KEYS.resources, f.resources], [BIOME_KEYS.travel, f.travel]]
    : [[BIOME_KEYS.climate, n!.climate], [BIOME_KEYS.resources, n!.resources]];
  let out = ps.filter((p) => p.key.toLowerCase() !== BIOME_KEYS.kind.toLowerCase());
  out = [{ key: BIOME_KEYS.kind, value: (f ?? n)!.label }, ...out];
  for (const [k, v] of fill) {
    const i = out.findIndex((p) => p.key.toLowerCase() === k.toLowerCase());
    if (i < 0) out.push({ key: k, value: v }); else if (!out[i].value.trim()) out[i] = { key: k, value: v };
  }
  return out;
}

/** Prompt rules so generated maps place ice, deserts and forests where the latitudes say, at true scale. */
export function planetPrompt(l: Latitudes, spanKm: number | null, satellite: boolean, globeTexture = false): string {
  const eq = equatorY(l); const pct = (lat: number) => Math.round(((l.north - lat) / (l.north - l.south)) * 100);
  const within = (lat: number) => lat < l.north && lat > l.south;
  const band = (lat: number, what: string) => (within(lat) ? `${Math.abs(lat)}°${lat > 0 ? "N" : "S"} is ${pct(lat)}% down from the top: ${what}.` : "");
  const lines = [
    `PLANET LAYOUT — the top edge is latitude ${Math.round(l.north)}°, the bottom edge ${Math.round(l.south)}° (positive north).`,
    eq !== null ? `The equator runs straight across, ${Math.round(eq * 100)}% down from the top. Lush tropical rainforest hugs the equator on wet land.` : "This map does not reach the equator.",
    ...[25, -25].map((v) => band(v, "around here (15°–35°) lie the great hot deserts and dry savannas, especially on continental interiors and west coasts")),
    ...[45, -45].map((v) => band(v, "temperate forests, grasslands and farmland")),
    ...[60, -60].map((v) => band(v, "cold boreal forest and tundra beyond")),
    l.north > 70 ? "NORTH POLAR REGION — preserve visible high-latitude coverage at the top edge. Polar ice caps and sea ice occupy cold polar waters; polar land is tundra or ice. Do not omit it, replace it with temperate coastline, or draw a decorative white border." : "",
    l.south < -70 ? "SOUTH POLAR REGION — preserve visible high-latitude coverage at the bottom edge. Polar ice caps and sea ice occupy cold polar waters; polar land is tundra or ice. It must be distinct from the north: different coastline/ice geometry, not a mirrored copy or decorative white border." : "",
    l.north >= 89 && l.south <= -89 ? "BOTH POLES — this is a complete pole-to-pole world map: north at 90°N on the top edge and south at 90°S on the bottom. Reserve geographically meaningful polar coverage at BOTH ends, not just snowy mountain tips. A pole can be ocean with sea ice or glaciated land; do not force two identical polar continents. Arctic/Antarctic zones transition through tundra where land exists. Do not print pole labels or latitude lines." : "",
    "Snow sits on high mountain peaks at every latitude, lower down toward the poles. Mountains cast rain shadows: their leeward side is drier.",
    "Do NOT place deserts at the equator or snowfields in the tropics lowlands unless the brief asks.",
  ];
  if (spanKm) {
    lines.push(`TRUE SCALE — the image is about ${Math.round(spanKm).toLocaleString()} km across (${Math.round(spanKm / 1.609).toLocaleString()} miles).`);
    if (satellite) lines.push(
      "Seen from orbit at this scale: no individual trees, buildings, roads or towns are visible; forests are soft dark-green texture, deserts are smooth ochre with dune streaks, mountain ranges are fine wrinkled ridges with snowcaps, rivers only appear if very large.",
      globeTexture ? "Show the terrain and coastlines clearly at the selected scale, with no clouds." : spanKm > 5000 ? "At continental scale, cloud systems are a few hundred km wide (thin swirls, not giant blobs); coastlines are crisp; colours shift smoothly across climate zones." : "At this regional scale, valleys, lakes and large river deltas are visible but settlements stay invisible except faint grey patches for great cities.",
    );
    else lines.push("Size rivers, mountain ranges, forests and islands believably for this distance.");
  }
  return lines.filter(Boolean).join("\n");
}
