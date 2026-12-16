import { describe, it, expect } from "vitest";
import type { Pt } from "@/lib/ek/geometry";
import {
  sculptStroke,
  visitBrushCells,
  type SculptBrush,
  type SculptTool,
} from "@/lib/ek/sculpt-brush";

const w = 29,
  h = 17;
const center = 8 * w + 14;
const at = (x: number, y: number): Pt => [(x + 0.5) / w, (y + 0.5) / h];
const tap: Pt[] = [[0.5, 0.5]];
const surface = () => new Float32Array(w * h).fill(800);
const mask = () => new Uint8Array(w * h).fill(1);
const settings = (tool: SculptTool): SculptBrush => ({
  tool,
  strength: 0.5,
  radius: 6,
  target: 350,
});

describe("Sculpting the heightfield", () => {
  it("raises and lowers a rounded hill, preserving the supplied terrain and clipped edges", () => {
    const before = surface();
    const up = sculptStroke(before, mask(), w, h, tap, settings("raise"));
    const down = sculptStroke(up, mask(), w, h, tap, settings("lower"));
    expect(up[center]).toBe(1300);
    expect(up[center + 3]).toBe(1050);
    expect(up[center + 3 * w]).toBe(up[center + 3]);
    expect(up[center + 6]).toBe(800);
    expect(before).toEqual(surface());
    for (let i = 0; i < down.length; i++) expect(down[i]).toBeCloseTo(before[i], 3);
  });

  it("sweeps the whole segment and gains height once per stroke regardless of sampling or crossings", () => {
    const line: Pt[] = [at(1, 8), at(27, 8)];
    const dense = Array.from({ length: 27 }, (_, i) => at(1 + i, 8));
    const stroke = (pts: Pt[]) => sculptStroke(surface(), mask(), w, h, pts, settings("ridge"));
    const ridge = stroke(line);
    expect(stroke([...dense, ...dense.slice().reverse()])).toEqual(ridge);
    for (let x = 1; x <= 27; x++) expect(ridge[8 * w + x]).toBe(2300);
    expect(ridge[center + w * 3]).toBe(1175);
    expect(ridge[center + w * 6]).toBe(800);
    expect(sculptStroke(ridge, mask(), w, h, line, settings("ridge"))[center]).toBe(3800);
  });

  it("levels a core to a literal height, blends the rim and allows half strength", () => {
    const before = surface();
    before[center] = 4500;
    before[center + 2] = 0;
    const flatten = settings("flatten");
    const level = sculptStroke(before, mask(), w, h, tap, { ...flatten, strength: 1 });
    expect([level[center], level[center + 2], level[center + 3]]).toEqual([350, 350, 350]);
    expect(level[center + 4]).toBeGreaterThan(350);
    expect(level[center + 4]).toBeLessThan(800);
    expect(level[center + 6]).toBe(800);
    expect(sculptStroke(before, mask(), w, h, tap, flatten)[center]).toBe((4500 + 350) / 2);
    expect(
      sculptStroke(new Float32Array(4), new Uint8Array(4).fill(1), 2, 2, tap, {
        ...flatten,
        radius: 1,
        strength: 1,
      }),
    ).toEqual(new Float32Array(4).fill(350));
  });

  it("smooths a summit symmetrically and ignores neighbouring ocean heights", () => {
    const tool = { ...settings("smooth"), strength: 1 };
    const peaks = surface();
    peaks[center] = 4800;
    const next = sculptStroke(peaks, mask(), w, h, tap, tool);
    expect(next[center]).toBe(1800);
    expect(next[center + 1]).toBeGreaterThan(800);
    expect(next[center - 1]).toBe(next[center + 1]);
    expect(next[center + w]).toBe(next[center + 1]);
    const coastal = surface(),
      land = mask();
    for (let i = 0; i < w * h; i++)
      if (i % w > 14) {
        land[i] = 0;
        coastal[i] = 0;
      }
    expect(sculptStroke(coastal, land, w, h, tap, tool)).toEqual(coastal);
  });

  it("raises a plateau from its starting height across a slope while retaining higher peaks", () => {
    const before = surface();
    before[center] = 90;
    before[center + 2] = 8700;
    const plateau = sculptStroke(before, mask(), w, h, [at(4, 8), at(24, 8)], {
      ...settings("plateau"),
      strength: 1,
    });
    expect(plateau[center]).toBe(2300);
    expect(plateau[center + 3 * w]).toBe(2300);
    expect(plateau[center + 2]).toBe(8700);
    expect(plateau[center + 4 * w]).toBeGreaterThan(800);
    expect(plateau[center + 4 * w]).toBeLessThan(2300);
    expect(plateau[center + 6 * w]).toBe(800);
  });

  it("cuts a V-shaped valley even on low ground and never lowers cells below sea level", () => {
    const before = surface().fill(90);
    const valley = sculptStroke(before, mask(), w, h, [at(4, 8), at(24, 8)], {
      ...settings("valley"),
      strength: 1,
    });
    expect(valley[center]).toBe(0);
    expect(valley[center - w]).toBeGreaterThan(0);
    expect(valley[center - w]).toBe(valley[center + w]);
    expect(valley[center - w]).toBeLessThan(valley[center - 2 * w]);
    expect(valley[center + 3 * w]).toBe(67.5);
    expect(valley[center + 6 * w]).toBe(90);
  });

  it("depresses a crater centre, lifts its ring, and returns to the original height at the edge", () => {
    const result = sculptStroke(surface(), mask(), w, h, tap, settings("crater"));
    expect(result[center]).toBe(400);
    expect(result[center + 4]).toBeGreaterThan(1000);
    expect(result[center + 4]).toBe(result[center - 4 * w]);
    expect(result[center + 4]).toBeGreaterThan(result[center + 5]);
    expect(result[center + 6]).toBe(800);
  });

  it("roughens at fixed map coordinates, independent of touch samples and drag direction", () => {
    const path = [at(1, 8), at(27, 8)];
    const dense = Array.from({ length: 27 }, (_, i) => at(27 - i, 8));
    const stroke = (pts: Pt[]) => sculptStroke(surface(), mask(), w, h, pts, settings("roughen"));
    const result = stroke(path);
    expect(stroke(dense)).toEqual(result);
    expect(stroke([...path, ...dense])).toEqual(result);
    expect(Math.min(...result)).toBeLessThan(750);
    expect(Math.max(...result)).toBeGreaterThan(850);
    expect(result[center + 6 * w]).toBe(800);
    expect(stroke(tap)[center]).toBe(result[center]);
  });

  it.each([
    "raise",
    "lower",
    "flatten",
    "smooth",
    "ridge",
    "plateau",
    "valley",
    "crater",
    "roughen",
  ] as const)("protects sea cells under %s even for a cross-map drag", (tool) => {
    const land = mask();
    land[center] = 0;
    land[0] = 0;
    const before = surface();
    before[center] = 210;
    before[0] = 0;
    const next = sculptStroke(
      before,
      land,
      w,
      h,
      [
        [0, 0],
        [1, 1],
      ],
      settings(tool),
    );
    expect(next[center]).toBe(210);
    expect(next[0]).toBe(0);
    expect(next).not.toBe(before);
  });

  it("clamps heights and settings, does nothing at zero pressure and rejects invalid inputs", () => {
    const high = surface().fill(8950);
    const low = surface().fill(50);
    expect(sculptStroke(high, mask(), w, h, tap, settings("raise"))[center]).toBe(9000);
    expect(sculptStroke(low, mask(), w, h, tap, settings("lower"))[center]).toBe(0);
    expect(
      sculptStroke(low, mask(), w, h, tap, { ...settings("raise"), strength: 2 })[center],
    ).toBe(1050);
    expect(sculptStroke(low, mask(), w, h, tap, { ...settings("raise"), strength: 0 })).toEqual(
      low,
    );
    expect(sculptStroke(low, mask(), w, h, [], settings("raise"))).toEqual(low);
    expect(() => sculptStroke(low, new Uint8Array(10), w, h, tap, settings("raise"))).toThrow(
      /mask/,
    );
    expect(() => sculptStroke(low, mask(), w, h, [[NaN, 0.5]], settings("raise"))).toThrow(/map/);
    expect(() =>
      sculptStroke(low, mask(), w, h, tap, { ...settings("raise"), radius: NaN }),
    ).toThrow(/settings/);
  });
});

