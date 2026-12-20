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

import {
  mapFrame,
  scaleDefaults,
  brushUnits,
  ruler,
  falloff,
  loreMetres,
  type ScaleMap,
} from "../components/ek/atlas/terrain-scale";
describe("Terrain Lab physical scale", () => {
  const parent: ScaleMap = {
    id: "world",
    scale: "world",
    span_km: 40000,
    width: 2000,
    height: 1000,
    parent_map_id: null,
  };
  const child: ScaleMap = {
    id: "region",
    parent_map_id: "world",
    scale: "region",
    coverage: [
      [0.25, 0.5],
      [0.35, 0.5],
      [0.35, 0.75],
      [0.25, 0.75],
    ],
  };
  it("inherits a measured parent extent and gives saved widths priority", () => {
    const f = mapFrame(child, [child, parent]);
    expect(f.metres).toBeCloseTo(4000000);
    expect(f.origin).toEqual([10000000, 10000000]);
    const explicit = { ...child, span_km: 150 };
    expect(mapFrame(explicit, [explicit, parent]).metres).toBe(150000);
  });
  it("respects aspect and rotation on calibrated maps", () => {
    const rotated = {
      ...child,
      calibration_status: "calibrated",
      transform: [0, -0.1, 0.25, 0.3, 0, 0.5],
    };
    const f = mapFrame(rotated, [rotated, parent]);
    expect(f.metres).toBeCloseTo(6000000);
    expect(f.angle).toBeCloseTo(Math.PI / 2);
  });
  it("labels estimates on malformed, cyclic or unrelated ancestry", () => {
    const orphan = { ...child, parent_map_id: "region", coverage: [null] };
    expect(mapFrame(orphan, [orphan]).source).toBe("Scale estimate");
    expect(
      mapFrame({ ...child, realm_id: "a" }, [
        child,
        { ...parent, realm_id: "b" },
      ]).metres,
    ).toBe(150000);
  });
  it("keeps physical width through zoom, portrait aspect and resolution changes", () => {
    for (const [w, h] of [
      [960, 720],
      [720, 960],
      [1920, 1440],
    ]) {
      const px = (brushUnits(12, 2400, w, h) * Math.max(w, h)) / 960;
      for (const zoom of [0.5, 1, 3])
        expect(px * zoom * ruler(2400, w * zoom).mpp).toBeCloseTo(12);
    }
  });
  it("attenuates undersampled effects and parses explicit lore units", () => {
    expect(falloff(0, 10, 1000)).toBeCloseTo(0.01);
    expect(falloff(11, 10, 1)).toBe(0);
    expect(
      loreMetres([{ key: "river_width", value: "0.2 km" }], "river width"),
    ).toBe(200);
    expect(
      scaleDefaults(mapFrame(parent, [parent]), [
        { key: "wave width", value: "-10 m" },
      ]).surf,
    ).toBe(9);
  });
});
