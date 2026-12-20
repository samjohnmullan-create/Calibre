import { describe, expect, it } from "vitest";
import {
  island,
  relationships,
  type Mark,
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

import { shoreDistances } from "../components/ek/atlas/terrain-texture";
describe("Terrain lab drawing", () => {
  it("links pins inside regions in either order without duplicate references", () => {
    const area: Mark = {
      kind: "Boundary",
      entry: "area",
      points: [
        [0, 0],
        [0.8, 0],
        [0.8, 0.8],
        [0, 0.8],
      ],
    };
    const pin: Mark = { kind: "Pin", entry: "town", points: [[0.4, 0.2]] };
    const marks: Mark[] = [
      pin,
      area,
      pin,
      { ...pin, entry: "outside", points: [[0.9, 0.9]] },
    ];
    expect(relationships(marks, "area").contains).toEqual(["town"]);
    expect(relationships(marks, "town").within).toEqual(["area"]);
    expect(relationships([pin], "town").within).toEqual([]);
  });
  it("keeps shore transitions local and avoids wrapping along row edges", () => {
    expect([
      ...shoreDistances(4, 2, new Uint8Array([0, 0, 1, 1, 0, 0, 1, 1])),
    ]).toEqual([1, 0, 0, 1, 1, 0, 0, 1]);
  });
  it("softens diagonal shoreline corners without inventing surf on open water", () => {
    const sea = new Uint8Array(25).fill(1);
    expect(shoreDistances(5, 5, sea).every((d) => d > 18)).toBe(true);
    sea[12] = 0;
    const d = shoreDistances(5, 5, sea);
    expect(d[12]).toBe(0);
    expect(d[0]).toBeCloseTo(1 + Math.SQRT2);
    expect(d[24]).toBeCloseTo(d[0]);
  });
  it("builds cumulative relief and can lower it or carve sea", () => {
    const s = { heights: new Float32Array(81), cols: 9, rows: 9 } as Surface;
    const m: Mark = {
      kind: "Ridge",
      points: [[0.5, 0.5]],
      size: 90,
      strength: 100,
    };
    const raised = sculpt(s, [m])[40];
    expect(sculpt(s, [m, m])[40]).toBeGreaterThan(raised);
    expect(sculpt(s, [m, { ...m, kind: "Lower" }])[40]).toBeLessThan(raised);
    expect(sculpt(s, [m, { ...m, kind: "Sea" }])[40]).toBe(0);
    expect(s.heights[40]).toBe(0);
  });
});