describe("Brush scan conversion", () => {
  it("clips only finite, single scatter dabs at the edge without moving their centre", () => {
    const cells: number[] = [];
    const visit = (pts: Pt[], clipDab = false) =>
      visitBrushCells(mask(), w, h, pts, 1.3, (k) => cells.push(k), clipDab);
    const outside = at(-1, 8);
    visit([outside], true);
    expect(cells).toEqual([8 * w]);
    expect(() => visit([outside])).toThrow(/map/);
    expect(() => visit([outside, at(1, 8)], true)).toThrow(/map/);
    expect(() => visit([[0.1, NaN]], true)).toThrow(/map/);
  });

  it("honours sub-cell widths supplied by painted terrain", () => {
    const covered: number[] = [];
    visitBrushCells(mask(), w, h, [at(14, 8), at(14, 8)], 0.125, (k) => covered.push(k));
    expect(covered).toEqual([center]);
  });
  it("matches the nearest point on an angular stroke at every cell including corners, reversals and vertical segments", () => {
    const points: Pt[] = [
      [0, 0.1],
      [0.3, 0.1],
      [0.3, 0.8],
      [0.3, 0.8],
      [0.3, 0.2],
      [0.85, 0.57],
      [0.08, 0.98],
      [0.08, 0.17],
      [1, 0.99],
    ];
    const radius = 4.53;
    const actual = new Float64Array(w * h).fill(Infinity);
    visitBrushCells(mask(), w, h, points, radius, (i, d2) => (actual[i] = Math.min(actual[i], d2)));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let best = Infinity;
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1],
            b = points[i];
          const dx = (b[0] - a[0]) * w,
            dy = (b[1] - a[1]) * h;
          const u = x + 0.5 - a[0] * w,
            v = y + 0.5 - a[1] * h;
          const t = Math.max(0, Math.min(1, (u * dx + v * dy) / (dx * dx + dy * dy || 1)));
          best = Math.min(best, (u - t * dx) ** 2 + (v - t * dy) ** 2);
        }
        if (best < radius * radius) expect(actual[y * w + x]).toBeCloseTo(best, 8);
        else expect(actual[y * w + x]).toBe(Infinity);
      }
  });
});
