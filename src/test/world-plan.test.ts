import { describe, expect, it } from "vitest";
import { makeGeographyVariation, biomeClimateConflicts, biomeRequestRules, loreBiomePrompt, requestedBiomesSchema, makeWorldPlan, planBiomeZones, plannedBiomeAt, worldPlanInputSchema, worldPlanWarnings, type WorldPlanDraft } from "@/lib/ek/world-plan";
import { loreBiome } from "@/lib/ek/climate";

const draft: WorldPlanDraft = { lowlandM: 80, peaks: [{ x: 0.5, y: 0.5, m: 4000, r: 0.1, name: "Summit" }], ridges: [], plateaus: [], rivers: [], lakes: [], biomes: [], notes: "Temperate highlands" };
describe("reviewed world plans", () => {
  it("gives three continents unequal area targets rather than equal-size slots", () => {
    const variation = makeGeographyVariation(3, () => 0.5);
    expect(variation.landShares).toHaveLength(3);
    expect(variation.landShares.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(Math.max(...variation.landShares) / Math.min(...variation.landShares)).toBeGreaterThan(3);
  });
  it("varies composition between generations without losing the requested count", () => {
    const a = makeGeographyVariation(3, () => 0.1);
    const b = makeGeographyVariation(3, () => 0.9);
    expect(a.layoutSeed).not.toBe(b.layoutSeed);
    expect(a.landShares).not.toEqual(b.landShares);
    expect(b.landShares).toHaveLength(3);
    expect(makeGeographyVariation(1).landShares).toEqual([1]);
  });
  it("defaults to automatic biome selection", () => {
    expect(biomeRequestRules([]).automatic).toBe(true);
    expect(biomeRequestRules([]).required).toEqual([]);
  });
  it("treats unticked natural biomes as optional, not forbidden", () => {
    const rules = biomeRequestRules(["desert"]);
    expect(rules.allowOtherNatural).toBe(true);
    expect(rules.required.map((b) => b.id)).toEqual(["desert"]);
  });
  it("accepts explicitly requested fantasy zones alongside natural zones", () => {
    expect(biomeRequestRules(["desert", "feywild"]).required.map((b) => [b.id, b.fantasy])).toEqual([["desert", false], ["feywild", true]]);
    expect(requestedBiomesSchema.safeParse(["unknown"]).success).toBe(false);
  });
  it("persists requested kinds in the reviewed plan and flags omissions", () => {
    const plan = makeWorldPlan(draft, {}, null, ["desert", "feywild"]);
    expect(worldPlanInputSchema.parse(JSON.parse(JSON.stringify(plan))).requestedBiomes).toEqual(["desert", "feywild"]);
    expect(worldPlanWarnings(plan)).toHaveLength(2);
  });
  it("flags tropical ice while allowing explicitly magical climate anomalies", () => {
    const polygon = [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.1 }, { x: 0.2, y: 0.2 }];
    const plan = makeWorldPlan({ ...draft, peaks: [], biomes: [{ kind: "ice", fantasy: false, pts: polygon, reason: "Requested ice" }, { kind: "feywild", fantasy: true, pts: polygon, reason: "Magic" }] }, { north: 25, south: -25 }, null);
    expect(biomeClimateConflicts(plan)).toEqual(["ice"]);
  });
  it("preserves chosen equator and scale with elevation", () => {
    const plan = makeWorldPlan(draft, { north: 90, south: -90 }, 40000);
    expect(plan.latitudes).toEqual({ version: 1, north: 90, south: -90 });
    expect(plan.spanKm).toBe(40000);
    expect(plan.elevation.peaks[0].m).toBe(4000);
    expect(worldPlanInputSchema.parse(JSON.parse(JSON.stringify(plan)))).toEqual(plan);
  });
  it("keeps fantasy separate from natural biome zones", () => {
    const polygon = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    const plan = makeWorldPlan({ ...draft, biomes: [{ kind: "feywild", fantasy: true, pts: polygon, reason: "Authored portal" }, { kind: "desert", fantasy: false, pts: polygon, reason: "Dry interior" }] }, {}, 40000);
    expect(plannedBiomeAt(plan, [0.5, 0.5], false)?.id).toBe("desert");
    expect(plan.biomes[0].kind).toBe("feywild");
  });
  it("never imposes a planned desert on green or mapped farmland", () => {
    const plan = makeWorldPlan({ ...draft, biomes: [{ kind: "desert", fantasy: false, pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], reason: "Arid" }] }, {}, null);
    expect(plannedBiomeAt(plan, [0.5, 0.5], true)).toBeUndefined();
    expect(plannedBiomeAt(plan, [0.5, 0.5], false)?.id).toBe("desert");
  });
  it("flags rivers crossing uphill rather than claiming physical accuracy", () => {
    const plan = makeWorldPlan({ ...draft, rivers: [{ name: "Test river", pts: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }] }] }, {}, null);
    expect(worldPlanWarnings(plan)).toEqual(["Test river crosses rising terrain; review its course."]);
    plan.rivers[0].pts.reverse();
    expect(worldPlanWarnings(plan)).toEqual([]);
  });
});

