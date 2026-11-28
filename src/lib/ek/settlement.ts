// Turns a settlement's lore into concrete, population-plausible layout rules for map generation.
export type SettlementTier = "hamlet" | "village" | "town" | "city" | "metropolis";
export interface SettlementPlan {
  population: number; tier: SettlementTier; buildings: number; districts: number;
  walled: boolean; gates: number; features: string[]; coverageShare: number; summary: string;
}

const PEOPLE_PER_BUILDING = 5;

export function tierFor(pop: number): SettlementTier {
  if (pop < 500) return "hamlet";
  if (pop < 5000) return "village";
  if (pop < 25000) return "town";
  if (pop < 100000) return "city";
  return "metropolis";
}

/** Parse "8,400", "about 12k", "1.2 million" etc. Returns null when no number is present. */
export function parsePopulation(v: string | null | undefined): number | null {
  if (!v) return null;
  const m = v.toLowerCase().replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(k|thousand|m|million)?/);
  if (!m) return null;
  const n = parseFloat(m[1]) * (m[2] === "k" || m[2] === "thousand" ? 1e3 : m[2] === "m" || m[2] === "million" ? 1e6 : 1);
  return Math.round(n);
}

export function planSettlement(input: { population: number; terrain?: string; type?: string }): SettlementPlan {
  const population = Math.max(1, Math.round(input.population));
  const tier = tierFor(population);
  const t = `${input.terrain ?? ""} ${input.type ?? ""}`.toLowerCase();
  const water = /river|coast|harbou?r|port|lake|sea|bay/.test(t);
  const buildings = Math.max(4, Math.round(population / PEOPLE_PER_BUILDING));
  const base = {
    hamlet: { districts: 1, walled: false, gates: 0, share: 0.2, f: ["a dozen scattered cottages", "surrounding fields and paddocks", "a single track"] },
    village: { districts: 1, walled: false, gates: 0, share: 0.35, f: ["one market green", "a few winding streets", "a small temple or chapel", "farmland around the edges"] },
    town: { districts: 3, walled: true, gates: 2, share: 0.55, f: ["a stone curtain wall", "a keep or citadel", "a central market square", "temple", "workshops quarter"] },
    city: { districts: 6, walled: true, gates: 4, share: 0.75, f: ["fortified walls with towers", "several distinct districts", "grand temple", "multiple market squares", "outer suburbs beyond the walls"] },
    metropolis: { districts: 12, walled: true, gates: 8, share: 0.95, f: ["dense urban core", "concentric ring walls", "palace complex", "many districts", "sprawling suburbs to the frame edges"] },
  }[tier];
  const features = [...base.f];
  if (water && tier !== "hamlet") features.push(tier === "village" ? "a small jetty" : "docks and a harbour or river quarter with bridges");
  const summary = `~${buildings.toLocaleString("en")} buildings · ${base.districts} district${base.districts > 1 ? "s" : ""}${base.walled ? ` · walled, ${base.gates} gates` : " · unwalled"}${water ? " · waterside" : ""}`;
  return { population, tier, buildings, districts: base.districts, walled: base.walled, gates: base.gates, features, coverageShare: base.share, summary };
}

export function settlementPrompt(p: SettlementPlan): string {
  return [
    `SETTLEMENT LAYOUT RULES — a ${p.tier} housing about ${p.population.toLocaleString("en")} people.`,
    `Draw approximately ${p.buildings.toLocaleString("en")} individual buildings (do not exceed or fall far short); density must look able to house that many people.`,
    `The built-up area fills about ${Math.round(p.coverageShare * 100)}% of the image; the rest is surrounding land appropriate to the terrain.`,
    `${p.districts} recognisable district${p.districts > 1 ? "s" : ""}. ${p.walled ? `Enclosed by walls with ${p.gates} gates.` : "No city walls."}`,
    `Include: ${p.features.join("; ")}.`,
  ].join("\n");
}
