import { describe, expect, it } from "vitest";
import { encodeSculpt, sculptGridSchema, sculptOffset } from "@/lib/ek/sculpt-grid";
import {
  cleanModel,
  elevationForPrompt,
  heightAt,
  heightfield,
  resampleElevation,
} from "@/lib/ek/elevation";
import { manualTerrainDraft } from "@/lib/ek/terrain-edit";
import { worldPlanInputSchema, makeWorldPlan } from "@/lib/ek/world-plan";
import { cropDetailPhysical } from "@/lib/ek/atlas-detail-context";
import { applyAffine, type Affine } from "@/lib/ek/geometry";

const stored = (delta: number[], w = 2, h = 2) => encodeSculpt(new Float32Array(delta), w, h)!;
const sculpt = stored([-300, 1200, 0, 400]);
const flat = cleanModel({ lowlandM: 500, sculpt });
const roundTrip = (obj: unknown) => JSON.parse(JSON.stringify(obj));

describe("Sculpt persistence", () => {
  it("round-trips signed metre edits, clamps interpolation at borders and omits zero-only corrections", () => {
    const saved = sculptGridSchema.parse(roundTrip(sculpt));
    expect(sculptOffset(saved, 0.25, 0.25)).toBe(-300);
    expect(sculptOffset(saved, 1, 0)).toBe(1200);
    expect(sculptOffset(saved, 0.25, 1)).toBe(0);
    expect(sculptOffset(saved, 0.5, 0.5)).toBe(325);
    expect(sculptOffset(saved, -0.1, 0.25)).toBe(0);
    expect(encodeSculpt(new Float32Array([0, 0.2, -0.1, 0]), 2, 2)).toBeUndefined();
    expect(heightAt(cleanModel({ lowlandM: 80 }), 0.5, 0.5)).toBe(80);
  });
  it("bounds dense data and compresses long runs of unchanged land", () => {
    const n = 384 * 384;
    const input = new Float32Array(n);
    input[n - 1] = -9000;
    const sparse = encodeSculpt(input, 384, 384)!;
    expect(sparse.data.length).toBeLessThan(48);
    expect(sculptOffset(sparse, 1, 1)).toBe(-9000);
    const dense = encodeSculpt(input.fill(1500), 384, 384)!;
    expect(dense.data.length).toBeLessThanOrEqual(393216);
    const copy = roundTrip(dense);
    expect(sculptOffset(copy, 0.4, 0.4)).toBe(1500);
    copy.data = sparse.data;
    expect(sculptOffset(copy, 0.4, 0.4)).toBe(0);
    expect(sculptOffset(copy, 1, 1)).toBe(-9000);
  });
  it("refuses invalid dimensions and nonphysical offsets before storage", () => {
    expect(() => stored([1, 2, 3])).toThrow();
    expect(() => stored([NaN], 1, 1)).toThrow();
    expect(() => stored([9001], 1, 1)).toThrow();
    expect(() => encodeSculpt(new Float32Array(385), 385, 1)).toThrow();
  });
  it("fails closed on malformed, oversized or inconsistent saved layers", () => {
    for (const patch of [
      { version: 2 },
      { width: 385 },
      { height: 0 },
      { width: 1.5 },
      { height: 3 },
      { data: sculpt.data + " " },
      { data: "!!!!" },
      { data: "AA==" },
      { data: "//8=" },
      { data: btoa(String.fromCharCode(0xff, 0x7f)) }, // zero run longer than allowed
      { data: btoa(String.fromCharCode(0, 0x80)) }, // invalid signed offset
    ]) {
      expect(() => cleanModel(roundTrip({ sculpt: { ...sculpt, ...patch } }))).toThrow();
    }
  });
});

