import { describe, expect, it } from "vitest";
import { planetPrompt, markFertile, greennessOf, applyBiome, applyBiomeProfile, autoBiomeColor, biomeProfileGaps, catalogBiome, latitudeRows, loreBiome, biomeColorOf, classifyBiome, cleanLatitudes, equatorY, latAt, simulate, temperatureC, windAt } from "@/lib/ek/climate";

describe("climate", () => {
  it("covers both polar edges and southern climate belts on whole-world maps", () => {
    const lat = cleanLatitudes({ north: 90, south: -90 });
    expect(latAt(lat, 0)).toBe(90);
    expect(latAt(lat, 1)).toBe(-90);
    expect(temperatureC(latAt(lat, 0), 0)).toBeCloseTo(-25);
    expect(temperatureC(latAt(lat, 1), 0)).toBeCloseTo(-25);
  });
  it("places the equator from the map's latitudes", () => {
    expect(equatorY(cleanLatitudes({ north: 90, south: -90 }))).toBe(0.5);
    expect(equatorY(cleanLatitudes({ north: 65, south: 25 }))).toBeNull();
    expect(latAt(cleanLatitudes({ north: 60, south: 20 }), 0.5)).toBe(40);
  });
  it("is hottest at the equator and cools with altitude", () => {
    expect(temperatureC(0, 0)).toBeGreaterThan(temperatureC(45, 0));
    expect(temperatureC(45, 0)).toBeGreaterThan(temperatureC(85, 0));
    expect(temperatureC(0, 0) - temperatureC(0, 2000)).toBeCloseTo(13, 5);
  });
  it("uses trade winds, westerlies and polar easterlies", () => {
    expect(windAt(10).dx).toBe(-1); expect(windAt(45).dx).toBe(1); expect(windAt(-70).dx).toBe(-1);
  });
  it("classifies Whittaker biomes", () => {
    expect(classifyBiome(26, 2500).id).toBe("tropical-forest");
    expect(classifyBiome(25, 150).id).toBe("desert");
    expect(classifyBiome(-20, 300).id).toBe("ice");
    expect(classifyBiome(10, 900).id).toBe("temperate-forest");
  });
  it("casts a rain shadow behind mountains", () => {
    const gw = 30, gh = 30; const mask = new Uint8Array(gw * gh).fill(1); const hf = new Float32Array(gw * gh).fill(100);
    for (let j = 0; j < gh; j++) { mask[j * gw] = 0; for (let i = 8; i < 12; i++) hf[j * gw + i] = 3000; }
    const { rain } = simulate(hf, mask, gw, gh, cleanLatitudes({ north: 46, south: 44 }), 30); // westerlies blow east
    const r = 15 * gw; expect(rain[r + 5]).toBeGreaterThan(rain[r + 16] * 2);
  });
  it("never calls painted green farmland a desert", () => {
    const gw = 4, gh = 1; const mask = new Uint8Array(gw).fill(1); const hf = new Float32Array(gw);
    const lat = cleanLatitudes({ north: 26, south: 24 });
    const green = greennessOf(new Uint8ClampedArray([70, 140, 60, 255, 70, 140, 60, 255, 210, 180, 120, 255, 210, 180, 120, 255]), 4);
    const { temp, rain } = simulate(hf, mask, gw, gh, lat, 400, green);
    expect(classifyBiome(temp[0], rain[0]).id).not.toBe("desert");
    expect(green[2]).toBe(0);
  });
  it("mapped farmland areas are never desert", () => {
    const gw = 10, gh = 10; const mask = new Uint8Array(100).fill(1);
    const green = markFertile(null, [{ kind: "area", geometry: [[0, 0], [1, 0], [1, 1], [0, 1]] }], gw, gh);
    const { temp, rain } = simulate(new Float32Array(100), mask, gw, gh, cleanLatitudes({ north: 27, south: 24 }), 400, green);
    expect(classifyBiome(temp[55], rain[55]).id).not.toBe("desert");
  });
  it("tells the map maker where the equator, deserts and ice go at true scale", () => {
    const t = planetPrompt(cleanLatitudes({ north: 90, south: -90 }), 40000, true);
    expect(t).toContain("equator runs straight across, 50% down");
    expect(t).toContain("36% down from the top: around here (15°–35°) lie the great hot deserts");
    expect(t).toContain("ice caps");
    expect(t).toContain("no individual trees");
    expect(planetPrompt(cleanLatitudes({ north: 65, south: 25 }), null, false)).toContain("does not reach the equator");
  });
  it("fantasy biomes fill only empty traits", () => {
    const ps = applyBiome([{ key: "Hazards", value: "Wolves" }, { key: "Origin", value: "" }], "ashlands");
    expect(ps.find((p) => p.key === "Hazards")!.value).toBe("Wolves");
    expect(ps.find((p) => p.key === "Origin")!.value).toBe("Volcanic or fire curse");
    expect(biomeColorOf(ps)).toBe("#8a5a4a");
  });
  it("tells Spark which latitude each grid row sits at", () => {
    const t = latitudeRows(cleanLatitudes({ north: 90, south: -90 }), 10);
    expect(t).toContain("top edge is 90°N");
    expect(t).toContain("row 1 lies near 81°N");
    expect(t).toContain("row 10 near 81°S");
    expect(t).toContain("equator crosses row 6");
    expect(latitudeRows(cleanLatitudes({ north: 65, south: 25 }), 10)).toContain("does not reach the equator");
  });
});

