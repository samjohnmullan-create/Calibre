import { describe, expect, it } from "vitest";
import {
  applyAtlasV2Overrides,
  atlasV2ApprovedItems,
  atlasV2FeatureKey,
  compileAtlasV2Manifest,
  insideAnchor,
  type AtlasV2Entry,
  type AtlasV2Feature,
} from "@/lib/ek/atlas-v2-manifest";
import type { LocationEdge } from "@/lib/ek/geographic-realm";

const realm = "world";
function entry(id: string, type = "settlement", extra: Partial<AtlasV2Entry> = {}): AtlasV2Entry {
  return {
    id, type, name: id, realm_id: realm, summary: null, is_secret: false,
    properties: { _public: true, _canon: true }, start_year: null, end_year: null,
    body_text: null, ...extra,
  };
}
function compile(entries: AtlasV2Entry[], edges: LocationEdge[] = [], features: AtlasV2Feature[] = []) {
  return compileAtlasV2Manifest({ mapId: "map", realmId: realm, entries, edges, features });
}
const edge = (source_id: string, target_id: string): LocationEdge => ({ source_id, target_id, rel_type: "located_within", valid_from: null, valid_to: null });
const feature = (entryId: string, geometry: unknown, id = `feature-${entryId}`): AtlasV2Feature => ({
  id, lore_entry_id: entryId, kind: "point", geometry, valid_from: null, valid_to: null, is_secret: false,
});

describe("Atlas V2 manifest compiler", () => {
  it("compiles every eligible entry without the legacy 40-item cap", () => {
    const manifest = compile(Array.from({ length: 120 }, (_, i) => entry(`settlement-${i}`)));
    expect(manifest.items).toHaveLength(120);
    expect(manifest.sourceCounts.eligible).toBe(120);
    expect(new Set(manifest.items.map((i) => i.entryId)).size).toBe(120);
  });

  it("preserves and locks existing compatible placements", () => {
    const manifest = compile([entry("port")], [], [feature("port", [[0.4, 0.6]])]);
    expect(manifest.items[0]).toMatchObject({ status: "placed", source: "existing", locked: true, approved: true, geometry: [[0.4, 0.6]] });
    expect(atlasV2ApprovedItems(manifest)).toHaveLength(0);
    const overridden = applyAtlasV2Overrides(manifest, { port: { geometry: [[0.9, 0.9]], locked: true, approved: true, excluded: false } });
    expect(overridden.items[0].geometry).toEqual([[0.4, 0.6]]);
  });

  it("omits secret, draft and other-realm records with explicit source counts", () => {
    const manifest = compile([
      entry("visible"), entry("secret", "settlement", { is_secret: true }),
      entry("draft", "settlement", { properties: { _public: true, _canon: false } }),
      entry("outside", "settlement", { realm_id: "another-world" }),
    ]);
    expect(manifest.items.map((i) => i.entryId)).toEqual(["visible"]);
    expect(manifest.sourceCounts).toEqual({ eligible: 1, secret: 1, nonCanonical: 1, otherRealm: 1 });
  });

  it("derives deterministic child candidates inside concave parent areas", () => {
    const polygon = [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.55, 0.9], [0.55, 0.45], [0.45, 0.45], [0.45, 0.9], [0.1, 0.9]];
    const manifest = compile(
      [entry("child"), entry("parent", "region")],
      [edge("child", "parent")],
      [{ ...feature("parent", polygon), kind: "area" }],
    );
    const child = manifest.items.find((i) => i.entryId === "child")!;
    expect(child).toMatchObject({ status: "candidate", source: "parent" });
    expect(child.geometry).toEqual([insideAnchor(polygon as [number, number][])]);
    const reversed = compile(
      [entry("child"), entry("parent", "region")],
      [edge("child", "parent")],
      [{ ...feature("parent", [...polygon].reverse()), kind: "area" }],
    );
    expect(reversed.items.find((i) => i.entryId === "child")?.geometry).toEqual(child.geometry);
  });

  it("resolves authored parents before children regardless of source row order", () => {
    const parent = entry("parent", "region", { body_text: "Current normalized map geometry: [[0.1,0.1],[0.9,0.1],[0.9,0.9],[0.1,0.9]]" });
    const manifest = compile([entry("child"), parent], [edge("child", "parent")]);
    expect(manifest.items.find((i) => i.entryId === "child")).toMatchObject({ status: "candidate", source: "parent", geometry: [[0.5, 0.5]] });
  });

  it("surfaces multiple parents, duplicate placements and impossible chronology as conflicts", () => {
    const parents = compile([entry("child"), entry("a", "region"), entry("b", "region")], [edge("child", "a"), edge("child", "b")]);
    expect(parents.items.find((i) => i.entryId === "child")?.status).toBe("conflict");
    const duplicate = compile([entry("port")], [], [feature("port", [[0.1, 0.1]], "one"), feature("port", [[0.2, 0.2]], "two")]);
    expect(duplicate.items[0].status).toBe("conflict");
    const chronology = compile(
      [entry("child", "settlement", { start_year: 50 }), entry("parent", "region", { start_year: 100 })],
      [edge("child", "parent")],
    );
    expect(chronology.items.find((i) => i.entryId === "child")).toMatchObject({ status: "conflict", reason: expect.stringMatching(/precedes/i) });
  });

  it("accepts only explicit normalized authored locators, not arbitrary prose coordinates", () => {
    const prose = compile([entry("port", "settlement", { body_text: "The harbour is at 0.2, 0.8 in the old map." })]);
    expect(prose.items[0]).toMatchObject({ status: "unresolved", geometry: null });
    const marker = compile([entry("port", "settlement", { body_text: "Some lore.\nCurrent normalized map anchor: X 0.25 Y 0.75" })]);
    expect(marker.items[0]).toMatchObject({ status: "candidate", source: "authored", geometry: [[0.25, 0.75]] });
    const line = compile([entry("road", "route", { body_text: "Current normalized map geometry: [[0,0],[0.5,0.5],[1,1]]" })]);
    expect(line.items[0]).toMatchObject({ status: "candidate", geometry: [[0, 0], [0.5, 0.5], [1, 1]] });
  });

  it("applies local manual review without changing canonical lore or existing records", () => {
    const manifest = compile([entry("port")]);
    const reviewed = applyAtlasV2Overrides(manifest, { port: { geometry: [[0.3, 0.7]], locked: true, approved: true, excluded: false } });
    expect(reviewed.items[0]).toMatchObject({ status: "candidate", source: "manual", locked: true, approved: true });
    expect(atlasV2ApprovedItems(reviewed)).toHaveLength(1);
    const excluded = applyAtlasV2Overrides(manifest, { port: { geometry: null, locked: false, approved: false, excluded: true } });
    expect(excluded.items[0].status).toBe("excluded");
    expect(atlasV2ApprovedItems(excluded)).toHaveLength(0);
  });

  it("uses stable per-map ownership keys for idempotent materialization", () => {
    expect(atlasV2FeatureKey("map-a", "entry", "settlement")).toBe("atlas-v2:map-a:entry:settlement");
    expect(atlasV2FeatureKey("map-a", "entry", "settlement")).not.toBe(atlasV2FeatureKey("map-b", "entry", "settlement"));
  });
});
