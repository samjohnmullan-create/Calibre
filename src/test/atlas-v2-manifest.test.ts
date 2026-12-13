// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  applyAtlasV2Overrides,
  atlasV2ApprovedItems,
  atlasV2FeatureKey,
  atlasV2OwnedFeature,
  atlasV2Style,
  compileAtlasV2Manifest,
  parseAtlasV2Geometry,
  readAtlasV2AuthoredGeometry,
  type AtlasV2Entry,
  type AtlasV2Feature,
} from "@/lib/ek/atlas-v2-manifest";
import { pointInPolygon, type Pt } from "@/lib/ek/geometry";
const entry = (
  id: string,
  type: string,
  realm_id: string | null = "world",
  body_text = "",
): AtlasV2Entry => ({ id, name: id, type, realm_id, body_text });
const link = (source_id: string, target_id: string) => ({
  source_id,
  target_id,
  rel_type: "located_within",
  valid_from: null,
  valid_to: null,
});
const feature = (
  id: string,
  lore_entry_id: string,
  kind: string,
  geometry: Pt[],
  style: unknown = {},
): AtlasV2Feature => ({
  id,
  lore_entry_id,
  kind,
  geometry,
  valid_from: null,
  valid_to: null,
  style,
});
const area: Pt[] = [
  [0.1, 0.1],
  [0.9, 0.1],
  [0.9, 0.9],
  [0.1, 0.9],
];
describe("Atlas V2 placement manifest", () => {
  it("compiles hundreds of entries without the legacy 40-item cap", () => {
    const entries = [
      entry("world", "world"),
      ...Array.from({ length: 120 }, (_, i) =>
        entry(
          `settlement-${i}`,
          "settlement",
          "world",
          `Current normalized map anchor: X 0.${String((i % 90) + 1).padStart(2, "0")} Y 0.5`,
        ),
      ),
    ];
    const manifest = compileAtlasV2Manifest({
      mapId: "map",
      realmId: "world",
      entries,
      edges: [],
      features: [],
    });
    expect(manifest.items).toHaveLength(120);
    expect(manifest.items.every((i) => i.status === "candidate" && i.source === "authored")).toBe(
      true,
    );
    const approved = Object.fromEntries(
      manifest.items.map((i) => [
        i.entryId,
        { geometry: i.geometry, locked: true, approved: true, excluded: false },
      ]),
    );
    expect(atlasV2ApprovedItems(applyAtlasV2Overrides(manifest, approved))).toHaveLength(120);
  });
  it("preserves existing placements and excludes secret, draft and unrelated realms", () => {
    const entries = [
      entry("world", "world"),
      entry("saved", "settlement"),
      { ...entry("secret", "settlement"), is_secret: true },
      { ...entry("draft", "settlement"), properties: [{ key: "_canon_status", value: "draft" }] },
      entry("other", "settlement", "other"),
      entry("unknown", "landmark"),
    ];
    const manifest = compileAtlasV2Manifest({
      mapId: "map",
      realmId: "world",
      entries,
      edges: [],
      features: [feature("f", "saved", "marker", [[0.4, 0.5]])],
    });
    expect(manifest.items).toHaveLength(2);
    expect(manifest.items.find((i) => i.entryId === "saved")).toMatchObject({
      status: "placed",
      locked: true,
      approved: true,
      featureId: "f",
    });
    expect(manifest.items.find((i) => i.entryId === "unknown")?.status).toBe("unresolved");
    expect(manifest.sourceCounts).toEqual({ secret: 1, draft: 1, otherRealm: 1 });
  });
  it("uses permanent containment for deterministic parent candidates and keeps points inside concave parents", () => {
    const concave: Pt[] = [
      [0.1, 0.1],
      [0.9, 0.1],
      [0.9, 0.9],
      [0.55, 0.9],
      [0.55, 0.45],
      [0.45, 0.45],
      [0.45, 0.9],
      [0.1, 0.9],
    ];
    const entries = [
      entry("world", "world"),
      entry("child", "settlement", null),
      entry(
        "parent",
        "region",
        "world",
        `Current normalized map geometry: ${JSON.stringify(concave)}`,
      ),
    ];
    const manifest = compileAtlasV2Manifest({
      mapId: "map",
      realmId: "world",
      entries,
      edges: [link("child", "parent")],
      features: [],
    });
    const child = manifest.items.find((i) => i.entryId === "child");
    expect(child).toMatchObject({
      status: "candidate",
      source: "parent",
      parentId: "parent",
      realmId: "world",
    });
    expect(pointInPolygon(child!.geometry![0], concave)).toBe(true);
  });
  it("reports multiple parents, conflicting placements and impossible dates instead of guessing", () => {
    const entries = [
      entry("world", "world"),
      entry("a", "region"),
      entry("b", "region"),
      entry("child", "settlement"),
      { ...entry("dates", "road"), start_year: 20, end_year: 10 },
    ];
    const manifest = compileAtlasV2Manifest({
      mapId: "map",
      realmId: "world",
      entries,
      edges: [link("child", "a"), link("child", "b")],
      features: [
        feature("1", "child", "marker", [[0.2, 0.2]]),
        feature("2", "child", "marker", [[0.3, 0.3]]),
      ],
    });
    expect(manifest.items.find((i) => i.entryId === "child")?.status).toBe("conflict");
    expect(manifest.items.find((i) => i.entryId === "dates")?.status).toBe("conflict");
  });
  it("accepts only explicit current normalized authored geometry", () => {
    expect(
      readAtlasV2AuthoredGeometry("Current normalized map anchor: X 0.25 Y 0.75", "settlement"),
    ).toEqual([[0.25, 0.75]]);
    expect(
      readAtlasV2AuthoredGeometry("The city is at X 0.25 Y 0.75 in an old map.", "settlement"),
    ).toBeNull();
    expect(
      readAtlasV2AuthoredGeometry("Current normalized map geometry: [[0,0],[1,0],[1,1]]", "region"),
    ).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
    ]);
    expect(
      parseAtlasV2Geometry("route", [
        [0, 0],
        [1, 1],
      ]),
    ).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });
  it("applies manual review without overriding existing or conflict records", () => {
    const entries = [
      entry("world", "world"),
      entry("saved", "settlement"),
      entry("new", "settlement"),
    ];
    const manifest = compileAtlasV2Manifest({
      mapId: "map",
      realmId: "world",
      entries,
      edges: [],
      features: [feature("f", "saved", "marker", [[0.4, 0.5]])],
    });
    const reviewed = applyAtlasV2Overrides(manifest, {
      saved: { geometry: [[0.9, 0.9]], locked: false, approved: false, excluded: false },
      new: { geometry: [[0.2, 0.3]], locked: true, approved: true, excluded: false },
    });
    expect(reviewed.items.find((i) => i.entryId === "saved")?.geometry).toEqual([[0.4, 0.5]]);
    expect(reviewed.items.find((i) => i.entryId === "new")).toMatchObject({
      source: "manual",
      locked: true,
      approved: true,
      status: "candidate",
    });
    expect(reviewed.hash).not.toBe(manifest.hash);
  });
  it("uses stable V2 ownership keys for safe retry reconciliation", () => {
    const item = { entryId: "entry", kind: "settlement" as const, source: "manual" as const };
    const style = atlasV2Style("map", item, "hash");
    expect(atlasV2OwnedFeature({ style })).toBe(atlasV2FeatureKey("map", "entry", "settlement"));
    expect(atlasV2OwnedFeature({ style: { fill: 0.2 } })).toBeNull();
  });
});
