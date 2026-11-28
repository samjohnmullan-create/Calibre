import { describe, expect, it } from "vitest";
import { AUTO_FOUND_NOTE, enclosingEntries, foundInChanges, nearestMarker, PLACE_PRESETS, presetOf } from "@/lib/ek/placement";
import type { Pt } from "@/lib/ek/geometry";

const sq = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
describe("found in", () => {
  const areas = [
    { id: "a1", kind: "area", lore_entry_id: "continent", geometry: sq(0, 0, 1, 1) },
    { id: "a2", kind: "area", lore_entry_id: "woods", geometry: sq(0.4, 0.4, 0.5, 0.5) },
    { id: "a3", kind: "area", lore_entry_id: "kingdom", geometry: sq(0.2, 0.2, 0.7, 0.7) },
    { id: "a4", kind: "area", lore_entry_id: null, geometry: sq(0.42, 0.42, 0.44, 0.44) },
  ];
  it("orders enclosing places smallest first and skips unlinked areas", () => {
    expect(enclosingEntries([0.43, 0.43], areas)).toEqual(["woods", "kingdom", "continent"]);
    expect(enclosingEntries([0.9, 0.9], areas)).toEqual(["continent"]);
  });
  it("an area is not found in itself", () => {
    expect(enclosingEntries([0.45, 0.45], areas, "woods")).toEqual(["kingdom", "continent"]);
  });
  const rels = [
    { id: "r1", source_id: "wolf", target_id: "old", rel_type: "located_within", notes: AUTO_FOUND_NOTE },
    { id: "r2", source_id: "wolf", target_id: "manual", rel_type: "located_within", notes: null },
  ];
  it("moving a town replaces its automatic link but keeps manual links", () => {
    expect(foundInChanges("wolf", "woods", rels, false)).toEqual({ add: "woods", remove: ["r1"] });
  });
  it("fauna and flora gain another place instead of moving", () => {
    expect(foundInChanges("wolf", "woods", rels, true)).toEqual({ add: "woods", remove: [] });
  });
  it("does not duplicate or loop", () => {
    expect(foundInChanges("wolf", "manual", rels, false).add).toBeNull();
    expect(foundInChanges("realm", "town", [{ id: "x", source_id: "town", target_id: "realm", rel_type: "located_within", notes: null }], false).add).toBeNull();
  });
  it("fauna and flora are placeable presets", () => {
    expect(PLACE_PRESETS.map((p) => p.loreType)).toEqual(expect.arrayContaining(["fauna", "flora", "settlement"]));
  });
  it("fauna and flora prefer their own layers before biomes or natural geography", () => {
    expect(presetOf("fauna")?.layers).toEqual(["fauna", "biomes", "natural"]);
    expect(presetOf("flora")?.layers).toEqual(["flora", "biomes", "natural"]);
  });
  it("road ends snap to a nearby town only", () => {
    const towns = [{ kind: "marker", geometry: [[0.5, 0.5]] as Pt[] }];
    expect(nearestMarker([0.505, 0.5], towns, 1000, 1000, 1)).toBe(towns[0]);
    expect(nearestMarker([0.6, 0.5], towns, 1000, 1000, 1)).toBeNull();
  });
});

import { heightAt, resampleElevation, type ElevationModel } from "@/lib/ek/elevation";
import { rectToAffine } from "@/lib/ek/geometry";
describe("child map elevation", () => {
  const parent: ElevationModel = { version: 1, lowlandM: 100, peaks: [{ x: 0.55, y: 0.55, m: 3000, r: 0.05, name: "Spire" }, { x: 0.05, y: 0.05, m: 2000, r: 0.02, name: "Far" }], ridges: [], plateaus: [], notes: "" };
  const m = rectToAffine({ x0: 0.5, y0: 0.5, x1: 0.6, y1: 0.6 });
  const child = resampleElevation(parent, m, "p/maps/c/v1.png")!;
  it("keeps peaks inside the region at the same height and place", () => {
    expect(child.peaks.map((p) => p.name)).toEqual(["Spire"]);
    expect(child.peaks[0].x).toBeCloseTo(0.5); expect(child.peaks[0].r).toBeCloseTo(0.5);
    expect(heightAt(child, 0.5, 0.5)).toBeCloseTo(heightAt(parent, 0.55, 0.55));
    expect(child.sourceImagePath).toBe("p/maps/c/v1.png");
  });
  it("drops terrain far outside the region", () => {
    expect(child.peaks.some((p) => p.name === "Far")).toBe(false);
  });
});
