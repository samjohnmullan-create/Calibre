// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  cleanRing,
  drawLandSchema,
  landDigest,
  naturalise,
  validateLand,
  type DrawLand,
  type Stroke,
} from "@/lib/ek/atlas-drawing";
import type { Pt } from "@/lib/ek/geometry";
import { polygonArea } from "@/lib/ek/landmass";
import { layerRevision } from "@/lib/ek/atlas-layer-model";

const id = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
const square = (lo: number, hi: number): Pt[] => [
  [lo, lo],
  [hi, lo],
  [hi, hi],
  [lo, hi],
];
const land: DrawLand = { id, name: "Mainland", ring: square(0.2, 0.6), strokes: [] };
const dot: Stroke = { brush: "mountain", width: 0.02, points: [[0.4, 0.4]] };

describe("drawn Atlas geography", () => {
  it("removes redundant closure and collinear points while retaining the original freehand input", () => {
    const path: Pt[] = [
      [0.2, 0.2],
      [0.2, 0.2],
      [0.3, 0.2],
      [0.4, 0.2],
      ...land.ring.slice(1),
      [0.2, 0.2],
    ];
    expect(cleanRing(path)).toEqual(land.ring);
    expect(path).toHaveLength(8);
    expect(cleanRing([])).toEqual([]);
    expect(
      cleanRing([
        [0.1, 0.1],
        [0.1, 0.1],
      ]),
    ).toEqual([[0.1, 0.1]]);
  });

  it("simplifies long strokes without trimming away the end", () => {
    const raw = Array.from({ length: 12000 }, (_, i): Pt => [
      0.5 + 0.3 * Math.cos((i / 12000) * Math.PI * 2),
      0.5 + 0.3 * Math.sin((i / 12000) * Math.PI * 2),
    ]);
    const ring = cleanRing(raw);
    expect(ring.length).toBeLessThan(180);
    expect(polygonArea(ring)).toBeCloseTo(0.09 * Math.PI, 2);
    expect(validateLand({ ...land, ring }, [])).toBeNull();
  });

  it("rejects crossing, duplicate, degenerate or out-of-bounds outlines", () => {
    for (const ring of [
      [
        [0.1, 0.1],
        [0.4, 0.4],
        [0.1, 0.4],
        [0.4, 0.1],
      ],
      [
        [0, 0],
        [0, 0.3],
        [0, 0.6],
      ],
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [0, 0],
      ],
      [
        [-0.1, 0],
        [0.5, 0],
        [0, 0.7],
      ],
      [
        [Number.NaN, 0],
        [0.5, 0],
        [0, 0.7],
      ],
      [],
      square(0.3, 0.300001),
    ] as Pt[][]) {
      expect(drawLandSchema.safeParse({ ...land, ring }).success).toBe(false);
      expect(validateLand({ ...land, ring }, [])).toBeTruthy();
    }
  });

  it("allows self edits and separate coasts but rejects crossing, containment and touching in either direction", () => {
    const other = { ...land, id: otherId, name: "Second" };
    expect(validateLand(land, [land])).toBeNull();
    expect(validateLand(land, [{ ...other, ring: square(0.7, 0.8) }])).toBeNull();
    for (const ring of [
      square(0.1, 0.7),
      square(0.3, 0.4),
      square(0.6, 0.7),
      square(0.4, 0.8),
      land.ring,
    ]) {
      expect(validateLand(land, [{ ...other, ring }])).toContain("Second");
    }
  });

  it("accepts dot and erase brushes but rejects malformed or oversized drawing payloads", () => {
    const withPaint = { ...land, strokes: [dot, { ...dot, brush: "erase" }] };
    expect(drawLandSchema.parse(JSON.parse(JSON.stringify(withPaint)))).toEqual(withPaint);
    for (const stroke of [
      { ...dot, width: 0 },
      { ...dot, width: 0.51 },
      { ...dot, points: [] },
      { ...dot, brush: "unknown" },
      { ...dot, tip: "unknown" },
      { ...dot, points: [[0.1, 1.2]] },
      { ...dot, points: Array(1025).fill([0.1, 0.2]) },
    ])
      expect(drawLandSchema.safeParse({ ...land, strokes: [stroke] }).success).toBe(false);
    expect(drawLandSchema.safeParse({ ...land, id: "oops" }).success).toBe(false);
    expect(drawLandSchema.safeParse({ ...land, loreId: "oops" }).success).toBe(false);
    expect(drawLandSchema.safeParse({ ...land, name: "  " }).success).toBe(false);
    expect(drawLandSchema.safeParse({ ...land, strokes: Array(301).fill(dot) }).success).toBe(
      false,
    );
    const long = { ...dot, points: Array(1024).fill([0.1, 0.2]) };
    expect(drawLandSchema.safeParse({ ...land, strokes: Array(17).fill(long) }).success).toBe(
      false,
    );
  });

  it("adds repeatable coastline detail without mutating the original or changing its footprint excessively", () => {
    const result = naturalise(land.ring, 1);
    expect(result).toEqual(naturalise(land.ring, 1));
    expect(result).not.toEqual(land.ring);
    expect(naturalise(land.ring, 0)).toEqual(land.ring);
    expect(land.ring).toEqual(square(0.2, 0.6));
    expect(validateLand({ ...land, ring: result }, [])).toBeNull();
    expect(Math.abs(polygonArea(result) / polygonArea(land.ring) - 1)).toBeLessThanOrEqual(0.12);
    expect(naturalise([], 1)).toEqual([]);
  });

  it("preserves old terrain hashes and tracks crisp and scatter tips separately", () => {
    const legacy = { ...land, strokes: [dot, { ...dot, texture: true as const }] };
    const digest = layerRevision({ ring: land.ring, strokes: legacy.strokes, loreId: null });
    expect(landDigest(drawLandSchema.parse(legacy))).toBe(digest);
    const variants = (["crisp", "scatter"] as const).map((tip) => {
      const strokes = [dot, { ...dot, texture: true, tip }];
      const saved = drawLandSchema.parse({ ...land, strokes });
      expect(saved.strokes).toEqual(strokes);
      return landDigest(saved);
    });
    expect(new Set([digest, ...variants]).size).toBe(3);
  });

  it("round-trips each feather percentage and distinguishes sharp edges from legacy defaults", () => {
    const original = { ...dot, texture: true as const };
    const strokes = [original, ...[0, 37, 100].map((feather) => ({ ...original, feather }))];
    const saved = drawLandSchema.parse(JSON.parse(JSON.stringify({ ...land, strokes })));
    expect(saved.strokes).toStrictEqual(strokes);
    const digests = saved.strokes.map((stroke) => landDigest({ ...land, strokes: [stroke] }));
    expect(digests[0]).toBe(layerRevision({ ring: land.ring, strokes: [original], loreId: null }));
    expect(new Set(digests).size).toBe(strokes.length);
  });

  it("rejects feather values outside whole percentages", () => {
    for (const feather of [-1, 101, 0.5, Number.NaN, Infinity, "75", null]) {
      expect(drawLandSchema.safeParse({ ...land, strokes: [{ ...dot, feather }] }).success).toBe(
        false,
      );
    }
  });

  it("tracks geometry, ordered strokes, width and lore but ignores label-only changes", () => {
    const erase: Stroke = { ...dot, brush: "erase" };
    const rendered = { ...land, strokes: [dot, erase] };
    const digest = landDigest(rendered);
    expect(landDigest({ ...rendered, id: otherId, name: "Renamed", loreId: null })).toBe(digest);
    expect(landDigest({ ...rendered, loreId: otherId })).not.toBe(digest);
    expect(landDigest({ ...rendered, ring: square(0.2, 0.61) })).not.toBe(digest);
    expect(landDigest({ ...rendered, strokes: [erase, dot] })).not.toBe(digest);
    expect(landDigest({ ...rendered, strokes: [{ ...dot, width: 0.03 }, erase] })).not.toBe(digest);
  });
});
