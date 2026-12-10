import { describe, expect, it } from "vitest";
import { repeatedLoreFields,removeIdenticalLoreFields,genericEditorFields, specialistEditorKeys, speciesQuestionOwnsField, splitCharacterCultureSections } from "@/lib/ek/lore-editor-fields";
import { templateFields, propValue } from "@/lib/ek/blueprints";
import { TRAIT_GROUPS } from "@/lib/ek/traits";
import { CHARACTER_FIELDS } from "@/lib/ek/visual-lore";

describe("lore editing field ownership", () => {
  it("keeps character and ruler personality facts in their dedicated editor", () => {
    for (const type of ["character", "ruler"]) {
      const owned = specialistEditorKeys(type, ["Species", ...CHARACTER_FIELDS.map(f => f.key)], [], []);
      const fields = templateFields(type, ["Desire", "Flaw & fear", "Mannerisms & speech", "Biases & prejudices", "Custom note"]);
      expect(genericEditorFields(fields, owned)).not.toEqual(fields);
      for (const key of ["Desire", "Flaw & fear", "Mannerisms & speech", "Biases & prejudices", "Age", "Species"]) {
        expect(owned).toContain(key);
        expect(genericEditorFields(fields, owned)).not.toContain(key);
      }
      expect(genericEditorFields(fields, owned)).toContain("Custom note");
    }
  });

  it("uses the existing attribute controls rather than a duplicate text input", () => {
    for (const [type, overlap, unique] of [
      ["flora", "Habitat", "Appearance"],
      ["artefact", "Attunement", "Powers"],
      ["deity", "Domain", "Symbol"],
      ["magic", "Source", "Limitations"],
      ["magic", "Cost", "Limitations"],
    ] as const) {
      const owned = specialistEditorKeys(type, [], TRAIT_GROUPS[type] ?? [], []);
      const fields = templateFields(type, [overlap, "Custom note"]);
      const remaining = genericEditorFields(fields, owned);
      expect(remaining).not.toContain(overlap);
      expect(remaining).toContain(unique);
      expect(remaining).toContain("Custom note");
      expect(fields).toContain(overlap);
      expect(propValue([{ key: overlap, value: "Existing custom value" }], overlap)).toBe("Existing custom value");
    }
  });

  it("only reserves attribute keys with an applicable editor; preserves custom keys exactly", () => {
    const keys = specialistEditorKeys("flora", [], [{ key: "Habitat" }], [], () => false);
    expect(genericEditorFields(["Habitat", "habitat", "Other"], keys)).toEqual(["Habitat", "habitat", "Other"]);
    expect(genericEditorFields(["Habitat", "habitat", "Other"], ["Habitat"])).toEqual(["habitat", "Other"]);
  });

  it("reserves culture fields only when the matching section is present", () => {
    expect(specialistEditorKeys("species", [], [], ["diet"])).toContain("Diet");
    expect(specialistEditorKeys("species", [], [], [])).not.toContain("Diet");
  });
});

describe("species and physical field ownership", () => {
  it("keeps questionnaire traits in the species editor without removing unrelated options", () => {
    expect(speciesQuestionOwnsField("species","Diet")).toBe(true);
    expect(speciesQuestionOwnsField("species","Covering")).toBe(true);
    expect(speciesQuestionOwnsField("species","Eye shape")).toBe(true);
    expect(speciesQuestionOwnsField("species","Breath & element")).toBe(false);
    expect(speciesQuestionOwnsField("character","Diet")).toBe(false);
  });
  it("separates physical and societal sections with no duplicate sections", () => {
    const sections=["appearance","hair","eyes","body","skin","diet","society","magic","advancement"];
    const split=splitCharacterCultureSections(sections);
    expect(split.biology).toEqual(sections.slice(0,6));
    expect(split.society).toEqual(sections.slice(6));
    expect([...split.biology,...split.society]).toEqual(sections);
  });
});

it("removes only identical ordinary rows, retaining conflicting values, case and private state",()=>{const a={key:"Habitat",value:"Forest"},b={key:"Habitat",value:"Marsh"},c={key:"habitat",value:"Forest"},internal={key:"_canon_status",value:"draft"},p=[a,a,b,c,internal,internal];expect(removeIdenticalLoreFields(p)).toEqual([a,b,c,internal,internal]);expect(repeatedLoreFields(p)).toEqual([{key:"Habitat",values:["Forest","Marsh"],redundant:1,conflict:true}]);expect(genericEditorFields(["Population","Population","Habitat"],["Habitat"])).toEqual(["Population"]);});
