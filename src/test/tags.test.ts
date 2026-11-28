import { describe, expect, it } from "vitest";
import { addTag, derivedTags, normaliseTag, presetTags, suggestedTags, tagCompletions, worldTagCounts } from "@/lib/ek/tags";

describe("tags", () => {
  it("normalises to short lowercase hyphenated words", () => {
    expect(normaliseTag("  #Apex Predator ")).toBe("apex-predator");
    expect(normaliseTag("Lithivore (eats stone)")).toBe("lithivore");
    expect(normaliseTag("Dragon's Hoard & Lair")).toBe("dragons-hoard-and-lair");
    expect(normaliseTag("###")).toBe("");
  });
  it("never adds the same tag twice", () => {
    expect(addTag(["apex-predator"], "Apex predator")).toEqual(["apex-predator"]);
    expect(addTag(["a"], "Flying")).toEqual(["a", "flying"]);
  });
  it("derives a dragon's tags from what the author chose", () => {
    const dragon = { name: "Vermithrax", type: "species", summary: "red dragons", properties: [
      { key: "Movement", value: "Walks, Flies" }, { key: "Breath & element", value: "Fire" }, { key: "Size", value: "Colossal" }, { key: "Rarity", value: "Common" },
    ] };
    expect(derivedTags(dragon)).toEqual(["draconic", "colossal", "fire-breather", "flying"]);
  });
  it("offers type-specific presets", () => {
    expect(presetTags({ name: "Ashford", type: "settlement", summary: null, properties: [] })).toContain("trade-hub");
    expect(presetTags({ name: "Wyrm", type: "fauna", summary: null, properties: [] })).toContain("apex-predator");
  });
  it("counts world tags and completes from them", () => {
    const world = worldTagCounts([{ tags: ["port", "capital"] }, { tags: ["port"] }, { tags: null }]);
    expect(world).toEqual([{ tag: "port", count: 2 }, { tag: "capital", count: 1 }]);
    expect(tagCompletions("po", world, [])).toEqual([{ tag: "port", count: 2 }]);
    expect(tagCompletions("po", world, ["port"])).toEqual([]);
  });
  it("suggestions skip tags already on the entry", () => {
    const s = suggestedTags({ name: "Ashford", type: "settlement", summary: null, properties: [] }, ["capital"], []);
    expect(s).not.toContain("capital");
    expect(s.length).toBeGreaterThan(0);
  });
});
