import { describe, it, expect } from "vitest";
import type { Feature, Layer, LoreEntry, Relationship } from "@/lib/ek/api";
import {
  borderAnchor,
  borderCatalog,
  borderLayout,
  planBorders,
} from "@/lib/ek/atlas-border-planner";
import { polygonArea } from "@/lib/ek/landmass";
import { type Pt, pointInPolygon } from "@/lib/ek/geometry";
import { regionBoundaryWithin } from "@/lib/ek/atlas-region-vectors";

const world: Pt[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const coast: Pt[] = [
  [0.04, 0.1],
  [0.93, 0.04],
  [0.82, 0.5],
  [0.24, 0.4],
  [0.27, 0.77],
  [0.85, 0.65],
  [0.97, 0.88],
  [0.13, 0.96],
];
const west: Pt[] = [
  [0, 0],
  [0.25, 0],
  [0.25, 1],
  [0, 1],
];
describe("guided political borders", () => {
  it("partitions a concave continent then its country within exact coasts", () => {
    const countries = planBorders(coast, 5, { aspect: 2 });
    expect(countries).toHaveLength(5);
    expect(countries.every((c) => regionBoundaryWithin(c, coast))).toBe(true);
    expect(countries.reduce((n, c) => n + polygonArea(c), 0)).toBeCloseTo(polygonArea(coast), 10);
    const states = planBorders(countries[0], 3);
    expect(states.every((s) => regionBoundaryWithin(s, countries[0]))).toBe(true);
    expect(pointInPolygon(borderAnchor(coast), coast)).toBe(true);
  });
  it("retains saved political outlines and only fills unclaimed land", () => {
    const additions = planBorders(world, 4, { existing: [west] });
    expect(additions).toHaveLength(3);
    expect(additions.flat().every((p) => p[0] >= 0.25)).toBe(true);
    expect(planBorders(world, 1, { existing: [world] })).toEqual([]);
    expect(() => planBorders(world, 4, { existing: [west, west] })).toThrow(/overlap/);
  });
  it("preserves an inland country without filling its footprint", () => {
    const central: Pt[] = [
      [0.25, 0.25],
      [0.75, 0.25],
      [0.75, 0.75],
      [0.25, 0.75],
    ];
    const additions = planBorders(world, 4, { existing: [central] });
    expect(additions).toHaveLength(3);
    expect(additions.every((p) => !pointInPolygon([0.5, 0.5], p))).toBe(true);
    expect(additions.reduce((n, p) => n + polygonArea(p), 0)).toBeCloseTo(0.75, 9);
  });
  it("follows a spanning river or a freehand trace", () => {
    const river: Pt[] = [
      [0, 0.37],
      [0.25, 0.42],
      [0.43, 0.45],
      [0.56, 0.38],
      [1, 0.44],
    ];
    for (const opts of [{ rivers: [river] }, { traces: [river] }]) {
      const cells = planBorders(world, 2, opts);
      expect(cells.every((c) => c.some((p) => p[0] === 0.56 && p[1] === 0.38))).toBe(true);
    }
  });
  it("rejects invalid counts, crossed outlines and unusable traces", () => {
    for (const n of [0, 1.5, 49]) expect(() => planBorders(world, n)).toThrow();
    expect(() =>
      planBorders(
        [
          [0, 0],
          [1, 1],
          [0, 1],
          [1, 0],
        ],
        3,
      ),
    ).toThrow();
    expect(() =>
      planBorders(world, 2, {
        traces: [
          [
            [0, 0],
            [1, 0],
          ],
        ],
      }),
    ).toThrow();
  });
  it("supports reproducible layouts up to the UI limit", () => {
    expect(planBorders(world, 48)).toHaveLength(48);
    expect(planBorders(coast, 6)).toEqual(planBorders(coast, 6));
    expect(planBorders(coast, 6)).not.toEqual(planBorders(coast, 6, { seed: 3 }));
  });
  it("suggests only canonical, unmapped lore with one correct parent", () => {
    const entry = (id: string, type: string) =>
      ({ id, name: id, type, realm_id: "realm", properties: [] }) as unknown as LoreEntry;
    const entries = [
      entry("coast", "continent"),
      entry("other", "continent"),
      entry("A", "kingdom"),
      entry("B", "kingdom"),
      entry("C", "kingdom"),
      entry("D", "kingdom"),
      { ...entry("E", "kingdom"), is_secret: true },
      entry("province", "region"),
    ];
    const edge = (source_id: string, target_id: string) =>
      ({ source_id, target_id, rel_type: "located_within" }) as Relationship;
    const edges = [
      edge("A", "coast"),
      edge("B", "coast"),
      edge("C", "coast"),
      edge("C", "other"),
      edge("D", "other"),
      edge("E", "coast"),
      edge("province", "A"),
    ];
    const feature = (id: string, geometry: Pt[]) =>
      ({
        id,
        geometry,
        lore_entry_id: id,
        kind: "area",
        style: {},
        valid_from: null,
        valid_to: null,
      }) as Feature;
    const parent = feature("coast", world),
      country = feature("A", west);
    const catalog = borderCatalog([parent, country], entries, [] as Layer[], edges);
    expect(catalog.choices(parent, "country").map((e) => e.id)).toEqual(["B"]);
    expect(catalog.existing(parent, "country")).toEqual([country]);
    expect(catalog.choices(country, "state").map((e) => e.id)).toEqual(["province"]);
  });
});

describe("editing a shared dividing line", () => {
  it("clips an entire shifted divider and preserves the other neighbours", () => {
    const { dividers } = borderLayout(world, 3, {
      traces: [
        [
          [0, 0.4],
          [1, 0.4],
        ],
        [
          [0.6, 0.4],
          [0.6, 1],
        ],
      ],
    });
    expect(dividers).toHaveLength(2);
    const edited = borderLayout(world, 3, {
      replay: [
        {
          ...dividers[0],
          path: [
            [-0.1, 0.5],
            [1.1, 0.5],
          ],
        },
        dividers[1],
      ],
    });
    expect(edited.dividers[0].line).toEqual([
      [0, 0.5],
      [1, 0.5],
    ]);
    expect(edited.dividers[1].line).toEqual([
      [0.6, 0.5],
      [0.6, 1],
    ]);
    edited.parts
      .map(polygonArea)
      .sort()
      .forEach((n, i) => expect(n).toBeCloseTo([0.2, 0.3, 0.5][i], 9));
  });
  it("preserves an inserted handle on a straight edge, bends and removes it", () => {
    const { dividers } = borderLayout(world, 2, {
      traces: [
        [
          [0, 0.5],
          [1, 0.5],
        ],
      ],
    });
    const edited = (path: Pt[]) => borderLayout(world, 2, { replay: [{ ...dividers[0], path }] });
    expect(
      edited([
        [0, 0.5],
        [0.5, 0.5],
        [1, 0.5],
      ]).dividers[0].line,
    ).toHaveLength(3);
    const shaped = edited([
      [0, 0.5],
      [0.5, 0.8],
      [1, 0.5],
    ]);
    expect(shaped.parts.every((p) => p.some((v) => v[0] === 0.5 && v[1] === 0.8))).toBe(true);
    expect(edited(shaped.dividers[0].line.filter((_, i) => i !== 1)).dividers[0].line).toHaveLength(
      2,
    );
    expect(() =>
      edited([
        [0, 1.1],
        [1, 1.1],
      ]),
    ).toThrow();
  });
  it("supports moving a generated dividing line while keeping the parent intact", () => {
    const { dividers, parts } = borderLayout(world, 4);
    const line = dividers[0].line.map(([x, y]): Pt => [x + 0.025, y]);
    const edited = borderLayout(world, 4, {
      replay: [{ ...dividers[0], path: line }, ...dividers.slice(1)],
    });
    expect(edited.parts).not.toEqual(parts);
    expect(edited.parts.every((p) => regionBoundaryWithin(p, world))).toBe(true);
    expect(edited.parts.reduce((n, c) => n + polygonArea(c), 0)).toBeCloseTo(1, 9);
  });
});
