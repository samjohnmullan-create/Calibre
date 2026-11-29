import { describe, expect, it } from "vitest";
import { artworkKind, artworkPrompt, artworkSpec, bodyForm, describingFacts, dossierFor, isHumanoid, loreClothing, vitals } from "@/lib/ek/archetypes";
import { cultureSectionIds, traitGroupsFor, traitKeys } from "@/lib/ek/traits";

const dragon = { name: "Vermithrax", type: "species", summary: "Great red dragons of the Ash Peaks", properties: [] };

describe("archetypes", () => {
  it("a dragon species is a creature, never a dressed humanoid figure", () => {
    expect(bodyForm(dragon)).toBe("Dragon / wyrm");
    expect(isHumanoid(dragon)).toBe(false);
    expect(artworkKind(dragon)).toBe("creature");
    const prompt = artworkPrompt(dragon);
    expect(prompt).toMatch(/no clothing, no armour, no wraps/);
    expect(prompt).not.toMatch(/undergarment|A-pose, arms/);
  });
  it("the author's chosen body form wins over the guess", () => {
    expect(bodyForm({ ...dragon, properties: [{ key: "Body form", value: "Humanoid" }] })).toBe("Humanoid");
    expect(bodyForm({ name: "Elves", type: "species", summary: null, properties: [{ key: "Body form", value: "Avian" }] })).toBe("Avian");
  });
  it("a person's name alone never makes them a creature", () => {
    expect(bodyForm({ name: "Grey Wolf", type: "character", summary: "A ranger of the north", properties: [] })).toBe("Humanoid");
    expect(bodyForm({ name: "Smaug", type: "character", summary: "The last great dragon under the mountain", properties: [] })).toBe("Dragon / wyrm");
  });
  it("dragon-folk and other described peoples stay humanoid", () => {
    expect(bodyForm({ name: "Dragon folk", type: "species", summary: "Scaled people", properties: [] })).toBe("Humanoid");
  });
  it("fauna are never people, even if marked humanoid", () => {
    const ape = { name: "Ridge ape", type: "fauna", summary: null, properties: [{ key: "Body form", value: "Humanoid" }] };
    expect(bodyForm(ape)).toBe("Beast");
    expect(artworkKind(ape)).toBe("creature");
  });
  it("every kind of entry gets its own Spark artwork", () => {
    const kind = (type: string) => artworkKind({ name: "X", type, summary: null, properties: [] });
    expect(kind("character")).toBe("portrait");
    expect(kind("flora")).toBe("botanical");
    expect(kind("artefact")).toBe("relic");
    expect(kind("deity")).toBe("divine");
    expect(kind("settlement")).toBe("architecture");
    expect(kind("region")).toBe("landscape");
    expect(kind("civilisation")).toBe("culture");
    expect(kind("event")).toBe("scene");
    expect(kind("faction")).toBe("emblem");
    expect(kind("idea")).toBe("illustration");
    expect(artworkSpec({ name: "X", type: "fauna", summary: null, properties: [] }).transparent).toBe(true);
  });
  it("Spark reads the entry's own facts but never file paths or layouts", () => {
    const facts = describingFacts([{ key: "Size", value: "Colossal" }, { key: "Figure image", value: "p/figures/1.webp" }, { key: "Wardrobe", value: "{\"slots\":{}}" }, { key: "_layout", value: "x" }]);
    expect(facts).toEqual({ Size: "Colossal" });
    expect(artworkPrompt({ ...dragon, properties: [{ key: "Size", value: "Colossal" }] }, "coiled on gold")).toContain("Colossal");
  });
  it("creature species use creature traits and drop the wardrobe-bearing culture sections", () => {
    expect(traitKeys(dragon)).toContain("Breath & element");
    expect(cultureSectionIds(dragon)).toEqual([]);
    const sapient = { ...dragon, properties: [{ key: "Intelligence", value: "Ancient & wise" }] };
    expect(cultureSectionIds(sapient)).toEqual(["society", "magic", "advancement"]);
    expect(cultureSectionIds({ name: "Elves", type: "species", summary: null, properties: [] })).toContain("appearance");
    expect(traitGroupsFor({ name: "Elves", type: "species", summary: null, properties: [] })).toEqual([]);
  });
  it("dossiers are specific to the type and show only filled facts", () => {
    expect(dossierFor(dragon, "Species").title).toBe("Creature dossier");
    expect(dossierFor({ name: "Ashford", type: "settlement", summary: null, properties: [] }, "Town").title).toBe("Town record");
    expect(vitals({ ...dragon, properties: [{ key: "Size", value: "Colossal" }] }, "Species")).toEqual([{ key: "Body form", value: "Dragon / wyrm" }, { key: "Size", value: "Colossal" }]);
  });
});

describe("photoreal portrait clothing", () => {
  const person = { name: "Mara", type: "character", summary: "A ferry pilot", properties: [] as { key: string; value: string }[] };
  it("reads clothing only from the entry's own wardrobe design", () => {
    expect(loreClothing(person.properties)).toBe("");
    const properties = [{ key: "Wardrobe design", value: JSON.stringify({ slots: { torso: "grey wool sweater", feet: "rubber boots" }, brief: "worn and practical" }) }];
    expect(loreClothing(properties)).toBe("Torso: grey wool sweater; Feet: rubber boots; worn and practical");
  });
  it("drops the fantasy stock wording only when photo rules are supplied", () => {
    expect(artworkPrompt(person)).toContain("generic fantasy stock");
    expect(artworkPrompt(person, "", "Real camera photograph")).toContain("generic stock imagery");
    expect(artworkPrompt(person, "", "Real camera photograph")).not.toContain("Painted fantasy");
  });
});
