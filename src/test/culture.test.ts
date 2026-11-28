import { describe, expect, it } from "vitest";
import { CULTURE_FIELDS, mergeSuggested, toggleTrait, traitValues } from "@/lib/ek/culture";
import { cultureSectionIds } from "@/lib/ek/traits";
const f = (k: string) => { const field = CULTURE_FIELDS.find((x) => x.key === k); if (!field) throw new Error(`Missing ${k}`); return field; };
describe("culture traits", () => {
  it("single choice replaces", () => {
    const p = toggleTrait(toggleTrait([], f("Technology"), "Iron age"), f("Technology"), "Renaissance");
    expect(traitValues(p, "Technology")).toEqual(["Renaissance"]);
  });
  it("multi choice toggles", () => {
    let p = toggleTrait([], f("Markings"), "Tattoos"); p = toggleTrait(p, f("Markings"), "War paint");
    expect(traitValues(p, "Markings")).toEqual(["Tattoos", "War paint"]);
    expect(traitValues(toggleTrait(p, f("Markings"), "Tattoos"), "Markings")).toEqual(["War paint"]);
  });
  it("Spark never overwrites author choices", () => {
    const p = mergeSuggested([{ key: "Diet", value: "Herbivore" }], [{ key: "Diet", value: "Carnivore" }, { key: "Writing", value: "Runic" }, { key: "Nonsense", value: "x" }]);
    expect(traitValues(p, "Diet")).toEqual(["Herbivore"]);
    expect(traitValues(p, "Writing")).toEqual(["Runic"]);
    expect(p.find((x) => x.key === "Nonsense")).toBeUndefined();
  });
  it("hair colour, length and texture can be chosen independently", () => {
    let p = toggleTrait([], f("Hair"), "Copper");
    p = toggleTrait(p, f("Hair length"), "Waist-length");
    p = toggleTrait(p, f("Hair texture"), "Coiled");
    expect(traitValues(p, "Hair")).toEqual(["Copper"]);
    expect(traitValues(p, "Hair length")).toEqual(["Waist-length"]);
    expect(traitValues(p, "Hair texture")).toEqual(["Coiled"]);
  });
  it("eye colour and pupil shape do not overwrite each other", () => {
    const p = toggleTrait(toggleTrait([], f("Eyes"), "Heterochromia"), f("Pupil shape"), "Vertical slit");
    expect(traitValues(p, "Eyes")).toEqual(["Heterochromia"]);
    expect(traitValues(p, "Pupil shape")).toEqual(["Vertical slit"]);
  });
  it("skin texture, undertone and markings remain separate", () => {
    let p = toggleTrait([], f("Skin texture"), "Translucent");
    p = toggleTrait(p, f("Skin undertone"), "Cool");
    p = toggleTrait(p, f("Markings"), "Birthmarks");
    expect(traitValues(p, "Skin texture")).toEqual(["Translucent"]);
    expect(traitValues(p, "Skin undertone")).toEqual(["Cool"]);
    expect(traitValues(p, "Markings")).toEqual(["Birthmarks"]);
  });
  it("chest profile is optional and replacing it keeps unrelated facts", () => {
    const p = toggleTrait(toggleTrait([{ key: "Hair", value: "Braided" }], f("Chest / bust"), "Slight"), f("Chest / bust"), "Full");
    expect(traitValues(p, "Chest / bust")).toEqual(["Full"]);
    expect(traitValues(p, "Hair")).toEqual(["Braided"]);
    expect(traitValues(toggleTrait(p, f("Chest / bust"), "Full"), "Chest / bust")).toEqual([]);
  });
  it("humanoid species and characters offer the added appearance sections, dragons do not", () => {
    for (const type of ["character", "species"]) expect(cultureSectionIds({ name: "Moon folk", type, properties: [{ key: "Body form", value: "Humanoid" }] })).toEqual(["appearance", "hair", "eyes", "body", "skin", "diet", "society", "magic", "advancement"]);
    expect(cultureSectionIds({ name: "Dragon", type: "species", properties: [{ key: "Body form", value: "Dragon / wyrm" }] })).not.toContain("body");
  });
});
