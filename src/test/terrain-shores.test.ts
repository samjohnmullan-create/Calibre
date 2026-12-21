import { describe, it, expect } from "vitest";
import {
  classify,
  shoreMix,
  foamAt,
  foamSheet,
  frames,
  stripHeight,
  stripWidth,
} from "../components/ek/atlas/terrain-shores";
describe("Terrain Lab shoreline assets", () => {
  it("wraps along the coast and through time without an end-frame seam", () => {
    for (const x of [0, 0.12, 0.65, 0.98])
      for (const d of [0, 0.2, 0.8]) {
        const frame = foamAt(x, d, 0.26),
          end = foamAt(x + 1, d, 1.26);
        frame.forEach((n, i) => expect(n).toBeCloseTo(end[i], 7));
        expect(foamAt(x, 1, 0.2)).toEqual([0, 0, 0]);
      }
  });
  it("packs three independent changing alpha channels", () => {
    const pixels = foamSheet();
    expect(pixels.length).toBe(stripHeight * stripWidth * frames * 4);
    expect(foamSheet()).toBe(pixels);
    for (let c = 0; c < 3; c++) {
      const values = new Set<number>();
      for (let i = c; i < pixels.length; i += 4) values.add(pixels[i]);
      expect(values.size).toBeGreaterThan(20);
    }
  });
  it("selects exposed beaches, high rock and enclosed bays", () => {
    const water = new Uint8Array(121).fill(1),
      height = new Float32Array(121);
    const mix = () =>
      classify("Automatic", 5, 5, 11, 11, 4, water, height, 11, 11);
    expect(mix()).toEqual([1, 0, 0]);
    water.fill(0);
    water[60] = 1;
    expect(mix()).toEqual([0, 0, 1]);
    height.fill(0.2);
    expect(mix()).toEqual([0, 1, 0]);
    expect(shoreMix("Tropical beach", 1, 1)).toEqual([1, 0, 0]);
  });
  it("keeps mixed shoreline weights normalised", () => {
    for (const x of [0, 0.4, 0.65, 0.95])
      for (const z of [0, 0.04, 0.08, 0.12]) {
        const weights = shoreMix("Automatic", x, z);
        expect(weights.reduce((a, b) => a + b)).toBeCloseTo(1);
        expect(Math.min(...weights)).toBeGreaterThanOrEqual(-1e-10);
      }
  });
});
