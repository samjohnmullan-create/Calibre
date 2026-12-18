import { parsePopulation } from "./settlement";

// Nominal widths are display estimates only. Never persist them as world measurements.
const nominalWidths: Record<string, number> = {
  world: 40000,
  continent: 4000,
  kingdom: 800,
  province: 150,
  region: 80,
  settlement: 3,
  district: 1,
  building: 0.1,
};

function positive(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function scaleWidthKm(scale: string, widthKm?: number | null) {
  return positive(widthKm)
    ? widthKm
    : Object.hasOwn(nominalWidths, scale)
      ? nominalWidths[scale]
      : null;
}

/** Keep physical extents unrounded until formatting a scale bar or prompt. */
export function cropSpanKm(spanKm: number | null | undefined, widthFraction: number) {
  if (!positive(spanKm) || !positive(widthFraction) || widthFraction > 1) return null;
  return spanKm * widthFraction;
}

/** Pass the displayed width for the scale bar, or the output raster width for artwork. */
export function kmPerPixel(widthKm: number | null | undefined, pixels: number | null | undefined) {
  if (!positive(widthKm) || !positive(pixels)) return null;
  return widthKm / pixels;
}

export function mapDetailLevel(scale: string, widthKm?: number | null) {
  const width = scaleWidthKm(scale, widthKm);
  if (scale === "world" || (width && width >= 1000)) return "wide";
  if (width && width > 35) return "regional";
  return "local";
}

const rounded = (n: number) => Number(n.toPrecision(4));

// A generic 10 m crown must span several raster pixels before it can
// read as a recognisable individual tree. Display zoom does not add pixels.
export const TREE_CROWN_SAMPLE_KM = 0.003;
export function vegetationScalePrompt(scale: string, widthKm?: number | null, pixels?: number) {
  const sample = kmPerPixel(scaleWidthKm(scale, widthKm), pixels);
  if (mapDetailLevel(scale, widthKm) === "wide" || sample === null || sample > TREE_CROWN_SAMPLE_KM) {
    return "VEGETATION SCALE: Render forests, palms and groves only as fine mottled canopy coverage, never individual trees, palm fronds or giant leaf shapes. Replace oversized tree stamp silhouettes in the reference with natural canopy texture in the same planted footprint; preserve location, species character and coverage. Do not copy the size of reference icons.";
  }
  return "VEGETATION SCALE: Individual trees only where the ground sampling resolves their real crowns; for example a 10 m crown occupies " + rounded(0.01 / sample) + " pixels. Do not enlarge trees or copy oversized reference stamps. Preserve the registered grove footprint and depict many naturally sized crowns rather than a few giant trees.";
}


// A small crop destined for the parent map still has to read from orbit.
// Reserve individual breakers for local images sampling at most 5 m per pixel.
function waterDetailPrompt(level: ReturnType<typeof mapDetailLevel>, sample: number | null) {
  const detail = level === "wide"
    ? "Grade deep navy basins into muted blue and uneven teal shelves. Keep steep coasts dark. No surf, ripples or bright coast outlines."
    : level === "local" && sample !== null && sample <= 0.005
      ? "Resolve sandy bottoms through clear shallows, darker lagoon channels and narrow wet sand on mapped beaches. Break surf into fine irregular crests on exposed shores only. Keep sheltered bays calm."
      : "Vary shelf width with relief. Show submerged banks through clear shallows and feather sediment from mapped river mouths into deeper water. No individual waves or foam.";
  return "For satellite views only, follow the environmental guidance and masks within mapped waters. " +
    detail + " No baked clouds or sun glints.";
}

/** A geographic mask is an extent, not the silhouette of an oversized
 * object. Use the registered ground resolution even when a renderer returns
 * a higher-resolution image. Numeric examples are scale cues, not new lore. */
export function orbitalTerrainPrompt(
  scale: string,
  widthKm?: number | null,
  pixels?: number,
  options: { inset?: boolean; compact?: boolean; approximate?: boolean } = {},
) {
  const width = scaleWidthKm(scale, widthKm);
  const sample = kmPerPixel(width, pixels);
  const known = !options.approximate && positive(widthKm);
  return [
    "ORBITAL SCALE — " + (options.inset
      ? "this crop is an inset for the distant whole-world view, not a close-up landscape."
      : scale === "world"
        ? "whole planet at once, as seen from high orbit, with every geographic feature at its true planetary footprint."
        : "distant continental terrain, with only detail visible at the actual ground resolution."),
    width ? (known ? "Registered" : "Approximate") + " map width " + rounded(width) + " km." : "",
    sample && (options.compact
      ? rounded(sample) + " km per pixel."
      : "At the requested raster width, " + rounded(sample) + " km per pixel means a 1 km feature spans " + rounded(1 / sample) + " px, 10 km spans " + rounded(10 / sample) + " px, 100 km spans " + rounded(100 / sample) + " px."),
    options.compact
      ? "Masks are broad zones, not giant objects: many tiny mountain ridges, mottled forests, narrow coastal and water traces. No individual trees, rocks, buildings, wave crests, oversized peaks or fantasy props."
      : "A painted mask is a broad terrain zone, never one giant object. Render mountain belts as many fine ridges, forests as mottled canopy colour, beaches and rivers as narrow traces only where physically visible. No individual trees, rocks, buildings, wave crests, oversized peaks, volcano cones, or giant fantasy props. Magical regions read as natural-scale changes of colour, terrain or atmosphere.",
    options.compact
      ? "Replace giant tree stamps with fine canopy texture in their original footprint."
      : vegetationScalePrompt("world", widthKm, pixels),
    options.compact
      ? "Satellite only, using natural water tones, shade existing seas from deep navy to uneven teal shelves. No surf, clouds or glints."
      : waterDetailPrompt("wide", sample),
    options.compact
      ? "Finer sampling, never a closer camera. Omit subpixel objects. Preserve coasts and registered water."
      : "Higher resolution means finer sampling, never a closer camera. Omit subpixel objects and preserve registered coastlines and waterways.",
  ].filter(Boolean).join(" ");
}

export function mapScalePrompt(scale: string, widthKm?: number | null, pixels?: number, inset = false) {
  const width = scaleWidthKm(scale, widthKm);
  const sample = kmPerPixel(width, pixels);
  const level = mapDetailLevel(scale, widthKm);
  return [
    "Map scale " + scale + ".",
    level !== "wide" && width &&
      "Full map width " +
        (widthKm ? "" : "approximately ") +
        rounded(width) +
        " km" +
        (sample ? " at " + rounded(sample) + " km per pixel." : "."),
    "Only explicitly placed settlement records may appear. Never invent settlements from names, scenery, other lore or reference textures. Never enlarge a footprint for visibility. Omit anything smaller than one pixel.",
    level === "wide"
      ? orbitalTerrainPrompt(scale, widthKm, pixels, {inset}) + " Even a major placed city is at most a faint tonal patch within its recorded footprint. No individual buildings, city blocks, streets, roofs or town icons."
      : level === "regional"
        ? "Regional view. Show eligible settlements as subtle compact patches at their recorded diameters. No individual buildings, roofs or street grids."
        : "Local view. Only resolve features large enough to be visible at this ground resolution. Clip at the frame instead of shrinking a larger site to fit.",
    level !== "wide" && vegetationScalePrompt(scale, widthKm, pixels),
    level !== "wide" && waterDetailPrompt(level, sample),
  ]
    .filter(Boolean)
    .join(" ");
}

export type SettlementFootprint = {
  diameterKm: number;
  source: string;
  fraction?: number;
  pixels?: number;
};

// Prefer a physical measurement. Otherwise approximate a circular built-up
// area using authored density, or an explicit Atlas default of 2,500 people/km².
export function settlementFootprint(
  properties: unknown,
  widthKm?: number | null,
  pixels?: number | null,
): SettlementFootprint | null {
  if (!Array.isArray(properties)) return null;
  const read = (...keys: string[]) => {
    for (const key of keys) {
      const values = new Set(
        properties.flatMap((p) =>
          typeof p?.key === "string" &&
          p.key.toLowerCase().trim() === key &&
          typeof p.value === "string" &&
          p.value.trim()
            ? [p.value.trim().toLowerCase()]
            : [],
        ),
      );
      if (values.size === 1) return [...values][0];
    }
    return "";
  };
  const numeric = (value: string, units: RegExp) => {
    const n = Number(value.replace(/,/g, "").replace(units, "").trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const width = numeric(
    read(
      "settlement width (km)",
      "diameter (km)",
      "width (km)",
      "settlement diameter (km)",
      "settlement width",
    ),
    /\s*km$/,
  );
  const area = numeric(
    read("built-up area (km²)", "area (km²)", "area (km2)", "settlement area (km²)"),
    /\s*km[²2]$/,
  );
  const pop = read("population");
  const population = parsePopulation(pop);
  const density = numeric(
    read("population density (people/km²)", "population density", "density (people/km²)"),
    /\s*(people\s*)?(\/|per)\s*km[²2]$/,
  );
  const tier = read("settlement tier", "settlement type");
  const diameter = (areaKm2: number) => 2 * Math.sqrt(areaKm2 / Math.PI);
  function size(km: number, source: string) {
    const f = widthKm && widthKm > 0 ? km / widthKm : null;
    return {
      diameterKm: rounded(km),
      source,
      ...(f ? { fraction: rounded(f), ...(pixels ? { pixels: rounded(f * pixels) } : {}) } : {}),
    };
  }
  if (width) return size(width, "recorded width");
  if (area) return size(diameter(area), "recorded area");
  if (population && population > 0 && !pop.startsWith("-"))
    return size(
      diameter(population / (density || 2500)),
      density ? "population and density" : "population at 2,500 people/km²",
    );
  if (population === 0) return null;
  const estimates: [RegExp, number][] = [
    [/\bmetropolis\b/, 20],
    [/\b(city|capital)\b/, 6],
    [/\btown\b/, 2],
    [/\bvillage\b/, 0.7],
    [/\b(hamlet|outpost)\b/, 0.25],
  ];
  const match = estimates.find(([test]) => test.test(tier));
  return match ? size(match[1], "settlement tier") : null;
}
