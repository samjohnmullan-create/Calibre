import { expect, it } from "vitest";
import { hitTest, hitTestAll } from "@/components/ek/atlas/features";
import type { Feature } from "@/lib/ek/api";
import { stampBounds, stampIcon } from "@/lib/ek/atlas-stamps";
import { applyAffine, invertAffine, type Affine, type Pt } from "@/lib/ek/geometry";
import { movedMarker } from "@/lib/ek/marker-editing";

const stamp = {
  kind: "marker",
  geometry: [[0.5, 0.5]],
  style: { icon: stampIcon("forest", 1), marker_scale: 2 },
} as Feature;

it("uses the painted radius for both selection and hold-drag at high zoom", () => {
  const tap: Pt = [0.53, 0.5],
    outside: Pt = [0.533, 0.5];
  for (const k of [0.6, 1, 3]) {
    expect(hitTest([stamp], tap, 1000, 2000, k)).toBe(stamp);
    expect(hitTestAll([stamp], tap, 1000, 2000, k)).toEqual([stamp]);
    expect(hitTest([stamp], outside, 1000, 2000, k)).toBeNull();
    expect(hitTestAll([stamp], outside, 1000, 2000, k)).toEqual([]);
  }
  const end: Pt = [0.2, 0.7];
  const moved = movedMarker(stamp.geometry[0], tap, end);
  const bounds = stampBounds(moved, 2, 1000, 2000);
  expect(bounds.x + bounds.width / 2).toBeCloseTo(170);
  expect(bounds.y + bounds.height / 2).toBeCloseTo(1400);
});

it("keeps a finger-sized target for tiny stamps without changing the displayed footprint", () => {
  expect(hitTest([stamp], [0.61, 0.5], 1000, 500, 0.1)).toBe(stamp);
  expect(hitTest([stamp], [0.68, 0.5], 1000, 500, 0.1)).toBeNull();
  expect(stampBounds([0.5, 0.5], 2, 1000, 500).width).toBe(32);
});

it("projects a stamp's corners as well as its centre through the map calibration in both directions", () => {
  // Includes rotation, skew, translation, different resolutions and unequal aspect ratios.
  const tf: Affine = [0.1, -0.3, 0.4, 0.4, 0.05, 0.15];
  const inv = invertAffine(tf)!;
  for (const matrix of [tf, inv]) {
    const centre: Pt = [0.5, 0.5];
    const projection = { width: 1000, height: 500, matrix };
    const bounds = stampBounds(applyAffine(matrix, centre), 2, 2000, 1500, projection);
    const [a, b, c, d, x, y] = bounds.transform!.slice(7, -1).split(" ").map(Number);
    for (const u of [bounds.x, bounds.x + bounds.width])
      for (const v of [bounds.y, bounds.y + bounds.height]) {
        const [px, py] = applyAffine(matrix, [0.5 + u / 1000, 0.5 + v / 500]);
        expect(a * u + c * v + x).toBeCloseTo(px * 2000);
        expect(b * u + d * v + y).toBeCloseTo(py * 1500);
      }
  }
});
