import {z} from "zod";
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

/** Explicit, editable settlement assumptions. The legacy planner is retained
 * for old requests. A settlement tier does not imply any particular defence,
 * religion, technology, or access to navigable water. */
export const WATER_SETTINGS=["unknown","inland","coastal","river","lake","offshore"] as const;
export const ECONOMIES=["mixed","farming","fishing","trade","craft","industrial"] as const;
export const settlementPlanningInputSchema=z.object({
 population:z.number().int().min(1).max(100000000),
 peoplePerHousehold:z.number().min(1).max(30),
 householdsPerBuilding:z.number().min(1).max(100),
 economy:z.enum(ECONOMIES),water:z.enum(WATER_SETTINGS),
 defences:z.enum(["unknown","none","fortified"]),
});
export type SettlementPlanningInput=z.infer<typeof settlementPlanningInputSchema>;
export type DetailedSettlementPlan=SettlementPlan&{version:2;assumptions:SettlementPlanningInput;households:number;residentialBuildings:number;commercialPremises:[number,number];waterFacilities:string[]};
export function planDetailedSettlement(raw:SettlementPlanningInput):DetailedSettlementPlan{
 const input=settlementPlanningInputSchema.parse(raw),{population,peoplePerHousehold,householdsPerBuilding,economy,water,defences}=input;
 const tier=tierFor(population),households=Math.ceil(population/peoplePerHousehold);
 const residentialBuildings=Math.ceil(households/householdsPerBuilding);
 const factor={mixed:1,farming:.65,fishing:.8,trade:1.7,craft:1.25,industrial:1.45}[economy];
 const commercialPremises:[number,number]=[Math.max(1,Math.round(population*factor/140)),Math.max(1,Math.round(population*factor/65))];
 const buildings=residentialBuildings+Math.round((commercialPremises[0]+commercialPremises[1])/2)+Math.max(1,Math.ceil(population/600));
 const districts={hamlet:1,village:1,town:3,city:6,metropolis:12}[tier];
 const walled=defences==="fortified",gates=walled?Math.max(1,Math.min(8,Math.ceil(districts*.8))):0;
 const features=["housing consistent with the approved household density","connected streets and access tracks","local storage and appropriate water supply","community gathering space"];
 if(population>=500)features.push("market or trading area appropriate to local culture");
 if(economy==="farming")features.push("fields, produce storage and agricultural access");
 if(economy==="craft"||economy==="industrial")features.push("workshops and production facilities suited to the recorded technology");
 if(economy==="trade")features.push("market premises, warehouses and transport access");
 const waterFacilities:string[]=[];
 if(water==="coastal"){
  waterFacilities.push("shore access and slipways where the coast permits");
  if(economy==="fishing"||economy==="trade")waterFacilities.push("small boats, appropriate jetties or docks, repair and storage facilities");
  if(economy==="fishing")waterFacilities.push("fish landing, processing and market space");
  if(economy==="trade"&&population>=5000)waterFacilities.push("harbour or sheltered cargo facilities if geography permits");
 }else if(water==="river"||water==="lake"){
  waterFacilities.push("water access and landing stages where navigable");
  if(economy==="fishing")waterFacilities.push("small fishing boats, boat storage and fish landing");
  if(water==="river")waterFacilities.push("crossings only where recorded or feasible; respect flooding");
 }else if(water==="offshore")waterFacilities.push("offshore position requires author review before drawing terrestrial structures");
 if(walled)features.push("fortifications and "+gates+" suggested access gates");
 return {version:2,assumptions:input,population,tier,households,residentialBuildings,commercialPremises,buildings,districts,walled,gates,coverageShare:{hamlet:.2,village:.35,town:.55,city:.75,metropolis:.85}[tier],features:[...features,...waterFacilities],waterFacilities,summary:"~"+residentialBuildings.toLocaleString("en")+" residential buildings · "+commercialPremises.join("–")+" suggested commercial premises"};
}
export function detailedSettlementPrompt(p:DetailedSettlementPlan){
 const a=p.assumptions;
 return ["REVIEWED SETTLEMENT PLAN (approximate capacity, not a promise of exact building count).",
  "Population "+p.population+"; "+p.households+" households at "+a.peoplePerHousehold+" people per household; approximately "+p.residentialBuildings+" residential buildings at "+a.householdsPerBuilding+" households per building.",
  "Commercial premises estimate "+p.commercialPremises.join("–")+"; "+p.districts+" indicative districts. Economy: "+a.economy+". Water setting: "+a.water+".",
  a.defences==="unknown"?"Defences are unspecified; do not invent city walls.":a.defences==="none"?"No enclosing defensive wall.":"Include reviewed fortifications, about "+p.gates+" access gates.",
  "Features: "+p.features.join("; ")+". Do not introduce a religion, construction technology, species or political institution that contradicts supplied lore. Respect exact placed anchors and available land; if the footprint is insufficient, do not move the coastline or duplicate the settlement."].join("\n");
}

/** Prefill editable assumptions from explicit saved settlement facts. Do not
 * infer fortifications from settlement tier or automatically change lore. */
export function settlementLoreDefaults(properties:unknown){
 const props=Array.isArray(properties)?properties.filter(p=>p&&typeof p.key==="string"&&typeof p.value==="string") as {key:string;value:string}[]:[];
 const read=(key:string)=>{const values=[...new Set(props.filter(p=>p.key.trim().toLowerCase()===key.toLowerCase()).map(p=>p.value.trim()).filter(Boolean))];return values.length===1?values[0]:"";};
 const bounded=(key:string,min:number,max:number,fallback:number)=>{const raw=read(key);const n=Number(raw);return raw&&Number.isFinite(n)&&n>=min&&n<=max?n:fallback;};
 const rawEconomy=read("Economy").toLowerCase();
 const economies=([["farming",/\b(farming|agriculture|agricultural)\b/],["fishing",/\b(fishing|fishery)\b/],["trade",/\b(trade|trading|commerce|merchant)\b/],["craft",/\b(craft|crafts|artisans|craftsmanship)\b/],["industrial",/\b(industrial|industry|manufacturing)\b/]] as const).filter(([,rx])=>rx.test(rawEconomy)).map(([v])=>v);
 const defence=read("Defences").toLowerCase();
 const defences:SettlementPlanningInput["defences"]=/^(none|unwalled|no (enclosing )?(walls|wall|fortifications|defences))\.?$/.test(defence)?"none":/^(fortified|walled|city walls|stone walls|defensive walls|fortifications)\.?$/.test(defence)?"fortified":"unknown";
 return {population:parsePopulation(read("Population")),peoplePerHousehold:bounded("People per household",1,30,5),householdsPerBuilding:bounded("Households per building",1,100,1),economy:(economies.length===1?economies[0]:"mixed") as SettlementPlanningInput["economy"],defences};
}
