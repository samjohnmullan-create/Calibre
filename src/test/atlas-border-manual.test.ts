import { describe, it, expect } from "vitest";
import { borderLayout, type BorderDivider } from "@/lib/ek/atlas-border-planner";
import { pointInPolygon, type Pt } from "@/lib/ek/geometry";
import { polygonArea } from "@/lib/ek/landmass";

const world: Pt[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const bay: Pt[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0.6, 1],
  [0.6, 0.3],
  [0.4, 0.3],
  [0.4, 1],
  [0, 1],
];
const manual = (index: number, path: Pt[]): BorderDivider => ({
  index,
  path,
  line: path,
  manual: true,
});
const split = (ring: Pt[], line: Pt[]) => borderLayout(ring, 2, { replay: [manual(0, line)] });
const has = (ring: Pt[], point: Pt) =>
  ring.some((p) => Math.hypot(p[0] - point[0], p[1] - point[1]) < 1e-10);

describe("freehand political divisions", () => {
  it("cuts only the chosen shore of a concave continent", () => {
    const path: Pt[] = [
      [0, 0.6],
      [0.18, 0.65],
      [0.4, 0.6],
    ];
    const { parts, dividers } = split(bay, path);
    expect(dividers[0]).toMatchObject({ manual: true, index: 0, line: path });
    expect(parts.every((p) => path.every((q) => has(p, q)))).toBe(true);
    expect(parts.flat().some((p) => p[0] === 0.6 && p[1] === 0.6)).toBe(false);
    expect(parts.map(polygonArea).reduce((sum, a) => sum + a)).toBeCloseTo(polygonArea(bay), 12);
    expect(borderLayout(bay, 2, { replay: dividers })).toEqual({ parts, dividers });
  });
  it("accepts V cuts on one edge, either direction, including the closing edge", () => {
    const top: Pt[] = [
      [0.2, 0],
      [0.5, 0.3],
      [0.8, 0],
    ];
    const first = split(world, top);
    const other = split(world, top.slice().reverse());
    expect(polygonArea(first.parts[1])).toBeCloseTo(0.09, 12);
    expect(polygonArea(other.parts[0])).toBeCloseTo(0.09, 12);
    const left = split(world, [
      [0, 0.2],
      [0.3, 0.5],
      [0, 0.8],
    ]);
    expect(polygonArea(left.parts[0])).toBeCloseTo(0.09, 12);
  });
  it("pins clicks near existing vertices or angled edges exactly", () => {
    const triangle: Pt[] = [
      [0, 0],
      [1, 0],
      [0, 1],
    ];
    const result = split(triangle, [
      [1e-10, 1e-10],
      [0.3, 0.7 + 1e-9],
    ]);
    expect(result.dividers[0].line[0]).toEqual([0, 0]);
    const [x, y] = result.dividers[0].line[1];
    expect(x + y).toBeCloseTo(1, 12);
    expect(result.parts.every((p) => has(p, [x, y]))).toBe(true);
  });
  it("keeps a diagonal junction identical from both sides across repeated edits", () => {
    const first = manual(0, [
      [0, 0.11],
      [1, 0.79],
    ]);
    const a: Pt = [0.37, 0.11 + 0.68 * 0.37];
    const result = borderLayout(world, 4, {
      replay: [first, manual(0, [a, [0.3, 1]]), manual(1, [a, [0.34, 0]])],
    });
    expect(result.parts.every((part) => part.some((p) => p[0] === a[0] && p[1] === a[1]))).toBe(
      true,
    );
    expect(borderLayout(world, 4, { replay: result.dividers })).toEqual(result);
  });
  it("appends new parts while keeping unrelated areas and their names at existing indexes", () => {
    const base = borderLayout(world, 2, {
      traces: [
        [
          [0, 0.5],
          [1, 0.5],
        ],
      ],
    });
    const { parts, dividers } = borderLayout(world, 3, {
      replay: [
        ...base.dividers,
        manual(0, [
          [0.35, 0.5],
          [0.35, 1],
        ]),
      ],
    });
    expect(parts[1]).toEqual(base.parts[1]);
    expect(parts).toHaveLength(3);
    expect(pointInPolygon([0.2, 0.8], parts[0])).toBe(true);
    expect(pointInPolygon([0.9, 0.8], parts[2])).toBe(true);
    const joined = borderLayout(world, 4, {
      replay: [
        ...dividers,
        manual(1, [
          [0.35, 0.5],
          [0.5, 0.22],
          [0.66, 0],
        ]),
      ],
    });
    expect(joined.parts[2]).toEqual(parts[2]);
    expect(joined.parts.every((p) => has(p, [0.35, 0.5]))).toBe(true);
    expect(borderLayout(world, 4, { replay: joined.dividers })).toEqual(joined);
  });
  it("preserves the side of each area through a shape edit and moved endpoints", () => {
    const base = split(world, [
      [0, 0.35],
      [0.5, 0.4],
      [1, 0.35],
    ]);
    const shape = borderLayout(world, 2, {
      replay: [
        {
          ...base.dividers[0],
          path: [
            [0, 0.35],
            [0.5, 0.75],
            [1, 0.35],
          ],
        },
      ],
    });
    const move = borderLayout(world, 2, {
      replay: [
        {
          ...shape.dividers[0],
          path: [
            [0.05, 0.35],
            [0.55, 0.75],
            [1.05, 0.35],
          ],
        },
      ],
    });
    for (const result of [base, shape, move]) {
      expect(result.dividers[0].manual).toBe(true);
      expect(pointInPolygon([0.5, 0.9], result.parts[0])).toBe(true);
      expect(pointInPolygon([0.5, 0.1], result.parts[1])).toBe(true);
      expect(borderLayout(world, 2, { replay: result.dividers })).toEqual(result);
    }
  });
  it("reconnects manual lines when moving an earlier generated or manual divider", () => {
    for (const base of [
      borderLayout(world, 2, {
        traces: [
          [
            [0, 0.5],
            [1, 0.5],
          ],
        ],
      }),
      split(world, [
        [0, 0.5],
        [1, 0.5],
      ]),
    ]) {
      const { dividers } = borderLayout(world, 3, {
        replay: [
          ...base.dividers,
          manual(0, [
            [0.5, 0.5],
            [0.5, 1],
          ]),
        ],
      });
      const moved = borderLayout(world, 3, {
        replay: [
          {
            ...dividers[0],
            path: [
              [0, 0.65],
              [1, 0.65],
            ],
          },
          dividers[1],
        ],
      });
      expect(moved.dividers[1].line).toEqual([
        [0.5, 0.65],
        [0.5, 1],
      ]);
      expect(moved.dividers[1].manual).toBe(true);
      expect(borderLayout(world, 3, { replay: moved.dividers })).toEqual(moved);
    }
  });
  it("rejects crossings, an interior hit on the shore, strokes through water and off-edge endpoints", () => {
    const invalid: Pt[][] = [
      [
        [0, 0.1],
        [0.9, 0.8],
        [0.1, 0.8],
        [1, 0.1],
      ],
      [
        [0, 0.3],
        [0.25, 0],
        [1, 0.6],
      ],
      [
        [0, 0.1],
        [0.5, -0.1],
        [1, 0.1],
      ],
      [
        [0, 0.5],
        [0.5, 0.5],
        [0, 0.5],
      ],
      [
        [0.3, 0.3],
        [0.5, 0.5],
      ],
      [
        [0, 0],
        [1, 0],
      ],
    ];
    for (const path of invalid) expect(() => split(world, path)).toThrow();
    expect(() =>
      split(bay, [
        [0, 0.2],
        [0.1, 0.5],
        [0.7, 0.5],
        [1, 0.5],
      ]),
    ).toThrow();
  });
  it("starts undivided with every unclaimed piece, even when suggested count is different", () => {
    const saved: Pt[] = [
      [0.35, 0],
      [0.6, 0],
      [0.6, 1],
      [0.35, 1],
    ];
    const edit = borderLayout(world, 1, { existing: [saved], undivided: true });
    expect(edit.parts).toHaveLength(2);
    edit.parts
      .map(polygonArea)
      .sort()
      .forEach((a, i) => expect(a).toBeCloseTo([0.35, 0.4][i], 12));
    expect(edit.dividers).toEqual([]);
    expect(borderLayout(world, 5, { undivided: true }).parts).toEqual([world]);
    expect(borderLayout(world, 1, { undivided: true, existing: [world] }).parts).toEqual([]);
    expect(() => borderLayout(world, 1, { undivided: true, existing: [saved, saved] })).toThrow();
    expect(() => borderLayout(world, 0, { undivided: true })).toThrow();
  });
});
