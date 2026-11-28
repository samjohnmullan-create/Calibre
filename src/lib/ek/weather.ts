// Live sky for the map viewer: drifting clouds, birds and regional weather. Everything here is derived
// from canonical facts (biome kind, climate traits, saved latitudes) and the current zoom; nothing is
// stored, generated or forecast, and the animation never touches map geometry.
import { FANTASY_BIOMES, NATURAL_BIOMES, bandMoisture, latAt, temperatureC, windAt, type Latitudes } from "./climate";
import type { Pt } from "./geometry";

export type SkyKind = "rain" | "storm" | "snow" | "fog" | "ash" | "sand" | "motes";
export type RegionWeather = { kind: SkyKind; intensity: number };
export type SkyRegion = RegionWeather & { id: string; polygon: Pt[] };
/** What lore says about a place's sky. Names count only for biome entries: "Ashenreach" is a name, not a forecast. */
export type SkyFacts = { kind?: string; climate?: string; hazards?: string; analogue?: string; name?: string };

/** Catalog biomes have a settled character, so they never depend on keyword guessing. */
const CATALOG: Record<string, RegionWeather | null> = {
  ice: { kind: "snow", intensity: 0.85 }, tundra: { kind: "snow", intensity: 0.5 }, alpine: { kind: "snow", intensity: 0.55 }, taiga: { kind: "snow", intensity: 0.4 },
  steppe: null, "temperate-forest": { kind: "rain", intensity: 0.3 }, "temperate-rainforest": { kind: "rain", intensity: 0.7 }, grassland: null, mediterranean: null,
  desert: { kind: "sand", intensity: 0.35 }, savanna: null, "tropical-forest": { kind: "rain", intensity: 0.8 },
  "mana-waste": { kind: "motes", intensity: 0.7 }, "crystal-crags": { kind: "motes", intensity: 0.4 }, "fungal-canopy": { kind: "motes", intensity: 0.55 },
  ashlands: { kind: "ash", intensity: 0.8 }, shadowmire: { kind: "fog", intensity: 0.75 }, feywild: { kind: "motes", intensity: 0.5 },
  "floating-isles": null, "titan-remains": null,
};
const catalogId = (text: string | undefined) => {
  const t = (text ?? "").trim().toLowerCase();
  return t ? [...NATURAL_BIOMES, ...FANTASY_BIOMES].find((b) => b.id === t || b.label.toLowerCase() === t)?.id : undefined;
};

/** First match wins, most specific first: an ash storm is ash, a frozen swamp is snow. */
const WORDS: [RegExp, SkyKind, number][] = [
  [/\b(ash|ashen|cinder|volcan|soot|smoulder|ember)/, "ash", 0.7],
  [/\b(blizzard|snow|frozen|frost|glaci|icy|ice|arctic|polar|permafrost|tundra|boreal)/, "snow", 0.6],
  [/\b(storm|tempest|thunder|monsoon|hurricane|typhoon|lightning|squall)/, "storm", 0.85],
  [/\b(fog|mist|murk|gloom|haze|swamp|marsh|bog|fen|mire)/, "fog", 0.55],
  [/\b(rain|wet|drizzl|jungle|humid|downpour|damp)/, "rain", 0.55],
  [/\b(mana|arcane|magic|fey|fae|aether|spirit|spore|glow|enchant|crystal)/, "motes", 0.55],
  [/\b(sandstorm|dune|sand|dust|arid|desert|parched)/, "sand", 0.4],
];

/** The weather a place's lore implies, or null when it says nothing about the sky. */
export function weatherFromFacts(facts: SkyFacts): RegionWeather | null {
  for (const id of [catalogId(facts.kind), catalogId(facts.analogue)]) if (id && id in CATALOG) return CATALOG[id] ?? null;
  const text = [facts.kind, facts.climate, facts.hazards, facts.name].filter(Boolean).join(" ").toLowerCase();
  for (const [words, kind, intensity] of WORDS) if (words.test(text)) return { kind, intensity };
  return null;
}

/** Sea-level weather a latitude implies: polar snow, equatorial rain, a showery polar front. */
export function weatherFromLatitude(lat: number): RegionWeather | null {
  const t = temperatureC(lat, 0), wet = bandMoisture(lat);
  if (t < -4) return { kind: "snow", intensity: Math.min(0.8, 0.35 + -t / 50) };
  return wet > 0.6 ? { kind: "rain", intensity: t > 18 ? 0.5 : 0.3 } : null;
}

/**
 * Where weather shows: lore-backed areas first, then latitude bands when the author has set latitudes.
 * Bands are quieter than authored regions so a biome's own weather always reads above them.
 */
export function skyRegions(areas: { id: string; geometry: Pt[]; facts: SkyFacts | null }[], latitudes: Latitudes | null, strips = 12): SkyRegion[] {
  const out: SkyRegion[] = [];
  if (latitudes) {
    let open: { y0: number; w: RegionWeather } | null = null;
    for (let i = 0; i <= strips; i++) {
      const w = i < strips ? weatherFromLatitude(latAt(latitudes, (i + 0.5) / strips)) : null;
      if (open && (!w || w.kind !== open.w.kind)) {
        out.push({ id: `band-${out.length}`, polygon: [[0, open.y0], [1, open.y0], [1, i / strips], [0, i / strips]], kind: open.w.kind, intensity: open.w.intensity * 0.6 });
        open = null;
      }
      if (w && !open) open = { y0: i / strips, w };
    }
  }
  for (const a of areas) {
    const w = a.facts && a.geometry.length >= 3 ? weatherFromFacts(a.facts) : null;
    if (w) out.push({ id: a.id, polygon: a.geometry, ...w });
  }
  return out;
}

