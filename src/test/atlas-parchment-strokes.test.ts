// @vitest-environment node
import { expect, it } from "vitest";
import { paintLandGuide } from "@/lib/ek/ai/atlas-draw-palette";
import type { DrawLand, Stroke } from "@/lib/ek/atlas-drawing";

const wide: Stroke = { brush: "desert", points: [[0.15, 0.5], [0.85, 0.5]], width: 0.3, feather: 35 };

function trace(stroke: Stroke, wash = false) {
  const land: DrawLand = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Island",
    ring: [[0.2, 0.1], [0.8, 0.1], [0.8, 0.9], [0.2, 0.9]],
    strokes: [stroke],
  };
  const arcs: number[][] = [];
  const widths: number[] = [];
  const ops: string[] = [];
  const ctx = {
    lineWidth: 0,
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, fillRect() {},
    clip() { ops.push("clip"); },
    arc(x: number, y: number, r: number) { arcs.push([x, y, r]); },
    stroke() { widths.push(this.lineWidth); ops.push("stroke"); },
    fill() { ops.push("fill"); },
  };
  paintLandGuide(ctx as unknown as CanvasRenderingContext2D, land, 400, 200, undefined, wash);
  return { arcs, widths, ops };
}

it("softens broad parchment guide strokes repeatably within the clipped brush footprint", () => {
  const original = structuredClone(wide);
  const exact = trace(wide);
  const wash = trace(wide, true);
  expect(wash).toEqual(trace(wide, true));
  expect(wide).toEqual(original);
  expect(exact.arcs).toHaveLength(0);
  expect(wash.ops[0]).toBe("clip");
  expect(wash.arcs.length).toBeGreaterThan(0);
  // The centreline runs from (60,100) to (340,100) with a 30px radius.
  expect(wash.arcs.every(([x, y, r]) =>
    Math.hypot(x - Math.max(60, Math.min(340, x)), y - 100) + r <= 30.000001,
  )).toBe(true);
  expect(Math.min(...wash.widths)).toBeLessThan(Math.min(...exact.widths));
});

it("leaves water, beaches, erasers, narrow strokes and explicit brush tips intact", () => {
  const cases: Partial<Stroke>[] = [
    { brush: "river" }, { brush: "lake" }, { brush: "beach" }, { brush: "erase" },
    { width: 0.04 }, { tip: "crisp" }, { tip: "scatter" }, { feather: 0 },
  ];
  for (const patch of cases) {
    const stroke = { ...wide, ...patch };
    expect(trace(stroke, true)).toEqual(trace(stroke));
  }
});
