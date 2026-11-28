import { describe, expect, it } from "vitest";
import type { Feature, LoreEntry, Relationship } from "@/lib/ek/api";
import { nestedRegionFeature, territoryGroup, withRegionBoundaries } from "@/lib/ek/territories";

const region = { id: "region", kind: "area", geometry: [[0, 0], [1, 0], [0, 1]], style: {} } as Feature;
const border = { ...region, id: "border", geometry: [[0, 0], [0.5, 0], [0, 0.5]], style: { region_feature_id: "region" } } as Feature;
describe("shared political territories", () => {
  it("adds a separate state without changing or borrowing the continent's shape", () => {
    const continent = { ...region, geometry: [[0, 0], [1, 0], [1, 1], [0, 1]] as [number, number][], style: { fill: 0.4 } };
    const original = structuredClone(continent);
    const state = nestedRegionFeature(continent, { id: "state", projectId: "world", mapId: "map", layerId: "political", geometry: [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4], [0.1, 0.4]], sort: 2, now: "2026-11-26T00:00:00Z" });
    expect(continent).toEqual(original);
    expect(state.id).toBe("state");
    expect(state.geometry).not.toBe(continent.geometry);
    expect(state.lore_entry_id).toBeNull();
    expect(state.style).toEqual({ fill: 0.18, border: "dashed" });
  });
  it("uses the selected region's current boundary", () => {
    expect(withRegionBoundaries([region, border])[1].geometry).toEqual([[0, 0], [1, 0], [0, 1]]);
  });
  it("keeps the saved boundary when its region is removed", () => {
    expect(withRegionBoundaries([border])[0].geometry).toEqual([[0, 0], [0.5, 0], [0, 0.5]]);
  });
  it("selects a region's controlling group, not a claimant, for its banner", () => {
    const lore = [{ id: "region", type: "region" }, { id: "owner", type: "kingdom" }, { id: "claimant", type: "house" }] as LoreEntry[];
    const rels = [{ source_id: "claimant", target_id: "region", rel_type: "claims", valid_from: null, valid_to: null }, { source_id: "owner", target_id: "region", rel_type: "controls", valid_from: 10, valid_to: 20 }] as Relationship[];
    expect(territoryGroup("region", lore, rels, 15)?.id).toBe("owner");
    expect(territoryGroup("region", lore, rels, 25)).toBeUndefined();
  });
});