/** Rough width of a map when the author has not set one, by the kind of map it is. */
export const DEFAULT_SPAN_KM: Record<string, number> = { world: 20000, continent: 7000, kingdom: 2500, region: 1200, province: 500, settlement: 8, district: 2, building: 0.2, other: 3000 };
export const spanForScale = (scale: string | null | undefined) => DEFAULT_SPAN_KM[scale ?? "other"] ?? DEFAULT_SPAN_KM["other"]!;
/** Kilometres visible across the viewport at the current zoom. */
export const visibleKm = (spanKm: number, mapPx: number, k: number, viewportPx: number) => (spanKm * viewportPx) / Math.max(1, mapPx * k);

const ramp = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)));
/**
 * What the sky shows at a given altitude (km across the view): great weather systems from orbit, puffy
 * clouds over a country, birds over a valley or town, nothing indoors. Each value is an opacity 0..1.
 */
export function skyMix(km: number): { systems: number; cumulus: number; birds: number; streaks: number } {
  const log = Math.log10(Math.max(0.01, km));
  return {
    systems: ramp(log, Math.log10(1500), Math.log10(4500)),
    cumulus: Math.min(ramp(log, Math.log10(30), Math.log10(150)), 1 - ramp(log, Math.log10(2500), Math.log10(7000))),
    birds: Math.min(ramp(log, Math.log10(0.4), Math.log10(1.5)), 1 - ramp(log, Math.log10(350), Math.log10(900))),
    streaks: Math.min(ramp(log, Math.log10(0.4), Math.log10(1.5)), 1 - ramp(log, Math.log10(3000), Math.log10(9000))),
  };
}

/** Small deterministic generator, so a map's sky looks the same each time it is opened. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export type Cloud = { x: number; y: number; size: number; speed: number; sprite: number; stretch: number; alpha: number };
/** `size` is a fraction of the map's width; `speed` is map-widths per second. */
export function makeClouds(seed: number, count: number, size: [number, number], crossingSeconds: [number, number]): Cloud[] {
  const r = mulberry32(seed);
  return Array.from({ length: count }, () => ({
    x: r(), y: 0.04 + r() * 0.92, size: size[0] + r() * (size[1] - size[0]),
    speed: 1 / (crossingSeconds[0] + r() * (crossingSeconds[1] - crossingSeconds[0])), sprite: Math.floor(r() * 3), stretch: 0.55 + r() * 0.35, alpha: 0.55 + r() * 0.45,
  }));
}

/** Clouds ride the prevailing wind of their latitude (trades blow west, westerlies east); without latitudes they drift east. */
export function cloudPosition(c: Cloud, seconds: number, latitudes: Latitudes | null): Pt {
  const wind = latitudes ? windAt(latAt(latitudes, c.y)) : { dx: 1, dy: 0 };
  const span = 1 + c.size * 2;
  const travelled = (((c.x * span + wind.dx * c.speed * seconds) % span) + span) % span;
  return [travelled - c.size, c.y + Math.sin(seconds * c.speed * 6 + c.x * 40) * c.size * 0.08];
}

export type WeatherCell = { region: number; x: number; y: number; r: number; speed: number; seed: number };
/** Showers come in drifting cells rather than a constant sheet: a few per region, sized to it. */
export function makeCells(regions: SkyRegion[], seed: number, max = 48): WeatherCell[] {
  const r = mulberry32(seed); const out: WeatherCell[] = [];
  regions.forEach((region, index) => {
    const xs = region.polygon.map((p) => p[0]), ys = region.polygon.map((p) => p[1]);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    const radius = Math.min(0.09, Math.max(0.012, Math.min(w, h) * (region.kind === "fog" ? 0.45 : 0.3)));
    const count = Math.max(1, Math.min(6, Math.round((w * h) / (radius * radius * 9) * (0.4 + region.intensity))));
    for (let i = 0; i < count && out.length < max; i++) out.push({ region: index, x: r(), y: r(), r: radius * (0.7 + r() * 0.6), speed: 1 / (90 + r() * 120), seed: Math.floor(r() * 1e9) });
  });
  return out;
}
/** A cell's centre at a moment in time: it crosses its region's bounding box with the wind and re-enters upwind. */
export function cellPosition(cell: WeatherCell, region: SkyRegion, seconds: number, latitudes: Latitudes | null): Pt {
  const xs = region.polygon.map((p) => p[0]), ys = region.polygon.map((p) => p[1]);
  const x0 = Math.min(...xs) - cell.r, x1 = Math.max(...xs) + cell.r, y0 = Math.min(...ys), y1 = Math.max(...ys);
  const y = y0 + cell.y * (y1 - y0);
  const dir = latitudes ? windAt(latAt(latitudes, y)).dx : 1;
  const u = (((cell.x + dir * cell.speed * seconds) % 1) + 1) % 1;
  return [x0 + u * (x1 - x0), y];
}
