import { describe, it, expect } from "vitest";
import { spanOf, lengthKm, niceLength, WORLD_SIZES } from "@/lib/ek/distance";

describe("distance", () => {
  const maps = [
    { id: "w", parent_map_id: null, span_km: 40000 },
    { id: "c", parent_map_id: "w", coverage: [[0.25, 0.1], [0.5, 0.1], [0.5, 0.3], [0.25, 0.3]] },
    { id: "r", parent_map_id: "c", coverage: [[0, 0], [0.1, 0], [0.1, 0.1]] },
    { id: "own", parent_map_id: "w", span_km: 500, coverage: [[0, 0], [0.5, 0], [0.5, 0.5]] },
  ];
  it("earth preset is 40,000 km", () => expect(WORLD_SIZES.find((s) => s.id === "earth")?.km).toBe(40000));
  it("child inherits parent span × coverage width", () => expect(spanOf("c", maps)).toBeCloseTo(10000));
  it("grandchild chains", () => expect(spanOf("r", maps)).toBeCloseTo(1000));
  it("own span wins", () => expect(spanOf("own", maps)).toBe(500));
  it("no span anywhere → null", () => expect(spanOf("x", [{ id: "x", parent_map_id: null }])).toBeNull());
  it("length uses aspect for y", () => expect(lengthKm([[0, 0], [0, 0.5]], 1000, 0.5)).toBeCloseTo(250));
  it("nice scale bar", () => { expect(niceLength(730)).toBe(500); expect(niceLength(19)).toBe(10); expect(niceLength(2.4)).toBe(2); });
});

describe("footprint", () => {
  it("measures a drawn area in real km", async () => {
    const { footprint } = await import("@/lib/ek/distance");
    const fp = footprint([[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]], 1000, 1)!;
    expect(fp.widthKm).toBe(500); expect(fp.areaKm2).toBe(250000);
    expect(Math.round(fp.footDays)).toBe(17);
  });
});
