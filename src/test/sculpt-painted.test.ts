// @vitest-environment node
import { expect, it, vi } from "vitest";
import type { Feature } from "@/lib/ek/api";
import type { Brush, Stroke } from "@/lib/ek/atlas-drawing";
import { scatterDabs } from "@/lib/ek/atlas-scatter";
import type { Pt } from "@/lib/ek/geometry";
import { paintedRelief } from "@/lib/ek/sculpt-painted";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

// A 2:1 map. The test centres lie halfway through their raster cells.
const width = 80,
  height = 40;
const index = (x: number, y: number) => y * width + x;
const cell = (x: number, y: number): Pt => [(x + 0.5) / width, (y + 0.5) / height];
const centre = cell(31, 18);
const mask = () => new Uint8Array(width * height).fill(1);
const stamp = (brush: Brush, points = [centre], diameter = 0.225): Stroke => ({
  brush,
  width: diameter,
  points,
});
const area = (strokes: Stroke[], edge = 1) =>
  ({
    id: "362b9a0b-3424-4dc3-8899-83259eee5f99",
    label: "Coastal ranges",
    kind: "area",
    geometry: [
      [0, 0],
      [edge, 0],
      [edge, 1],
      [0, 1],
    ],
    style: { atlas_draw: { version: 1, strokes } },
  }) as unknown as Feature;

it("rounds a stamp in world pixels using the painted diameter, never stretching along the x axis", () => {
  const mountains = paintedRelief([area([stamp("mountain")])], mask(), width, height)!;
  expect(mountains[index(31, 18)]).toBe(2500);
  expect(mountains[index(35, 18)]).toBeGreaterThan(0);
  expect(mountains[index(35, 18)]).toBeLessThan(mountains[index(32, 18)]);
  expect(mountains[index(35, 18)]).toEqual(mountains[index(31, 22)]);
  expect(mountains[index(36, 18)]).toBe(0);
  expect(mountains[index(31, 23)]).toBe(0);
});

it("interpolates long ridgelines with round joins and ignores duplicate samples", () => {
  const path = [cell(8, 4), centre, cell(71, 18)];
  const single = paintedRelief([area([stamp("mountain", path)])], mask(), width, height)!;
  const doubled = paintedRelief(
    [area([stamp("mountain", [...path, ...[...path].reverse()])])],
    mask(),
    width,
    height,
  );
  expect(doubled).toEqual(single);
  for (let x = 31; x <= 71; x++) expect(single[index(x, 18)]).toBe(2500);
  expect(single[index(75, 18)]).toBeGreaterThan(0);
  expect(single[index(76, 18)]).toBe(0);
});

it("uses the visible brush at each point, including erasing or painting back over a crest", () => {
  const run = (...rest: Stroke[]) =>
    paintedRelief([area([stamp("volcano"), ...rest])], mask(), width, height);
  expect(run()![index(31, 18)]).toBe(3500);
  expect(run(stamp("cliff"))![index(31, 18)]).toBe(450);
  const partial = run(stamp("erase", [cell(28, 18), cell(34, 18)], 0.045))!;
  expect(partial[index(31, 18)]).toBe(0);
  expect(partial[index(31, 19)]).toBeGreaterThan(0);
  expect(run(stamp("erase"))).toBeNull();
  expect(run(stamp("forest"))).toBeNull();
  expect(run(stamp("erase"), stamp("mountain"))![index(31, 18)]).toBe(2500);
});

it("keeps marks inside the original coast and off water without editing inputs", () => {
  const land = mask();
  land[index(31, 18)] = 0;
  const features = [area([stamp("mountain")], 32 / width)];
  const before = structuredClone({ features, land });
  const result = paintedRelief(features, land, width, height)!;
  expect(result[index(31, 18)]).toBe(0);
  expect(result[index(30, 18)]).toBeGreaterThan(0);
  expect(result[index(32, 18)]).toBe(0);
  expect({ features, land }).toEqual(before);
  const again = paintedRelief(features, land, width, height)!;
  expect(again).toEqual(result);
  expect(again).not.toBe(result);
});

it("lifts only scattered dabs and leaves earlier peaks intact between them, including at the map edge", () => {
  const mountain: Stroke = { ...stamp("mountain", [[0, 0.5], centre], 0.4), tip: "scatter" };
  const dabs = scatterDabs(mountain);
  const lift = (...strokes: Stroke[]) => paintedRelief([area(strokes)], mask(), width, height)!;
  const spread = lift(mountain);
  const ridge = stamp("cliff", mountain.points, mountain.width);
  const original = lift(ridge);
  const patched = lift(ridge, { ...mountain, brush: "forest" });
  const expected = original.slice();
  const elevations = new Float32Array(original.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const k = index(x, y);
      for (const {
        point: [u, v],
        radius,
      } of dabs) {
        const d = Math.hypot(x + 0.5 - u * width, y + 0.5 - v * height) / (radius * height);
        if (d >= 1) continue;
        expected[k] = 0;
        elevations[k] = Math.max(elevations[k], Math.round(2500 * (1 - d * d * (3 - 2 * d))));
      }
    }
  }
  expect(spread).toEqual(elevations);
  expect(patched).toEqual(expected);
  expect(patched.some((m) => m > 0)).toBe(true);
  expect(patched).not.toEqual(original);
});

it("declines secret, invalid, blank, or water-only input", () => {
  const f = area([stamp("volcano")]);
  expect(
    paintedRelief(
      [
        { ...f, is_secret: true },
        { ...f, kind: "line" },
        area([stamp("mountain", [[2, 0]])]),
        area([]),
      ],
      mask(),
      width,
      height,
    ),
  ).toBeNull();
  expect(paintedRelief([f], new Uint8Array(width * height), width, height)).toBeNull();
  expect(paintedRelief([f], mask(), 0, height)).toBeNull();
  expect(paintedRelief([f], mask(), width, height - 1)).toBeNull();
});
