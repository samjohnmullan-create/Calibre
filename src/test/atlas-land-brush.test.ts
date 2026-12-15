// @vitest-environment node
import { describe, expect, it } from "vitest";
import { planBorders } from "@/lib/ek/atlas-border-planner";
import { validateLand, type DrawLand } from "@/lib/ek/atlas-drawing";
import { brushCenters, paintLand, type LandStroke } from "@/lib/ek/atlas-land-brush";
import { pointInPolygon } from "@/lib/ek/geometry";
import { polygonArea } from "@/lib/ek/landmass";

const unlocked = () => false;
const land = (n: number, x: number, right = x + 0.1): DrawLand => ({
  id: crypto.randomUUID(),
  name: "Continent " + n,
  ring: [
    [x, 0.3],
    [right, 0.3],
    [right, 0.7],
    [x, 0.7],
  ],
  strokes: [{ brush: "forest", width: 0.02, points: [[x + 0.05, 0.5]] }],
});
const bridge: LandStroke = {
  brush: "round",
  width: 0.12,
  points: [
    [0.15, 0.5],
    [0.75, 0.5],
  ],
};

describe("Atlas land brush", () => {
  it("joins three unnamed coasts while retaining the selected ID, terrain and untouched island", () => {
    const a = land(1, 0.1),
      b = land(2, 0.4),
      c = land(3, 0.7),
      island = land(4, 0.88);
    const edit = paintLand([a, b, c, island], b.id, bridge, unlocked);
    expect(edit.lands).toHaveLength(2);
    expect(edit.selected).toBe(b.id);
    expect(edit.lands[1]).toBe(island);
    expect(edit.lands[0].strokes).toEqual([...a.strokes, ...b.strokes, ...c.strokes]);
    expect(validateLand(edit.lands[0], edit.lands)).toBeNull();
    expect(pointInPolygon([0.3, 0.5], edit.lands[0].ring)).toBe(true);
  });

  it("retains the linked ID even when another unnamed area is selected", () => {
    const a = land(1, 0.1),
      b = { ...land(2, 0.7), loreId: crypto.randomUUID() };
    const edit = paintLand([a, b], a.id, bridge, unlocked);
    expect(edit.selected).toBe(b.id);
    expect(edit.lands).toMatchObject([{ id: b.id, loreId: b.loreId, name: b.name }]);
  });

  it("refuses to collapse distinct names, links or a mixture of both", () => {
    const a = land(1, 0.1),
      b = land(2, 0.7);
    for (const first of [
      { ...a, name: "West" },
      { ...a, loreId: crypto.randomUUID() },
    ])
      for (const last of [
        { ...b, name: "East" },
        { ...b, loreId: crypto.randomUUID() },
      ])
        expect(() => paintLand([first, last], null, bridge, unlocked)).toThrow(/names|lore/i);
  });

  it("blocks the entire stroke if one affected coast is protected", () => {
    const lands = [land(1, 0.1), land(2, 0.7)];
    const before = structuredClone(lands);
    for (const brush of ["water", "round"] as const)
      expect(() =>
        paintLand(lands, null, { ...bridge, brush }, (id) => id === lands[1].id),
      ).toThrow(/protected/i);
    expect(lands).toEqual(before);
  });

  it("keeps lore on the largest fragment only when carving a channel", () => {
    const main = { ...land(1, 0.2, 0.8), name: "Mainland", loreId: crypto.randomUUID() };
    const edit = paintLand(
      [main],
      main.id,
      {
        brush: "water",
        width: 0.06,
        points: [
          [0.4, 0.2],
          [0.4, 0.8],
        ],
      },
      unlocked,
    );
    expect(edit.lands).toHaveLength(2);
    const [large, small] = edit.lands;
    expect(polygonArea(large.ring)).toBeGreaterThan(polygonArea(small.ring));
    expect(large).toMatchObject({ id: main.id, name: main.name, loreId: main.loreId });
    expect(small.id).not.toBe(main.id);
    expect(small.loreId).toBeFalsy();
    for (const part of edit.lands) expect(validateLand(part, edit.lands)).toBeNull();
  });

  it("clips a corner stroke to the map edges", () => {
    const [corner] = paintLand(
      [],
      null,
      { brush: "round", width: 0.16, points: [[0, 0]] },
      unlocked,
    ).lands;
    expect(corner.ring).toContainEqual([0, 0]);
    expect(validateLand(corner, [])).toBeNull();
  });

  it.each(["rugged", "coast"] as const)(
    "produces repeatable %s land suitable for political borders",
    (brush) => {
      const stroke: LandStroke = {
        brush,
        width: 0.19,
        points: [
          [0.21, 0.4],
          [0.42, 0.32],
          [0.64, 0.57],
          [0.74, 0.43],
        ],
      };
      const paint = () => paintLand([], null, stroke, unlocked).lands[0];
      const painted = paint();
      expect(painted.ring).toEqual(paint().ring);
      expect(validateLand(painted, [])).toBeNull();
      const parts = planBorders(painted.ring, 4, { aspect: 2 });
      expect(parts).toHaveLength(4);
      expect(parts.reduce((total, ring) => total + polygonArea(ring), 0)).toBeCloseTo(
        polygonArea(painted.ring),
        8,
      );
    },
  );

  it("rejects overlong input before doing any geometry work", () => {
    const stroke: LandStroke = {
      brush: "round",
      width: 0.01,
      points: [
        [0, 0],
        [1, 1],
        [0, 0],
      ],
    };
    expect(brushCenters(stroke).length).toBeLessThanOrEqual(2048);
    expect(() => paintLand([], null, stroke, unlocked)).toThrow(/shorter|wider/i);
  });
});

it("keeps a long, narrow rugged sweep valid where a cape nearly touches an inlet", () => {
  const edit = paintLand(
    [],
    null,
    {
      brush: "rugged",
      width: 0.05,
      points: [
        [0.11, 0.3],
        [0.54, 0.3],
        [0.42, 0.7],
        [0.33, 0.22],
      ],
    },
    unlocked,
  );
  expect(edit.lands).toHaveLength(1);
  expect(validateLand(edit.lands[0], [])).toBeNull();
  expect(pointInPolygon([0.47, 0.3], edit.lands[0].ring)).toBe(true);
});

it("does not rewrite an entire coastline when painting inside it", () => {
  const main = land(1, 0.1, 0.9);
  const original = [main];
  const edit = paintLand(
    original,
    null,
    { brush: "coast", width: 0.08, points: [[0.3, 0.55]] },
    unlocked,
  );
  expect(edit.lands).toBe(original);
  expect(edit.selected).toBe(main.id);
});

it("keeps the original terrain stroke count when rejoining a split island", () => {
  const main = land(1, 0.2, 0.8);
  const split = paintLand(
    [main],
    main.id,
    {
      brush: "water",
      width: 0.05,
      points: [
        [0.4, 0.2],
        [0.4, 0.8],
      ],
    },
    unlocked,
  );
  const joined = paintLand(
    split.lands,
    main.id,
    {
      brush: "round",
      width: 0.08,
      points: [
        [0.35, 0.45],
        [0.45, 0.45],
      ],
    },
    unlocked,
  );
  expect(joined.lands).toHaveLength(1);
  expect(joined.lands[0].strokes).toEqual(main.strokes);
});
