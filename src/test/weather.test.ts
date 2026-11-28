import { describe, expect, it } from "vitest";
import { cellPosition, cloudPosition, makeCells, makeClouds, seedOf, skyMix, skyRegions, spanForScale, visibleKm, weatherFromFacts, weatherFromLatitude } from "@/lib/ek/weather";
import { cleanLatitudes } from "@/lib/ek/climate";
import type { Pt } from "@/lib/ek/geometry";

const sq = (x: number, y: number, s: number): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const globe = cleanLatitudes({ north: 90, south: -90 });

describe("regional weather from lore", () => {
  it("reads catalog biomes without guessing", () => {
    expect(weatherFromFacts({ kind: "Tundra" })?.kind).toBe("snow");
    expect(weatherFromFacts({ kind: "tropical-forest" })?.kind).toBe("rain");
    expect(weatherFromFacts({ kind: "Ashlands" })?.kind).toBe("ash");
    expect(weatherFromFacts({ kind: "Shadow mire" })?.kind).toBe("fog");
    expect(weatherFromFacts({ kind: "Grassland" })).toBeNull();
  });
  it("gives a lore-written biome the weather its traits describe", () => {
    expect(weatherFromFacts({ kind: "Glasswind barrens", climate: "Scouring dust and sandstorms" })?.kind).toBe("sand");
    expect(weatherFromFacts({ kind: "Thunderhead reach", climate: "Endless storm fronts" })?.kind).toBe("storm");
    expect(weatherFromFacts({ kind: "Weeping fens", climate: "Constant mist" })?.kind).toBe("fog");
    expect(weatherFromFacts({ kind: "Emberfall", hazards: "Falling cinders" })?.kind).toBe("ash");
    expect(weatherFromFacts({ kind: "Sunken gardens", analogue: "Tropical rainforest" })?.kind).toBe("rain");
    expect(weatherFromFacts({ kind: "Quiet downs" })).toBeNull();
  });
  it("does not treat a place name as a forecast unless it is given as one", () => {
    expect(weatherFromFacts({ climate: "" })).toBeNull();
    expect(weatherFromFacts({ name: "Frostmere" })?.kind).toBe("snow");
  });
  it("snows at the poles, rains at the equator and leaves the dry belts clear", () => {
    expect(weatherFromLatitude(85)?.kind).toBe("snow");
    expect(weatherFromLatitude(-80)?.kind).toBe("snow");
    expect(weatherFromLatitude(2)?.kind).toBe("rain");
    expect(weatherFromLatitude(28)).toBeNull();
  });
  it("adds latitude bands only when latitudes are set, beneath authored regions", () => {
    const areas = [{ id: "ash", geometry: sq(0.4, 0.4, 0.1), facts: { kind: "Ashlands" } }, { id: "plain", geometry: sq(0.1, 0.4, 0.1), facts: { kind: "Grassland" } }, { id: "none", geometry: sq(0.7, 0.4, 0.1), facts: null }];
    expect(skyRegions(areas, null)).toMatchObject([{ id: "ash", kind: "ash" }]);
    const withBands = skyRegions(areas, globe);
    expect(withBands[withBands.length - 1]).toMatchObject({ id: "ash" });
    const bands = withBands.filter((r) => r.id.startsWith("band"));
    expect(bands[0]).toMatchObject({ kind: "snow" });
    expect(bands[0]!.polygon[0]).toEqual([0, 0]);
    expect(bands[bands.length - 1]!.polygon[2]).toEqual([1, 1]);
    expect(bands.some((b) => b.kind === "rain" && b.polygon[0]![1] < 0.5 && b.polygon[2]![1] > 0.5)).toBe(true);
    expect(bands.every((b) => b.intensity < 0.6)).toBe(true);
  });
});

describe("sky by scale", () => {
  it("shows weather systems from orbit, clouds over a country and birds over a valley", () => {
    expect(skyMix(20000)).toMatchObject({ systems: 1, cumulus: 0, birds: 0 });
    const country = skyMix(800);
    expect(country.cumulus).toBe(1); expect(country.systems).toBe(0); expect(country.birds).toBeLessThan(0.2);
    const valley = skyMix(40);
    expect(valley.birds).toBe(1); expect(valley.systems).toBe(0); expect(valley.streaks).toBe(1);
    expect(skyMix(0.2)).toEqual({ systems: 0, cumulus: 0, birds: 0, streaks: 0 });
  });
  it("works out how much world is in view", () => {
    expect(visibleKm(20000, 2000, 0.5, 1000)).toBe(20000);
    expect(visibleKm(20000, 2000, 2, 1000)).toBe(5000);
    expect(spanForScale("world")).toBe(20000);
    expect(spanForScale("settlement")).toBe(8);
    expect(spanForScale(null)).toBe(3000);
    expect(spanForScale("unknown")).toBe(3000);
  });
});

describe("sky motion", () => {
  it("lays out the same sky for the same map", () => {
    expect(makeClouds(seedOf("map-a"), 6, [0.1, 0.2], [200, 400])).toEqual(makeClouds(seedOf("map-a"), 6, [0.1, 0.2], [200, 400]));
    expect(makeClouds(seedOf("map-a"), 6, [0.1, 0.2], [200, 400])).not.toEqual(makeClouds(seedOf("map-b"), 6, [0.1, 0.2], [200, 400]));
  });
  it("drifts clouds with the prevailing wind and wraps them round the map", () => {
    const trade = { x: 0.5, y: 0.5, size: 0.1, speed: 0.01, sprite: 0, stretch: 0.7, alpha: 1 };
    const westerly = { ...trade, y: 0.25 };
    expect(cloudPosition(trade, 10, globe)[0]).toBeLessThan(cloudPosition(trade, 0, globe)[0]);
    expect(cloudPosition(westerly, 10, globe)[0]).toBeGreaterThan(cloudPosition(westerly, 0, globe)[0]);
    expect(cloudPosition(trade, 10, null)[0]).toBeGreaterThan(cloudPosition(trade, 0, null)[0]);
    for (const t of [0, 77, 500, 5000]) { const [x] = cloudPosition(trade, t, null); expect(x).toBeGreaterThanOrEqual(-0.1); expect(x).toBeLessThanOrEqual(1.1); }
  });
  it("keeps showers inside their region's box", () => {
    const region = { id: "r", polygon: sq(0.2, 0.3, 0.2), kind: "rain" as const, intensity: 0.6 };
    const cells = makeCells([region], 7);
    expect(cells.length).toBeGreaterThan(0);
    for (const c of cells) for (const t of [0, 40, 400]) {
      const [x, y] = cellPosition(c, region, t, null);
      expect(x).toBeGreaterThanOrEqual(0.2 - c.r - 1e-9); expect(x).toBeLessThanOrEqual(0.4 + c.r + 1e-9);
      expect(y).toBeGreaterThanOrEqual(0.3); expect(y).toBeLessThanOrEqual(0.5);
    }
  });
});
