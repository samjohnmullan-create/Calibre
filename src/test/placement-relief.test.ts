import { expect, it } from "vitest";
import { placementShade } from "@/lib/ek/placement-relief";

it("lights the northwest face, shades the far slope, keeps flat lowland and water transparent", () => {
  const heights = new Float32Array([10, 10, 10, 510, 1010, 510, 10, 10, 9000]);
  const land = new Uint8Array([0, 1, 1, 1, 1, 1, 1, 1, 0]);
  const pixels = placementShade(heights, land, 9, 1);
  const rgba = (x: number) => Array.from(pixels.slice(x * 4, x * 4 + 4));
  for (const x of [0, 1, 7, 8]) expect(rgba(x)).toEqual([0, 0, 0, 0]);
  expect(rgba(3)[0]).toBeGreaterThan(220);
  expect(rgba(3)[3]).toBeGreaterThan(40);
  expect(rgba(4)[3]).toBeGreaterThan(40);
  expect(rgba(5)[0]).toBeLessThan(90);
  expect(rgba(5)[3]).toBeGreaterThan(40);
  expect(rgba(5)[3]).toBeLessThan(165);
});
it("does not generate false cliffs along a coastline or lake edge", () => {
  const heights = new Float32Array([0, 200, 200, 200, 0, 200, 200, 200, 0]);
  const mask = Uint8Array.from(heights, (z) => (z > 0 ? 1 : 0));
  expect(placementShade(heights, mask, 3, 3).every((pixel) => !pixel)).toBe(true);
  expect(() => placementShade(heights, mask, 8, 8)).toThrow(/grid/);
});
