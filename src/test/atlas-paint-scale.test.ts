// @vitest-environment node
import { expect, it } from "vitest";
import { paintGrid, paintArea, paintDistance } from "@/lib/ek/atlas-paint-scale";
import { spanOf } from "@/lib/ek/distance";

it("steps down in physical size as the same map zooms, preserving the map scale", () => {
  const out = paintGrid(40000, 2000)!;
  const close = paintGrid(40000, 8000)!;
  expect(out.label).toBe("2,000 km × 2,000 km");
  expect(out.px).toBe(100);
  expect(close.px).toBe(100);
  expect(close.sideKm).toBe(500);
  expect(close.fraction).toBe(out.fraction / 4);
  for (const width of [310, 502, 1200, 2000, 3517, 9100, 24000]) {
    const grid = paintGrid(8006, width)!;
    expect(grid.px).toBeGreaterThanOrEqual(44);
    expect(grid.px).toBeLessThanOrEqual(110);
    expect(grid.px / width).toBeCloseTo(grid.fraction);
    expect(grid.fraction * 8006).toBeCloseTo(grid.sideKm);
  }
});

it("respects inherited widths and switches to metres for local work", () => {
  const width = spanOf("b", [
    { id: "a", span_km: 10, parent_map_id: null },
    { id: "b", parent_map_id: "a", coverage: [[.25,0],[.5,0],[.5,1],[.25,1]] },
  ]);
  expect(paintGrid(width, 1000)?.label).toBe("200 m × 200 m");
  expect(paintDistance(.035)).toBe("35 m");
  expect(paintArea(.012)).toBe("12,000 m²");
  expect(paintArea(2.334)).toBe("2.33 km²");
  for (const value of [0, NaN, -1, Infinity]) {
    expect(paintGrid(null, value)).toBeNull();
    expect(paintGrid(4, value)).toBeNull();
    expect(paintGrid(value, 900)).toBeNull();
  }
});