describe("lore biomes in world plans", () => {
  const square = [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.2 }, { x: 0.6, y: 0.6 }, { x: 0.2, y: 0.6 }];
  const glass = loreBiome({ id: "11111111-2222-4333-8444-555555555555", name: "The Glasswood", summary: "Translucent trees.", properties: [{ key: "Biome kind", value: "Glasswood" }, { key: "Map colour", value: "#88ccdd" }] });
  const rot = loreBiome({ id: "99999999-2222-4333-8444-555555555555", name: "The Rot", summary: "A planar curse spreads here.", properties: [] });
  it("keeps a zone for a biome the catalog does not know, instead of dropping it", () => {
    const plan = makeWorldPlan({ ...draft, peaks: [], biomes: [{ kind: glass.id, fantasy: true, pts: square, reason: "Authored" }, { kind: "made-up", fantasy: false, pts: square, reason: "Invented" }] }, {}, null, [], [glass, rot]);
    expect(plan.biomes.map((b) => [b.kind, b.fantasy])).toEqual([[glass.id, false]]);
    expect(plan.customBiomes).toEqual([glass]);
    expect(worldPlanInputSchema.parse(JSON.parse(JSON.stringify(plan))).customBiomes?.[0]?.color).toBe("#88ccdd");
  });
  it("still drops unknown kinds when the author has no such biome", () => {
    expect(makeWorldPlan({ ...draft, biomes: [{ kind: glass.id, fantasy: false, pts: square, reason: "" }] }, {}, null).biomes).toEqual([]);
  });
  it("colours the climate view with a natural lore biome and leaves anomalies to their own layer", () => {
    const plan = makeWorldPlan({ ...draft, peaks: [], biomes: [{ kind: glass.id, fantasy: false, pts: square, reason: "" }] }, {}, null, [], [glass]);
    expect(plannedBiomeAt(plan, [0.4, 0.4], false)).toMatchObject({ id: glass.id, label: "The Glasswood", color: "#88ccdd" });
    expect(plannedBiomeAt(plan, [0.9, 0.9], false)).toBeUndefined();
    const cursed = makeWorldPlan({ ...draft, peaks: [], biomes: [{ kind: rot.id, fantasy: false, pts: square, reason: "" }] }, {}, null, [], [rot]);
    expect(cursed.biomes[0]?.fantasy).toBe(true);
    expect(plannedBiomeAt(cursed, [0.4, 0.4], false)).toBeUndefined();
  });
  it("offers each planned lore biome as an outline to review, once", () => {
    const plan = makeWorldPlan({ ...draft, peaks: [], biomes: [{ kind: glass.id, fantasy: false, pts: square, reason: "" }, { kind: glass.id, fantasy: false, pts: square, reason: "second" }, { kind: "desert", fantasy: false, pts: square, reason: "" }] }, {}, null, [], [glass]);
    expect(planBiomeZones(plan)).toEqual([{ entryId: glass.entryId, name: "The Glasswood", geometry: [[0.2, 0.2], [0.6, 0.2], [0.6, 0.6], [0.2, 0.6]] }]);
    expect(planBiomeZones(null)).toEqual([]);
  });
  it("tells the planner about lore biomes by their own id and description", () => {
    const text = loreBiomePrompt([glass, rot]);
    expect(text).toContain(`${glass.id} = The Glasswood (Glasswood; natural)`);
    expect(text).toContain("fantasy anomaly");
    expect(loreBiomePrompt([])).toBe("");
    expect(requestedBiomesSchema.safeParse([glass.id]).success).toBe(true);
    expect(biomeRequestRules([glass.id], [glass]).required).toEqual([{ id: glass.id, label: "The Glasswood", fantasy: false }]);
  });
  it("judges a lore biome's climate by the natural biome it resembles", () => {
    const icy = loreBiome({ id: "22222222-2222-4333-8444-555555555555", name: "Whitewaste", properties: [{ key: "Closest natural biome", value: "Ice sheet" }] });
    const plan = makeWorldPlan({ ...draft, peaks: [], biomes: [{ kind: icy.id, fantasy: false, pts: [{ x: 0.4, y: 0.45 }, { x: 0.6, y: 0.45 }, { x: 0.6, y: 0.55 }, { x: 0.4, y: 0.55 }], reason: "" }] }, { north: 90, south: -90 }, null, [], [icy]);
    expect(biomeClimateConflicts(plan)).toEqual([icy.id]);
    expect(worldPlanWarnings(plan)[0]).toContain("Whitewaste is unusual");
  });
});
