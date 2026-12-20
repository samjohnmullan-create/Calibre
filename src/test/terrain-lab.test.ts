import { describe, expect, it } from "vitest";
import {
  island,
  sculpt,
  type Surface,
} from "../components/ek/atlas/terrain-lab";
describe("Atlas Terrain Lab", () => {
  it("starts with deterministic relief and offshore water", () => {
    expect(island(0, 0)).toBe(0);
    expect(island(0.5, 0.5)).toBeGreaterThan(0.1);
    expect(island(0.4, 0.55)).toBe(island(0.4, 0.55));
  });
  it("interpolates edge strokes without changing saved heights or wrapping rows", () => {
    const s = { heights: new Float32Array(121), cols: 11, rows: 11 } as Surface;
    const z = sculpt(s, [
      {
        kind: "Ridge",
        points: [
          [0, 0],
          [0, 1],
        ],
      },
    ]);
    expect(z[55]).toBeGreaterThan(0);
    expect(z[54]).toBe(0);
    expect(s.heights.every((x) => x === 0)).toBe(true);
    expect(
      sculpt(s, [
        {
          kind: "River",
          points: [
            [0, 0],
            [1, 1],
          ],
        },
      ]),
    ).toEqual(s.heights);
  });
});
