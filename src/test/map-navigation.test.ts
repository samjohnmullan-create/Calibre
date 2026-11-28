import { describe, expect, it } from "vitest";
import { MAP_CONTENT, availableFilters, contentArtwork, filterContent, initialContentNavigation, navigateContent, permittedContent, sectionEntries, type NavigationEntry } from "@/lib/ek/map-navigation";

const fauna: NavigationEntry = { id: "wolf", project_id: "world", type: "fauna", name: "Forest wolf", summary: "A pack hunter", tags: ["forest", "predator"], properties: [{ key: "Habitat", value: "Forest, Mountains" }, { key: "Diet", value: "Carnivore" }, { key: "Movement", value: "Walks" }, { key: "Token image", value: "world/tokens/wolf.webp" }] };
const deer: NavigationEntry = { ...fauna, id: "deer", name: "Deer", tags: ["forest"], properties: [{ key: "Habitat", value: "Forest" }, { key: "Diet", value: "Herbivore" }] };
const section = (cat: string, sub: string) => MAP_CONTENT.find((c) => c.id === cat)?.sections.find((s) => s.id === sub);
describe("map content rules", () => {
  it("includes unclassified settlements and historical locations only from existing facts", () => {
    const town = { ...fauna, id: "town", type: "settlement", properties: [] };
    const ruin = { ...town, id: "ruin", properties: [{ key: "Condition", value: "Ruined" }] };
    expect(sectionEntries([town, ruin, fauna], section("places", "settlements"), []).map((e) => e.id)).toEqual(["town", "ruin"]);
    expect(sectionEntries([town, ruin], section("history", "historical-locations"), []).map((e) => e.id)).toEqual(["ruin"]);
  });
  it("Nature > Fauna includes only canonical fauna, without reclassifying species", () => {
    expect(sectionEntries([fauna, { ...fauna, id: "species", type: "species" }], section("nature", "fauna"), []).map((e) => e.id)).toEqual(["wolf"]);
  });
  it("combines independent habitat, diet and custom-tag filters with search", () => {
    expect(filterContent([fauna, deer], "wolf", { Habitat: "forest", Diet: "Carnivore", Tags: "predator" }).map((e) => e.id)).toEqual(["wolf"]);
    expect(filterContent([fauna, deer], "", { Habitat: "Mountains", Diet: "Herbivore" })).toEqual([]);
  });
  it("offers only metadata actually present, preserving habitat text rather than inferring land/water/air", () => {
    const filters = availableFilters([fauna, deer]);
    expect(filters.find((f) => f.key === "Habitat")?.values).toEqual(["Forest", "Mountains"]);
    expect(filters.find((f) => f.key === "Diet")?.values).toEqual(["Carnivore", "Herbivore"]);
    expect(filters.some((f) => f.key === "Route kind")).toBe(false);
  });
  it("filters creatures by ticked temperament, habits, rarity and size traits", () => {
    const fox = { ...fauna, id: "fox", name: "Moon fox", properties: [{ key: "Temperament", value: "Skittish" }, { key: "Habits", value: "Nocturnal" }, { key: "Rarity", value: "Rare" }, { key: "Size", value: "Small" }] };
    const wolf = { ...fauna, properties: [...fauna.properties as object[], { key: "Temperament", value: "Pack hunter" }, { key: "Habits", value: "Diurnal" }, { key: "Rarity", value: "Common" }, { key: "Size", value: "Large" }] as NavigationEntry["properties"] };
    expect(filterContent([fox, wolf], "", { Temperament: "Skittish" }).map((e) => e.id)).toEqual(["fox"]);
    expect(filterContent([fox, wolf], "", { Habits: "Nocturnal", Rarity: "Rare" }).map((e) => e.id)).toEqual(["fox"]);
    expect(filterContent([fox, wolf], "", { Size: "Large", Habits: "Nocturnal" })).toEqual([]);
    const filters = availableFilters([fox, wolf]);
    expect(filters.find((f) => f.key === "Temperament")?.values).toEqual(["Pack hunter", "Skittish"]);
    expect(filters.find((f) => f.key === "Rarity")?.values).toEqual(["Common", "Rare"]);
  });
  it("excludes secret and foreign-world entries before search and filter discovery", () => {
    const input = [fauna, { ...deer, is_secret: true, name: "Secret deer", tags: ["secret-only"] }, { ...deer, id: "foreign", project_id: "other" }];
    const safe = permittedContent(input, "world", false);
    expect(safe.map((e) => e.id)).toEqual(["wolf"]);
    expect(filterContent(safe, "secret", {})).toEqual([]);
    expect(availableFilters(safe).find((f) => f.key === "Tags")?.values).not.toContain("secret-only");
    expect(permittedContent(input, "world", true).length).toBe(2);
  });
  it("uses saved classification, not names, to distinguish cities from villages", () => {
    const city = { ...fauna, id: "city", type: "settlement", properties: [{ key: "Settlement tier", value: "Walled city" }] };
    const town = { ...city, id: "town", name: "City of ghosts", properties: [{ key: "Settlement type", value: "Village" }] };
    expect(sectionEntries([city, town], section("places", "cities"), []).map((e) => e.id)).toEqual(["city"]);
    expect(sectionEntries([city, town], section("places", "towns"), []).map((e) => e.id)).toEqual(["town"]);
  });
  it("shows empty unsupported classifications and derives linked entries from existing features", () => {
    expect(sectionEntries([fauna], section("history", "battles"), [])).toEqual([]);
    expect(sectionEntries([fauna, deer], section("lore", "linked"), [{ id: "pin", lore_entry_id: "wolf", kind: "marker", label: null }]).map((e) => e.id)).toEqual(["wolf"]);
  });
  it("retains canonical artwork references without changing input or creating anything", () => {
    const snapshot = JSON.stringify(fauna);
    expect(contentArtwork(fauna).token).toBe("world/tokens/wolf.webp");
    sectionEntries([fauna], section("nature", "fauna"), []); filterContent([fauna], "", {});
    expect(JSON.stringify(fauna)).toBe(snapshot);
  });
  it("remembers recent category navigation without map actions", () => {
    const nature = navigateContent(initialContentNavigation(), "nature", "fauna");
    const home = navigateContent(nature, null);
    expect(home.recent).toEqual(["nature/fauna"]);
    expect(navigateContent(home, "nature", "fauna").section).toBe("fauna");
  });
});