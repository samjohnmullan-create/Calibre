import { describe, expect, it } from "vitest";
import { outlineError } from "@/lib/ek/atlas-outline-edit";
import { bbox, pointInPolygon, type Pt } from "@/lib/ek/geometry";
import { hydrologySchema, type Hydrology } from "@/lib/ek/hydrology";
import { dryLand, paintLakeStroke } from "@/lib/ek/sculpt-lake";

const width = 160,
  height = 80;
const land = new Uint8Array(width * height).fill(1);
const paint = (points: Pt[], diameter = 0.07, previous: Hydrology["lakes"] = [], mask = land) =>
  paintLakeStroke(previous, points, diameter, mask, width, height);

describe("Sculpt water brush", () => {
  it("paints a precise, round tap smaller than a raster cell on a wide map", () => {
    const lakes = paint([[0.5, 0.5]], 0.005);
    expect(lakes).toHaveLength(1);
    expect(lakes[0].painted).toBe(true);
    const { x0, x1, y0, y1 } = bbox(lakes[0].pts);
    expect((x1 - x0) * width).toBeCloseTo(0.005 * height);
    expect((y1 - y0) * height).toBeCloseTo(0.005 * height);
    expect(outlineError(lakes[0].pts, true)).toBeNull();
  });
  it("bridges sparse pointer events and merges overlapping strokes without touching other lakes", () => {
    const other = paint([[0.9, 0.1]])[0];
    const first = paint(
      [
        [0.15, 0.55],
        [0.45, 0.55],
      ],
      0.08,
      [other],
    );
    const snapshot = structuredClone(first);
    const next = paint(
      [
        [0.4, 0.55],
        [0.85, 0.55],
      ],
      0.08,
      first,
    );
    expect(first).toEqual(snapshot);
    expect(next).toHaveLength(2);
    expect(next[0]).toBe(other);
    expect(next[1].pts.length).toBeLessThanOrEqual(40);
    for (let x = 0.15; x <= 0.85; x += 0.01)
      expect(pointInPolygon([x, 0.55], next[1].pts)).toBe(true);
  });
  it("keeps the land mask immutable and clips water to both sides of a strait", () => {
    const terrain = land.map((_, i) => Number(i % width < 64 || i % width >= 96));
    const before = terrain.slice();
    const lakes = paint(
      [
        [0, 0.5],
        [1, 0.5],
      ],
      0.12,
      [],
      terrain,
    );
    expect(lakes).toHaveLength(2);
    const mask = dryLand(terrain, width, height, lakes);
    expect(terrain).toEqual(before);
    for (const { pts } of lakes) {
      expect(outlineError(pts, true)).toBeNull();
      const { x0, x1 } = bbox(pts);
      expect(x1 <= 0.4 || x0 >= 0.6).toBe(true);
    }
    expect(mask.slice(40 * width, 41 * width).some(Boolean)).toBe(false);
    expect(mask.slice(0, width)).toEqual(before.slice(0, width));
  });
  it("preserves an island inside a loop and saves valid outlines", () => {
    const lakes = paint(
      [
        [0.2, 0.2],
        [0.8, 0.2],
        [0.8, 0.8],
        [0.2, 0.8],
        [0.2, 0.2],
      ],
      0.09,
    );
    const mask = dryLand(land, width, height, lakes);
    expect(mask[40 * width + 80]).toBe(1);
    expect(mask[16 * width + 80]).toBe(0);
    expect(mask[40 * width + 32]).toBe(0);
    for (const lake of lakes) expect(outlineError(lake.pts, true)).toBeNull();
    hydrologySchema.parse({ version: 1, sourceImagePath: "world.webp", lakes, rivers: [] });
  });
  it("keeps curved strokes connected across the 40-point storage limit", () => {
    const path = Array.from({ length: 90 }, (_, i): Pt => [
      0.15 + i / 128,
      0.5 + 0.18 * Math.sin((i / 90) * 4 * Math.PI),
    ]);
    const lakes = paint(path, 0.05);
    for (const p of path) expect(lakes.some((lake) => pointInPolygon(p, lake.pts))).toBe(true);
    for (const lake of lakes) {
      expect(lake.painted).toBe(true);
      expect(lake.pts.length).toBeLessThanOrEqual(40);
      expect(outlineError(lake.pts, true)).toBeNull();
    }
  });
  it("leaves an unrelated lake inside an island intact", () => {
    const original = paint([[0.5, 0.5]])[0];
    const lakes = paint(
      [
        [0.2, 0.2],
        [0.8, 0.2],
        [0.8, 0.8],
        [0.2, 0.8],
        [0.2, 0.2],
      ],
      0.08,
      [original],
    );
    expect(lakes[0]).toBe(original);
  });
  it("rejects invalid brushes, empty strokes, sea-only taps, and mismatched grids", () => {
    expect(() => paint([[0.5, 0.5]], 0)).toThrow(/size/i);
    expect(() => paint([])).toThrow(/tap/i);
    expect(() =>
      paint(
        [[0.5, 0.5]],
        0.08,
        [],
        land.map(() => 0),
      ),
    ).toThrow(/land/i);
    expect(() => paint([[0.5, 0.5]], 0.08, [], land.slice(1))).toThrow(/grid/i);
  });
});
