import { parsePopulation } from "./settlement";

// Nominal widths are display estimates only. Never persist them as world measurements.
const nominalWidths: Record<string, number> = {
  world: 40000,
  continent: 4000,
  kingdom: 800,
  region: 150,
  province: 80,
  settlement: 3,
  district: 1,
  building: 0.1,
};

export function scaleWidthKm(scale: string, widthKm?: number | null) {
  return widthKm && Number.isFinite(widthKm) && widthKm > 0
    ? widthKm
    : Object.hasOwn(nominalWidths, scale)
      ? nominalWidths[scale]
      : null;
}

export function mapDetailLevel(scale: string, widthKm?: number | null) {
  const width = scaleWidthKm(scale, widthKm);
  if (scale === "world" || scale === "continent" || (width && width >= 1000)) return "wide";
  if (width && width > 35) return "regional";
  return "local";
}

const rounded = (n: number) => Number(n.toPrecision(4));

export function mapScalePrompt(scale: string, widthKm?: number | null, pixels?: number) {
  const width = scaleWidthKm(scale, widthKm);
  const level = mapDetailLevel(scale, widthKm);
  return [
    "Map scale " + scale + ".",
    width &&
      "Full map width " +
        (widthKm ? "" : "approximately ") +
        rounded(width) +
        " km" +
        (pixels ? " at " + rounded(width / pixels) + " km per pixel." : "."),
    "Only explicitly placed settlement records may appear. Never invent settlements from names, scenery, other lore or reference textures. Never enlarge a footprint for visibility. Omit anything smaller than one pixel.",
    level === "wide"
      ? "Continental view. Resolve mountain ranges, basins and forest belts. Even a major placed city is at most a faint tonal patch within its recorded footprint. No individual buildings, city blocks, streets, roofs or town icons."
      : level === "regional"
        ? "Regional view. Show eligible settlements as subtle compact patches at their recorded diameters. No individual buildings, roofs or street grids."
        : "Local view. Only resolve features large enough to be visible at this ground resolution. Clip at the frame instead of shrinking a larger site to fit.",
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
