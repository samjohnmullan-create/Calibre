// @vitest-environment node
import { describe, expect, it } from "vitest";
import { measureMask } from "@/lib/ek/atlas-mask-measure";
import { maskEllipse, type WorldMask, type WorldMaskCoast, type WorldMaskType } from "@/lib/ek/atlas-world-masks";
import type { Pt } from "@/lib/ek/geometry";

function rect(l: number, t: number, r: number, b: number): Pt[] {
  return [[l, t], [r, t], [r, b], [l, b]];
}
const land: WorldMaskCoast = { landmasses: [rect(0, 0, 1, 1)], lakes: [] };
const coast: WorldMaskCoast = {
  landmasses: [rect(0, 0, .5, 1), rect(.05, .05, .45, .95)],
  lakes: [{ name: "Lake", pts: rect(.1, .25, .2, .75) }],
  rivers: [{ name: "River", pts: [[.4, 0], [.4, 1]], width: .1 }],
};
const mask = (type: WorldMaskType, geometry = rect(0, 0, 1, 1), brush?: number): WorldMask => ({
  id: "stroke", name: type, loreId: null, layerId: null, sort: 1, geometry,
  meta: { version: 1, type, mode: brush ? "brush" : "area", width: brush ?? .04, strength: 100, feather: 40 },
});

describe("flat map mask measurements", () => {
  it("does not guess when map width or required surface data is missing", () => {
    const m = mask("forest");
    for (const span of [null, undefined, 0, -1, NaN, Infinity]) expect(measureMask(m, land, 1000, 500, span)).toBeNull();
    expect(measureMask(m, land, 0, 500, 500)).toBeNull();
    expect(measureMask(m, null, 1000, 500, 500)).toBeNull();
    expect(measureMask(mask("reef"), land, 1000, 500, 500)).toBeNull();
    expect(measureMask(mask("eternal-storm"), null, 1000, 500, 500))
      .toEqual({ widthKm: 500, heightKm: 250, areaKm2: 125000 });
  });

  it("counts inland water as neither forest nor ocean and unions overlapping continents", () => {
    expect(measureMask(mask("forest"), coast, 2000, 1000, 2000))
      .toEqual({ widthKm: 1000, heightKm: 1000, areaKm2: 800000 });
    expect(measureMask(mask("reef"), coast, 2000, 1000, 2000))
      .toEqual({ widthKm: 1000, heightKm: 1000, areaKm2: 1000000 });
  });

  it("measures a retraced round brush only once with its diameter based on the shorter side", () => {
    const m = mask("highland", [[.2, .5], [.8, .5], [.2, .5]], .1);
    const size = measureMask(m, land, 2000, 1000, 200)!;
    expect(size.widthKm).toBeCloseTo(130);
    expect(size.heightKm).toBeCloseTo(10);
    expect(size.areaKm2 / (120 * 10 + Math.PI * 5 ** 2)).toBeCloseTo(1, 3);
    expect(measureMask(m, land, 4000, 2000, 200)).toEqual(size);
    const portrait = measureMask(m, land, 500, 1000, 200)!;
    expect(portrait.heightKm).toBeCloseTo(20);
  });

  it("measures only the brush footprint inside the map and the permitted shore", () => {
    const m = mask("coastal-sand", [[0, .1], [.9, .1]], .1);
    const c: WorldMaskCoast = { landmasses: [rect(0, 0, .5, 1)], lakes: [] };
    const size = measureMask(m, c, 2000, 1000, 200)!;
    expect(size.widthKm).toBeCloseTo(100);
    expect(size.heightKm).toBeCloseTo(10);
    expect(size.areaKm2).toBeCloseTo(1000);
  });

  it("resolves a tiny tap and a diagonal stroke across the world", () => {
    const tap = mask("mountains", maskEllipse([.5, .5], .002, 2000, 1000));
    const size = measureMask(tap, land, 2000, 1000, 2000)!;
    expect(size.widthKm).toBeCloseTo(2);
    expect(size.heightKm).toBeCloseTo(2);
    expect(size.areaKm2).toBeCloseTo(12 * Math.sin(Math.PI / 12));
    const line = mask("mountains", [[.2, .2], [.8, .8]], .002);
    const diagonal = measureMask(line, land, 2000, 1000, 2000)!;
    expect(diagonal.areaKm2 / (2 * Math.hypot(1200, 600) + Math.PI)).toBeCloseTo(1, 3);
  });
});