describe("Atlas relief consumers", () => {
  it("applies edits after procedural detail and anchors, clamping heights while preserving masked sea level", () => {
    const anchors = cleanModel({
      lowlandM: 80,
      peaks: [{ name: "Peak", x: 0.25, y: 0.25, r: 0.18, m: 3200 }],
      detail: {
        version: 1,
        seed: 4,
        mode: "natural",
        aspect: 1,
        wrapLongitude: false,
        waterBuffers: [],
      },
    });
    const edited = { ...anchors, sculpt: stored([-2400, 9000, -300, 500]) };
    expect(heightAt(edited, 0.25, 0.25)).toBe(800);
    expect(heightAt(edited, 0.375, 0.25)).toBeCloseTo(heightAt(anchors, 0.375, 0.25) + 450, 5);
    expect(Array.from(heightfield(edited, Uint8Array.of(1, 1, 1, 0), 2, 2))).toEqual([
      800, 9000, 0, 0,
    ]);
  });
  it("retains a sculpt-only surface in a saved plan, a manual draft and a cropped child", () => {
    const base = makeWorldPlan(
      {
        lowlandM: 500,
        peaks: [],
        ridges: [],
        plateaus: [],
        rivers: [],
        lakes: [],
        biomes: [],
        notes: "",
      },
      { north: 90, south: -90 },
      4000,
    );
    const plan = worldPlanInputSchema.parse(
      roundTrip({
        ...base,
        landmasses: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
        ],
        elevation: flat,
      }),
    );
    expect(plan.elevation.sculpt).toEqual(sculpt);
    const draft = manualTerrainDraft(plan.elevation, "project/maps/map/v1.png");
    expect(heightAt(draft, 0.25, 0.25)).toBe(200);
    const child = cropDetailPhysical(
      {
        plan,
        water: null,
        elevation: draft,
        latitudes: plan.latitudes,
        spanKm: 4000,
        aspect: 1,
        world: false,
      },
      { x0: 0.25, x1: 0.75, y0: 0.25, y1: 0.75 },
    ).plan;
    expect(child?.elevation.sculpt).toBeDefined();
    expect(heightAt(child!.elevation, 0.5, 0.5)).toBeCloseTo(825, 0);
    expect(
      worldPlanInputSchema.safeParse({
        ...plan,
        elevation: { ...flat, sculpt: { ...sculpt, width: 7 } },
      }).success,
    ).toBe(false);
  });
  it("preserves the carved slope of a summit just outside a zoomed map", () => {
    const parent = cleanModel({
      peaks: [{ name: "Western peak", x: 0.24, y: 0.5, r: 0.18, m: 2900 }],
      sculpt: stored([-350, 0, -350, 0]),
    });
    const crop: Affine = [0.2, 0, 0.25, 0, 0.2, 0.4];
    const child = resampleElevation(parent, crop)!;
    for (const u of [0.12, 0.5, 0.87]) {
      const [x, y] = applyAffine(crop, [u, 0.5]);
      expect(Math.abs(heightAt(child, u, 0.5) - heightAt(parent, x, y))).toBeLessThan(1);
    }
  });
  it("projects offsets through the child affine, clears stale paths and omits unrelated terrain", () => {
    const m: Affine = [0, -0.5, 0.75, 0.5, 0, 0.25];
    const child = resampleElevation({ ...flat, sourceImagePath: "parent" }, m, "child")!;
    expect(child.sourceImagePath).toBe("child");
    for (const u of [0.1, 0.3, 0.6, 0.8]) {
      const [x, y] = applyAffine(m, [u, 0.4]);
      expect(Math.abs(heightAt(child, u, 0.4) - heightAt(flat, x, y))).toBeLessThanOrEqual(1);
    }
    const remote = cleanModel({ sculpt: stored([0, 0, 0, 400]) });
    expect(resampleElevation(remote, [0.1, 0, 0, 0, 0.1, 0])?.sculpt).toBeUndefined();
    expect(resampleElevation(remote, [0, 0, 0, 0, 0, 0])).toBeNull();
    expect(resampleElevation(flat, [1, 0, 0, 0, 1, 0])?.sculpt).toEqual(sculpt);
  });
  it("exposes at most sixteen final heights to Spark with no private path or encoded data", () => {
    const grid = encodeSculpt(new Float32Array(10000).fill(333), 100, 100)!;
    const summary = elevationForPrompt({ ...flat, sculpt: grid, sourceImagePath: "private/map" });
    expect(summary).not.toHaveProperty("sculpt");
    expect(summary).not.toHaveProperty("sourceImagePath");
    expect(summary).toHaveProperty("sculptedHeights");
    if ("sculptedHeights" in summary) {
      expect(summary.sculptedHeights).toHaveLength(16);
      expect(summary.sculptedHeights.every((p) => p.metres === 833)).toBe(true);
    }
  });
});
