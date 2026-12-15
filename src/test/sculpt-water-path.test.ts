import { expect, it } from "vitest";
import type { Pt } from "@/lib/ek/geometry";
import { addWaterFeature, hydrologySchema, seedHydrology } from "@/lib/ek/hydrology";
import { appendRiverStroke } from "@/lib/ek/sculpt-water-path";

const land = new Uint8Array(40 * 20).fill(1);
const append = (points: Pt[], stroke: Pt[]) => appendRiverStroke(points, stroke, land, 40, 20);

it("keeps deliberate taps and joins a drag without duplicate samples or mutating undo state", () => {
  const source = append([], [[0, 0]]);
  const taps = append(append(source, [[0.1, 0.1]]), [[0.2, 0.2]]);
  const drag: Pt[] = [
    [0.2, 0.2],
    [0.3, 0.4],
    [0.5, 0.5],
    [0.5, 0.5],
  ];
  const path = append(taps, drag);
  expect(path).toEqual([
    [0, 0],
    [0.1, 0.1],
    [0.2, 0.2],
    [0.3, 0.4],
    [0.5, 0.5],
  ]);
  expect(append(path, [[1, 1]]).at(-1)).toEqual([1, 1]);
  expect(() => append(path, [[0.5, 0.5]])).toThrow(/different point/);
  path[0][0] = 0.6;
  path.at(-1)![0] = 0.8;
  expect(taps).toEqual([
    [0, 0],
    [0.1, 0.1],
    [0.2, 0.2],
  ]);
  expect(drag.at(-1)).toEqual([0.5, 0.5]);
  expect(source).toEqual([[0, 0]]);
});

it("requires a source on land, allows mouths on water and handles exact frame edges", () => {
  const mask = Uint8Array.of(0, 1, 1, 0);
  expect(
    appendRiverStroke(
      [],
      [
        [1, 0],
        [1, 1],
      ],
      mask,
      2,
      2,
    ),
  ).toEqual([
    [1, 0],
    [1, 1],
  ]);
  expect(() =>
    appendRiverStroke(
      [],
      [
        [1, 1],
        [0, 1],
      ],
      mask,
      2,
      2,
    ),
  ).toThrow(/land/);
  expect(() => appendRiverStroke([[0, 0]], [[0, 1]], mask, 2, 2)).toThrow(/land/);
});

it("bounds dense dragging to the saved format, retaining the bends, join and exact endpoints", () => {
  const wave: Pt[] = Array.from({ length: 2401 }, (_, i) => [
    i / 2400,
    0.5 + 0.4 * Math.sin((12 * Math.PI * i) / 2400),
  ]);
  const first = append([], wave.slice(0, 1201));
  const path = append(first, wave.slice(1200));
  expect(path.length).toBeLessThanOrEqual(40);
  expect(path[0]).toEqual(wave[0]);
  expect(path.at(-1)).toEqual(wave.at(-1));
  expect(path).toContainEqual(wave[1200]);
  for (let i = 100; i < 2400; i += 200)
    expect(
      path.some(([x, y]) => Math.abs(x - wave[i][0]) < 0.02 && Math.abs(y - wave[i][1]) < 0.05),
    ).toBe(true);
  const more = append(path, [[1, 0.9]]);
  expect(more.at(-1)).toEqual([1, 0.9]);
  expect(more).toContainEqual(wave.at(-1));
  const model = addWaterFeature(seedHydrology("source.webp", null), "river", more).model;
  expect(hydrologySchema.parse(model).rivers[0].pts).toEqual(more);
});

it("rejects malformed strokes and masks before changing the draft", () => {
  expect(() => append([], [])).toThrow(/Tap or drag/);
  for (const v of [-0.1, 1.01, NaN, Infinity]) {
    expect(() =>
      append(
        [],
        [
          [0, 0],
          [v, 0.5],
          [1, 1],
        ],
      ),
    ).toThrow(/inside/);
    expect(() => append([[0.5, v]], [[1, 1]])).toThrow(/inside/);
  }
  expect(() => appendRiverStroke([], [[0, 0]], land, 20, 20)).toThrow(/dimensions/);
  expect(() => appendRiverStroke([], [[0, 0]], land, 0.5, 1600)).toThrow(/dimensions/);
});

it("retains bends in proportion to the map's aspect ratio", () => {
  const course: Pt[] = Array.from({ length: 101 }, (_, i) => [
    0.3 + 0.002 * (1 - Math.abs(i - 50) / 50),
    i / 100,
  ]);
  const mask = new Uint8Array(200 * 20).fill(1);
  expect(appendRiverStroke([], course, mask, 200, 20)).toEqual([
    course[0],
    course[50],
    course[100],
  ]);
  expect(appendRiverStroke([], course, mask, 20, 200)).toEqual([course[0], course[100]]);
});

it("does not save a tiny jitter as two identical endpoints", () => {
  const jitter: Pt[] = Array.from({ length: 101 }, (_, i) => [Math.abs(i - 50) * 0.00002, 0.5]);
  expect(() => append([], jitter)).toThrow(/farther/);
});