describe("biomes written in lore", () => {
  const glass = { id: "11111111-2222-4333-8444-555555555555", name: "The Glasswood", summary: "A forest of translucent trees that ring in the wind.", properties: [{ key: "Biome kind", value: "Glasswood" }, { key: "Climate", value: "Cool, brittle air" }] };
  it("always gives an unknown kind a steady map colour", () => {
    const colour = biomeColorOf(glass.properties);
    expect(colour).toMatch(/^#[0-9a-f]{6}$/);
    expect(biomeColorOf(glass.properties)).toBe(colour);
    expect(autoBiomeColor("Glasswood")).toBe(colour);
    expect(autoBiomeColor("Saltmire")).not.toBe(colour);
    expect(biomeColorOf([{ key: "Climate", value: "Mild" }])).toBeUndefined();
  });
  it("uses the author's own map colour before the catalog", () => {
    expect(biomeColorOf([{ key: "Biome kind", value: "Desert" }])).toBe("#d9bb7e");
    expect(biomeColorOf([{ key: "Biome kind", value: "Desert" }, { key: "Map colour", value: "#AA3366" }])).toBe("#aa3366");
    expect(biomeColorOf([{ key: "Biome kind", value: "Desert" }, { key: "Map colour", value: "red" }])).toBe("#d9bb7e");
  });
  it("describes a lore biome for map planning from the entry itself", () => {
    const b = loreBiome(glass);
    expect(b).toMatchObject({ id: `lore:${glass.id}`, entryId: glass.id, name: "The Glasswood", kind: "Glasswood", fantasy: false });
    expect(b.look).toContain("translucent trees");
    expect(b.look).toContain("Climate: Cool, brittle air");
    expect(b.analogue).toBeUndefined();
  });
  it("lets lore decide whether a biome is an anomaly", () => {
    expect(loreBiome({ ...glass, summary: "Grown by a planar curse." }).fantasy).toBe(true);
    expect(loreBiome({ ...glass, summary: "Grown by a planar curse.", properties: [...glass.properties, { key: "Biome nature", value: "Natural" }] }).fantasy).toBe(false);
    expect(loreBiome({ ...glass, properties: [...glass.properties, { key: "Biome nature", value: "Fantasy anomaly" }, { key: "Closest natural biome", value: "Temperate forest" }] })).toMatchObject({ fantasy: true, analogue: "temperate-forest" });
    expect(loreBiome({ id: glass.id, name: "The Dry Sea", properties: [{ key: "Biome kind", value: "Desert" }] })).toMatchObject({ kind: "Desert", fantasy: false, analogue: "desert", color: "#d9bb7e" });
    expect(loreBiome({ id: glass.id, name: "Emberfall", properties: [] }).kind).toBe("Emberfall");
    expect(catalogBiome("Fey glade")).toMatchObject({ id: "feywild", fantasy: true });
  });
  it("applies a reviewed Spark profile to empty facts only", () => {
    const profile = { kind: "Crystal forest", nature: "Fantasy anomaly" as const, color: "#88ccdd", analogue: "Temperate forest", climate: "Mild", origin: "A fallen star", hazards: "Shards", resources: "Glass sap", travel: "Padded boots" };
    expect(biomeProfileGaps(glass.properties, profile).map((g) => g.key)).toEqual(["Biome nature", "Map colour", "Closest natural biome", "Origin", "Hazards", "Resources", "Travel needs"]);
    const out = applyBiomeProfile(glass.properties, profile);
    expect(out.find((p) => p.key === "Biome kind")!.value).toBe("Glasswood");
    expect(out.find((p) => p.key === "Climate")!.value).toBe("Cool, brittle air");
    expect(out.find((p) => p.key === "Map colour")!.value).toBe("#88ccdd");
    expect(biomeProfileGaps(out, profile)).toEqual([]);
    expect(applyBiomeProfile([{ key: "Hazards", value: "" }], profile).find((p) => p.key === "Hazards")!.value).toBe("Shards");
  });
});
