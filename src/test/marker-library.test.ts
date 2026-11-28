import { describe, expect, it } from "vitest";
import { libraryLayer, libraryMarker, markerLayers, markerLink } from "@/lib/ek/marker-library";
import { lensOf } from "@/lib/ek/lenses";
import type { Layer } from "@/lib/ek/api";
import type { NavigationEntry } from "@/lib/ek/map-navigation";
import { duplicateMarker } from "@/lib/ek/marker-editing";
import { carryOver } from "@/lib/ek/ai/map-gen-client";
const wolf: NavigationEntry = { id: "wolf", project_id: "world", name: "Wolf", type: "fauna", summary: null, tags: [], properties: [{ key: "Token image", value: "world/tokens/wolf.webp" }] };
const layer = (patch: Partial<Layer> = {}): Layer => ({ id: "nature", project_id: "world", name: "Nature", category: "natural", color: "", visible: true, opacity: 1, locked: false, sort: 0, created_at: "", ...patch });
describe("canonical marker library", () => {
  it.each(["duplicate", "child copy"])("a new %s of legacy fauna picks Fauna without rewriting its source", (flow) => {
    const source = libraryMarker(wolf, "world", "map", "nature", [0.3, 0.4], 0);
    const copy = flow === "duplicate" ? duplicateMarker(source, 1000, 1000, 1, 1) : carryOver([source], [1, 0, 0, 0, 1, 0], "child", null)[0];
    const prepared = { ...copy, ...markerLink(copy, wolf, [layer(), layer({ id: "animals", category: "fauna" })]) };
    expect(prepared.layer_id).toBe("animals");
    expect(prepared.lore_entry_id).toBe("wolf");
    expect(source.layer_id).toBe("nature");
    expect(prepared.id).not.toBe(source.id);
  });
  it("Moon Fox chooses Fauna even with Settlements active", () => {
    const layers = [layer({ id: "towns", category: "settlements" }), layer({ id: "animals", category: "fauna" })];
    expect(libraryLayer(layers, lensOf("all"), { ...wolf, name: "Moon-Fox" }, "towns")?.id).toBe("animals");
  });
  it("Flora chooses its own layer even with another marker layer active", () => {
    expect(libraryLayer([layer(), layer({ id: "plants", category: "flora" })], lensOf("all"), { ...wolf, type: "flora" }, "nature")?.id).toBe("plants");
  });
  it.each(["fauna", "flora"])("does not bypass a locked or hidden %s layer", (type) => {
    for (const patch of [{ locked: true }, { visible: false }]) {
      expect(libraryLayer([layer(), layer({ id: type, category: type, ...patch })], lensOf("all"), { ...wolf, type }, "nature")).toBeUndefined();
    }
  });
  it("linking Moon Fox to a pin preserves its canonical token and chooses Fauna", () => {
    const feature = libraryMarker(wolf, "world", "map", "nature", [0.3, 0.4], 0);
    expect(markerLink(feature, wolf, [layer(), layer({ id: "animals", category: "fauna" })])).toEqual({ lore_entry_id: "wolf", layer_id: "animals", label: null, is_secret: false });
  });
  it("rejects linking fauna to a land outline rather than silently losing its token", () => {
    const feature = libraryMarker(wolf, "world", "map", "nature", [0.3, 0.4], 0);
    expect(() => markerLink({ ...feature, kind: "area" }, wolf, [layer()])).toThrow("needs a marker");
  });
  it("places three copies at distinct normalized positions with one lore reference and no copied artwork", () => {
    const points: [number, number][] = [[0.2, 0.3], [0.4, 0.6], [0.8, 0.7]];
    const features = points.map((p, i) => libraryMarker(wolf, "world", "map", "nature", p, i));
    expect(new Set(features.map((f) => f.id)).size).toBe(3);
    expect(features.map((f) => f.geometry[0])).toEqual(points);
    expect(features.map((f) => f.lore_entry_id)).toEqual(["wolf", "wolf", "wolf"]);
    expect(features.map((f) => f.style)).toEqual([{}, {}, {}]);
    expect(features.every((f) => f.label === null)).toBe(true);
  });
  it("supports fallback lore with no artwork without creating new lore", () => {
    expect(libraryMarker({ ...wolf, properties: [] }, "world", "map", "nature", [0.5, 0.5], 0).lore_entry_id).toBe("wolf");
  });
  it("marks placements of secret lore secret too", () => {
    expect(libraryMarker({ ...wolf, is_secret: true }, "world", "map", "nature", [0.5, 0.5], 0).is_secret).toBe(true);
  });
  it("rejects foreign lore and screen-pixel coordinates", () => {
    expect(() => libraryMarker(wolf, "other", "map", "nature", [0.2, 0.3], 0)).toThrow();
    expect(() => libraryMarker(wolf, "world", "map", "nature", [411, 765], 0)).toThrow();
    expect(() => libraryMarker(wolf, "world", "map", "nature", [NaN, 0.5], 0)).toThrow();
  });
  it("excludes locked, invisible, non-marker and lens-filtered layers", () => {
    const layers = [layer(), layer({ id: "locked", locked: true }), layer({ id: "hidden", visible: false }), layer({ id: "landmass", category: "landmass" }), layer({ id: "fog", category: "fog" })];
    expect(markerLayers(layers, lensOf("all")).map((l) => l.id)).toEqual(["nature"]);
    expect(markerLayers([layer()], lensOf("political"))).toEqual([]);
    expect(libraryLayer(layers, lensOf("all"), wolf, "locked")?.id).toBe("nature");
  });
  it("a fauna entry prefers the fauna layer over biomes or natural geography", () => {
    const layers = [layer(), layer({ id: "biomes", category: "biomes" }), layer({ id: "fauna", category: "fauna" })];
    expect(libraryLayer(layers, lensOf("all"), wolf, "")?.id).toBe("fauna");
    expect(libraryLayer(layers, lensOf("physical"), wolf, "")?.id).toBe("fauna");
  });
  it("a flora entry prefers the flora layer", () => {
    const fern: NavigationEntry = { ...wolf, id: "fern", name: "Fern", type: "flora" };
    const layers = [layer(), layer({ id: "flora", category: "flora" })];
    expect(libraryLayer(layers, lensOf("all"), fern, "")?.id).toBe("flora");
  });
});