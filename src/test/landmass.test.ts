import { describe, expect, it } from "vitest";
import { landMask, polygonArea, splitPolygon, traceLandmasses } from "@/lib/ek/landmass";
import type { Pt } from "@/lib/ek/geometry";

const grid = (w: number, h: number, land: (x: number, y: number) => boolean) => { const m = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = land(x, y) ? 1 : 0; return m; };

describe("landmass", () => {
  it("keeps the reported world's parchment oceans out of climate overlays", () => {
    const pixels = new Uint8ClampedArray([
      171, 165, 133, 255, 172, 170, 141, 255, 158, 156, 127, 255,
      226, 208, 166, 255, 190, 165, 121, 255,
    ]);
    expect(Array.from(landMask(pixels, 5, 1))).toEqual([0, 0, 0, 1, 1]);
  });
  it("excludes cyan seas while retaining green terrain and snow", () => {
    const pixels = new Uint8ClampedArray([
      40, 170, 175, 255, 50, 100, 160, 255,
      90, 130, 70, 255, 238, 238, 238, 255,
    ]);
    expect(Array.from(landMask(pixels, 4, 1))).toEqual([0, 0, 1, 1]);
  });
  it("excludes the new parchment map's muted seas without removing warm land or snow", () => {
    const pixels = new Uint8ClampedArray([
      168, 170, 146, 255, 156, 155, 130, 255,
      122, 110, 71, 255, 119, 114, 89, 255,
      238, 238, 238, 255, 50, 100, 160, 255,
      0, 0, 0, 0,
    ]);
    expect(Array.from(landMask(pixels, 7, 1))).toEqual([0, 0, 1, 1, 1, 0, 0]);
  });
  it("finds two separate islands, largest first", () => {
    const m = grid(40, 20, (x, y) => (x >= 2 && x < 18 && y >= 2 && y < 18) || (x >= 25 && x < 31 && y >= 5 && y < 11));
    const polys = traceLandmasses(m, 40, 20);
    expect(polys.length).toBe(2);
    expect(polygonArea(polys[0])).toBeGreaterThan(polygonArea(polys[1]));
  });
  it("ignores specks smaller than the minimum size", () => {
    const m = grid(50, 50, (x, y) => x === 10 && y === 10);
    expect(traceLandmasses(m, 50, 50)).toEqual([]);
  });
  it("slicing a square down the middle gives two halves of equal area", () => {
    const sq: Pt[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const r = splitPolygon(sq, [0.5, -1], [0.5, 2])!;
    expect(r).not.toBeNull();
    expect(polygonArea(r[0])).toBeCloseTo(0.5); expect(polygonArea(r[1])).toBeCloseTo(0.5);
  });
  it("a cut that misses the shape does nothing", () => {
    expect(splitPolygon([[0, 0], [1, 0], [1, 1], [0, 1]], [2, 0], [2, 1])).toBeNull();
  });
});
