import { describe, it, expect } from "vitest";
import { carveGorge, followDownhill, profileRiver } from "@/lib/ek/sculpt-river";
import { addWaterFeature, hydrologySchema, seedHydrology } from "@/lib/ek/hydrology";
import type { Pt } from "@/lib/ek/geometry";

const p = (x: number, y: number, w = 10, h = 5): Pt => [(x + 0.5) / w, (y + 0.5) / h];
const row: Pt[] = [p(0, 2), p(9, 2)];
const land = new Uint8Array(50).fill(1);
const heights = (values: number[]) => Float32Array.from(land, (_, i) => values[i % 10]);
const water = seedHydrology("p/map/v1.webp", null);
const stream = heights([75, 70, 65, 60, 55, 50, 45, 40, 35, 30]);
const crag = heights([330, 329, 328, 95, 93, 92, 90, 88, 86, 85]);
const sea = land.map((_, i) => Number(i % 10 < 9));
describe("River profiles", () => {
  it("samples the whole course between vertices and finds abrupt drops at local scales", () => {
    const profile = profileRiver(crag, sea, 10, 5, row, 1);
    expect(profile.ascentM).toBe(0);
    expect(profile.falls).toEqual([{ point: [0.3, 0.5], dropM: 233 }]);
    expect(profileRiver(crag, sea, 10, 5, [...row].reverse(), 1)).toMatchObject({
      ascentM: 244,
      falls: [],
    });
  });
  it("never marks water cells or consistent steep slopes as waterfalls", () => {
    const shore = land.map((_, i) => Number(i % 10 < 3));
    expect(profileRiver(crag, shore, 10, 5, row, 1).falls).toEqual([]);
    const slope = heights([900, 800, 700, 600, 500, 400, 300, 200, 100, 0]);
    expect(profileRiver(slope, land, 10, 5, row, 1).falls).toEqual([]);
  });
  it.each([null, 0, 1000, Number.POSITIVE_INFINITY])(
    "skips uncertain or continental slopes at %s km",
    (km) => {
      expect(profileRiver(crag, sea, 10, 5, row, km).falls).toEqual([]);
    },
  );
  it("includes hidden uphill climbs even if the mouth is lower than the source", () => {
    const hill = heights([200, 90, 212, 900, 110, 90, 125, 120, 15, 0]);
    expect(profileRiver(hill, sea, 10, 5, row, 1).ascentM).toBe(845);
  });
});
describe("Author-approved gorge", () => {
  it("cuts a descending bed through a ridge with soft banks, no raising and no change to the source", () => {
    const hill = heights([200, 90, 212, 900, 110, 90, 125, 120, 15, 0]);
    const original = hill.slice();
    const after = carveGorge(hill, sea, 10, 5, row, 2);
    expect(after).not.toBe(hill);
    expect(hill).toEqual(original);
    expect(after.every((m, i) => m >= 0 && m <= hill[i])).toBe(true);
    expect(after[23]).toBeLessThan(90);
    expect(after[13]).toBeGreaterThan(after[23]);
    expect(after[13]).toBeLessThan(hill[13]);
    expect(after[3]).toBe(hill[3]);
    expect(profileRiver(after, sea, 10, 5, row, 1).ascentM).toBe(0);
  });
  it("stops at the first water body and never bleeds banks onto an adjacent island", () => {
    const coast = land.map((_, i) => Number(i % 10 !== 5));
    const after = carveGorge(stream, coast, 10, 5, row, 8);
    expect(after[24]).toBeLessThan(stream[24]);
    expect(after.every((v, i) => i % 10 < 5 || v === stream[i])).toBe(true);
  });
  it("respects reversed courses, corners at exact grid boundaries and doubled back cells", () => {
    for (const points of [
      [...row].reverse(),
      [
        [0, 0],
        [1, 1],
        [0, 0.5],
        [1, 0.25],
      ] as Pt[],
      [p(0, 2), p(6, 2), p(4, 2), p(8, 2)],
    ]) {
      const after = carveGorge(stream, land, 10, 5, points, 1);
      expect(profileRiver(after, land, 10, 5, points, 1).ascentM).toBe(0);
    }
  });
  it("rejects invalid coordinates, shapes, grids or radii without mutating heights", () => {
    expect(() => carveGorge(stream, sea, 10, 5, row, NaN)).toThrow();
    expect(() =>
      carveGorge(
        stream,
        sea,
        10,
        5,
        [
          [0, 0],
          [1.1, 0.5],
        ],
        2,
      ),
    ).toThrow();
    expect(() =>
      carveGorge(
        stream,
        sea,
        10,
        5,
        [
          [0, 0],
          [NaN, 0.5],
        ],
        2,
      ),
    ).toThrow();
    expect(() => carveGorge(stream, sea, 10, 5, [p(2, 2), p(2, 2)], 2)).toThrow();
    expect(() => carveGorge(stream, sea, 10, 5, [...row].reverse(), 2)).toThrow();
    expect(() => profileRiver(stream, sea, 9, 5, row, 1)).toThrow();
    const invalid = stream.slice();
    invalid[0] = NaN;
    expect(() => profileRiver(invalid, sea, 10, 5, row, 1)).toThrow();
  });
});
describe("Follow downhill", () => {
  it("follows the steepest descent to water and retains the exact chosen source", () => {
    const point: Pt = [0.21, 0.51];
    const route = followDownhill(stream, sea, 10, 5, point, water);
    expect(route.outlet).toBe("water");
    expect(route.points[0]).toEqual(point);
    expect(route.points.at(-1)).toEqual(p(9, 2));
    expect(profileRiver(stream, sea, 10, 5, route.points, 1).ascentM).toBe(0);
    expect(
      hydrologySchema.safeParse(addWaterFeature(water, "river", route.points).model).success,
    ).toBe(true);
  });
  it("traces a flat terrace to an outlet without wrapping the map", () => {
    const flat = new Float32Array(50).fill(67);
    const route = followDownhill(flat, sea, 10, 5, p(0, 2), water);
    expect(route.outlet).toBe("water");
    expect(route.points.at(-1)).toEqual(p(9, 2));
    expect(() => followDownhill(flat, land, 10, 5, p(0, 2), water)).toThrow(/outlet/);
  });
  it("stops at a closed basin and never silently cuts through its ridge", () => {
    const basin = heights([180, 120, 90, 40, 60, 130, 10, 8, 4, 0]);
    const route = followDownhill(basin, sea, 10, 5, p(1, 2), water);
    expect(route.outlet).toBe("sink");
    expect(route.points.at(-1)).toEqual(p(3, 2));
    expect(() => followDownhill(basin, sea, 10, 5, p(3, 2), water)).toThrow(/higher source/);
    expect(basin[25]).toBe(130);
  });
  it("stops at a lake or joins a draft river before reaching the coast", () => {
    const lake = addWaterFeature(water, "lake", [
      [0.4, 0.25],
      [0.65, 0.25],
      [0.65, 0.8],
      [0.4, 0.8],
    ]).model;
    expect(followDownhill(stream, sea, 10, 5, p(1, 2), lake).outlet).toBe("lake");
    expect(() => followDownhill(stream, sea, 10, 5, p(4, 2), lake)).toThrow(/land/);
    const other = addWaterFeature(water, "river", [
      [0.65, 0.1],
      [0.65, 0.9],
    ]).model;
    const route = followDownhill(stream, sea, 10, 5, p(1, 2), other);
    expect(route.outlet).toBe("confluence");
    expect(route.points.at(-1)?.[0]).toBeCloseTo(0.65);
    expect(() => followDownhill(stream, sea, 10, 5, p(6, 2), other)).toThrow(/already touches/);
    expect(other.rivers.length).toBe(1);
  });
  it("does not create routes from the sea or beyond the image", () => {
    expect(() => followDownhill(stream, sea, 10, 5, p(9, 2), water)).toThrow(/land/);
    expect(() => followDownhill(stream, sea, 10, 5, [-0.05, 0.5], water)).toThrow(/inside/);
  });
});
