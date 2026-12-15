import { describe, expect, it } from "vitest";
import { sculptRelief } from "@/lib/ek/sculpt-relief";

describe("Atlas sculpt relief", () => {
  it("keeps editing pixels aligned to the mask, with blue water and brighter shallows", () => {
    const land = new Uint8Array(21);
    land[0] = 1;
    const { pixels, width, height } = sculptRelief(new Float32Array(21), land, 21, 1, false);
    expect([width, height, pixels.length]).toEqual([21, 1, 84]);
    expect(pixels[1]).toBeGreaterThan(pixels[2]); // green land
    expect(pixels[6]).toBeGreaterThan(pixels[5]); // blue coast
    expect(pixels[82]).toBeGreaterThan(pixels[81]); // blue sea
    expect(pixels[5]).toBeGreaterThan(pixels[81]);
    expect(pixels.every((value, i) => i % 4 !== 3 || value === 255)).toBe(true);
  });

  it("tints lowlands, hills and snow and lights the west slope of a ridge", () => {
    const flat = (m: number) =>
      sculptRelief(Float32Array.of(m), Uint8Array.of(1), 1, 1, false).pixels;
    expect(flat(80)[1]).toBeGreaterThan(flat(80)[0]);
    expect(flat(1300)[0]).toBeGreaterThan(flat(1300)[1]);
    expect(Math.min(...flat(5500))).toBeGreaterThan(210);
    const ridge = Float32Array.of(0, 800, 1600, 800, 0);
    const { pixels } = sculptRelief(ridge, new Uint8Array(5).fill(1), 5, 1, false);
    expect(pixels[4]).toBeGreaterThan(pixels[12]);
  });

  it.each([true, false])(
    "ignores masked heights without modifying either grid (tilted %s)",
    (tilt) => {
      const land = Uint8Array.of(0, 1, 0, 0);
      const z = Float32Array.of(9000, 780, 5400, 230);
      const result = sculptRelief(z, land, 2, 2, tilt);
      expect(result).toEqual(sculptRelief(Float32Array.of(0, 780, 0, 0), land, 2, 2, tilt));
      expect(Array.from(z)).toEqual([9000, 780, 5400, 230]);
      expect(Array.from(land)).toEqual([0, 1, 0, 0]);
    },
  );

  it("raises a summit above the horizon without clipping or leaving holes in the tilted surface", () => {
    const land = new Uint8Array(48 * 32).fill(1);
    const z = new Float32Array(land.length);
    const sea = sculptRelief(z, land, 48, 32, true);
    z[0] = 9000;
    z[48 * 9 + 12] = 8200;
    const { pixels, width, height } = sculptRelief(z, land, 48, 32, true);
    expect(height).toBeGreaterThan(sea.height);
    expect(width).toBeGreaterThan(2 * 48);
    const area = (rgba: Uint8ClampedArray) =>
      rgba.reduce((a, v, i) => a + (i % 4 === 3 && v ? 1 : 0), 0);
    expect(area(pixels)).toBeGreaterThan(area(sea.pixels));
    for (let x = 0; x < width; x++) {
      let end = -1;
      for (let y = 0; y < height; y++) {
        if (!pixels[(y * width + x) * 4 + 3]) continue;
        if (!x || !y || x === width - 1 || y === height - 1) throw new Error("Clipped terrain");
        if (end >= 0 && y !== end + 1) throw new Error("Gap in terrain");
        end = y;
      }
    }
  });

  it("rejects mismatched grids and oversized dimensions", () => {
    expect(() => sculptRelief(new Float32Array(6), new Uint8Array(5), 2, 3, false)).toThrow();
    expect(() => sculptRelief(new Float32Array(385), new Uint8Array(385), 385, 1, true)).toThrow();
  });
});
