import {settlementLoreDefaults} from "@/lib/ek/settlement";
import { describe, expect, it } from "vitest";
import { parsePopulation, planSettlement, tierFor,planDetailedSettlement,detailedSettlementPrompt } from "@/lib/ek/settlement";

describe("settlement tiers follow the population bands", () => {
  it("under 500 is a hamlet", () => { expect(tierFor(499)).toBe("hamlet"); });
  it("500 to 4,999 is a village", () => { expect(tierFor(500)).toBe("village"); expect(tierFor(4999)).toBe("village"); });
  it("5,000 to 24,999 is a walled town", () => { expect(tierFor(5000)).toBe("town"); expect(planSettlement({ population: 8400 }).walled).toBe(true); });
  it("25,000 to 99,999 is a city", () => { expect(tierFor(25000)).toBe("city"); expect(tierFor(99999)).toBe("city"); });
  it("100,000 and over is a metropolis", () => { expect(tierFor(100000)).toBe("metropolis"); });
});

describe("building count houses the population", () => {
  it("8,400 people need about 1,680 buildings", () => { expect(planSettlement({ population: 8400 }).buildings).toBe(1680); });
  it("bigger towns cover more of the map", () => {
    expect(planSettlement({ population: 200 }).coverageShare).toBeLessThan(planSettlement({ population: 50000 }).coverageShare);
  });
  it("waterside towns get docks", () => { expect(planSettlement({ population: 8400, terrain: "river crossing" }).features.join(" ")).toMatch(/docks/); });
});

describe("parsePopulation", () => {
  it("reads common formats", () => {
    expect(parsePopulation("8,400")).toBe(8400);
    expect(parsePopulation("about 12k")).toBe(12000);
    expect(parsePopulation("1.2 million")).toBe(1200000);
    expect(parsePopulation("unknown")).toBeNull();
  });
});

describe("reviewed settlement planning",()=>{
 const base={population:2400,peoplePerHousehold:5,householdsPerBuilding:1,economy:"fishing" as const,water:"coastal" as const,defences:"unknown" as const};
 it("estimates housing and commercial capacity without inventing walls",()=>{const plan=planDetailedSettlement(base);expect(plan.households).toBe(480);expect(plan.residentialBuildings).toBe(480);expect(plan.walled).toBe(false);expect(plan.waterFacilities.join(" ")).toMatch(/boats/);expect(detailedSettlementPrompt(plan)).toMatch(/unspecified/);});
 it("responds to density, economy and actual water access",()=>{const coastal=planDetailedSettlement(base),inland=planDetailedSettlement({...base,water:"inland",householdsPerBuilding:2,economy:"farming"});expect(inland.residentialBuildings).toBe(240);expect(inland.waterFacilities).toEqual([]);expect(coastal.commercialPremises[1]).toBeGreaterThan(inland.commercialPremises[1]);});
});

it("prefills explicit planning facts without inventing fortifications or changing lore",()=>{const p=[{key:"Population",value:"2400"},{key:"Economy",value:"Fishing"},{key:"People per household",value:"4"},{key:"Defences",value:"No walls"}];expect(settlementLoreDefaults(p)).toEqual({population:2400,peoplePerHousehold:4,householdsPerBuilding:1,economy:"fishing",defences:"none"});expect(settlementLoreDefaults([{key:"Settlement tier",value:"city"}]).defences).toBe("unknown");expect(settlementLoreDefaults([{key:"Economy",value:"Farming and fishing"}]).economy).toBe("mixed");});
