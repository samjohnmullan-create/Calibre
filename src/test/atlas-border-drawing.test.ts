import { describe, expect, it } from "vitest";
import { borderSections, snapBorder, simplifyBorderDrag } from "@/lib/ek/atlas-border-drawing";
import { borderLayout } from "@/lib/ek/atlas-border-planner";
import { polygonArea } from "@/lib/ek/landmass";
import type { Pt } from "@/lib/ek/geometry";

const outline: Pt[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
describe("drawing edge to edge", () => {
  it("snaps in CSS pixels and favours the nearest line even on a wide map", () => {
    const parts: Pt[][] = [
      [
        [0, 0],
        [0.25, 0],
        [0.25, 1],
        [0, 1],
      ],
      [
        [0.25, 0],
        [1, 0],
        [1, 1],
        [0.25, 1],
      ],
    ];
    expect(snapBorder([0.26, 0.2], parts, [600, 300], 16)).toEqual([0.25, expect.closeTo(0.2, 12)]);
    expect(snapBorder([0.26, 0.2], parts, [1800, 900], 16)).toBeNull();
    expect(snapBorder([0.27, 0.02], parts, [600, 300], 16)).toEqual([expect.closeTo(0.27, 12), 0]);
    expect(snapBorder([0.5, -0.025], parts, [600, 300], 16)).toEqual([0.5, 0]);
  });
  it("reuses a nearby junction instead of cutting a sliver at the shore", () => {
    const split = borderLayout(outline, 2, {
      replay: borderSections(
        [outline],
        [
          [0.5, 0],
          [0.5, 1],
        ],
      ),
    });
    expect(snapBorder([0.51, 0.001], split.parts, [600, 300], 16, split.dividers)).toEqual([
      0.5, 0,
    ]);
    expect(snapBorder([0.53, 0.001], split.parts, [600, 300], 16, split.dividers)).toEqual([
      expect.closeTo(0.53, 12),
      0,
    ]);
  });
  it("filters small finger movements but keeps deliberate turns and both endpoints", () => {
    const points: Pt[] = [
      [0, 0.5],
      [0.1, 0.501],
      [0.2, 0.499],
      [0.3, 0.5],
      [0.8, 0.3],
      [1, 0.5],
    ];
    expect(simplifyBorderDrag(points, [600, 300])).toEqual([
      points[0],
      points[3],
      points[4],
      points[5],
    ]);
    expect(borderSections([outline], points)[0].path).toEqual(points);
  });
  it("can cross a wavy proposal twice while keeping the whole coastline covered", () => {
    const first = borderLayout(outline, 2, {
      replay: borderSections(
        [outline],
        [
          [0, 0.6],
          [0.5, 0.2],
          [1, 0.6],
        ],
      ),
    });
    const sections = borderSections(first.parts, [
      [0, 0.4],
      [1, 0.4],
    ]);
    expect(sections).toHaveLength(3);
    expect(sections[0].path.at(-1)).toEqual(sections[1].path[0]);
    expect(sections[1].path.at(-1)).toEqual(sections[2].path[0]);
    const cut = borderLayout(outline, 5, { replay: [...first.dividers, ...sections] });
    expect(cut.parts).toHaveLength(5);
    expect(cut.parts.reduce((n, r) => n + polygonArea(r), 0)).toBeCloseTo(1, 10);
    expect(borderLayout(outline, 5, { replay: cut.dividers })).toEqual(cut);
  });
  it("does not span gaps in the coastline, follow an edge, or cross a saved area", () => {
    const coast: Pt[] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0.6, 1],
      [0.6, 0.5],
      [0.4, 0.5],
      [0.4, 1],
      [0, 1],
    ];
    expect(() =>
      borderSections(
        [coast],
        [
          [0, 0.8],
          [1, 0.8],
        ],
      ),
    ).toThrow(/land/);
    expect(() =>
      borderSections(
        [coast],
        [
          [0, 0],
          [1, 0],
        ],
      ),
    ).toThrow(/edge/);
    const free = borderLayout(outline, 3, {
      existing: [
        [
          [0.4, 0],
          [0.6, 0],
          [0.6, 1],
          [0.4, 1],
        ],
      ],
    });
    expect(() =>
      borderSections(free.parts, [
        [0, 0.4],
        [1, 0.4],
      ]),
    ).toThrow(/saved/);
  });
});
