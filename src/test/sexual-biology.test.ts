import { describe, expect, it } from "vitest";
import {
  activePacks,
  applicableFields,
  DEEP_PACKS,
  deepKey,
  enablePack,
  MATURE_BASELINE_FIELDS,
  matureBaselineHints,
  packsFor,
  resolveDeepField,
  resolvedDeepProperties,
  SPECIES_KEY,
} from "@/lib/ek/deep-dive";
import { artworkPrompt, describingFacts } from "@/lib/ek/archetypes";
import { figurePrompt } from "@/lib/ek/culture";
import { inheritedSpeciesFacts, visualLoreContext } from "@/lib/ek/visual-lore";

const pack = DEEP_PACKS.find((p) => p.id === "sexual-biology")!;
const mature = DEEP_PACKS.find((p) => p.id === "mature-anatomy")!;
const fld = (id: string) => pack.fields.find((f) => f.id === id)!;
const key = (id: string) => deepKey("sexual-biology", id);
const folk = {
  id: "s",
  name: "Moon folk",
  type: "species",
  properties: [
    { key: key("mammary-configuration"), value: "Two pairs, Rows along the torso" },
    { key: key("primary-organs"), value: "Sheath, Knotted" },
    { key: key("size-norms"), value: "Males 15–20 cm" },
    { key: key("reproductive-cycle"), value: "Seasonal heat" },
  ],
};
const variant = {
  id: "v",
  name: "Tide folk",
  type: "species",
  properties: [{ key: key("reproductive-cycle"), value: "Moon-bound" }],
};
const parents = new Map([["v", "s"]]);

describe("species sexual biology baseline", () => {
  it("is an opt-in, adult-only box for species and people that inherits from the species", () => {
    expect(pack.core ?? []).toEqual([]);
    expect(pack.baseline).toBe("species");
    for (const type of ["species", "character", "ruler"])
      expect(packsFor(type).map((p) => p.id)).toContain("sexual-biology");
    for (const type of ["fauna", "flora", "civilisation", "settlement"])
      expect(packsFor(type).map((p) => p.id)).not.toContain("sexual-biology");
    expect(activePacks([], "species")).not.toContain("sexual-biology");
    expect(activePacks([], "character")).not.toContain("sexual-biology");
    expect(pack.fields.every((f) => !f.personal && !f.individual)).toBe(true);
    expect(pack.fields.every((f) => f.adult)).toBe(true);
  });
  it("covers the requested reusable facts", () => {
    expect(pack.fields.map((f) => f.id)).toEqual(
      expect.arrayContaining([
        "mammary-configuration",
        "mammary-form",
        "primary-organs",
        "organ-function",
        "size-norms",
        "intimate-dimorphism",
        "reproductive-cycle",
        "heat-signals",
        "gestation",
        "fertility",
        "erogenous-zones",
        "fluids-scent",
        "compatibility",
        "mating-behaviour",
        "magical-variations",
        "variation",
      ]),
    );
  });
  it("uses no youth language in any option", () => {
    const youth =
      /\b(young|teen|child|kid|school|loli|shota|petite|minor|underage|preteen|infant|toddler|juvenile)\b/i;
    for (const f of pack.fields)
      for (const option of f.options ?? []) expect(option, f.id + ":" + option).not.toMatch(youth);
  });
  it("characters inherit species facts, override personally, and clearing returns to the baseline", () => {
    const props = [{ key: SPECIES_KEY, value: "s" }];
    expect(resolveDeepField(props, pack, fld("reproductive-cycle"), [folk], true)).toMatchObject({
      value: "Seasonal heat",
      inherited: true,
      source: "Moon folk",
    });
    const own = [...props, { key: key("reproductive-cycle"), value: "Always fertile" }];
    expect(resolveDeepField(own, pack, fld("reproductive-cycle"), [folk], true)).toMatchObject({
      value: "Always fertile",
      inherited: false,
    });
  });
  it("is hidden for characters who read under 18 without deleting the species facts", () => {
    const props = [
      { key: SPECIES_KEY, value: "s" },
      { key: "Age", value: "16" },
    ];
    expect(applicableFields(props, pack, "character", [folk])).toEqual([]);
    expect(
      applicableFields(
        [
          { key: SPECIES_KEY, value: "s" },
          { key: "Age", value: "300" },
        ],
        pack,
        "character",
        [folk],
      ).length,
    ).toBe(pack.fields.length);
  });
  it("variants inherit from the parent species and characters read through the variant", () => {
    const lineage = { selfId: "v", parents };
    expect(
      resolveDeepField(
        variant.properties,
        pack,
        fld("primary-organs"),
        [folk, variant],
        false,
        lineage,
      ).value,
    ).toBe("Sheath, Knotted");
    expect(
      resolveDeepField(
        variant.properties,
        pack,
        fld("reproductive-cycle"),
        [folk, variant],
        false,
        lineage,
      ).value,
    ).toBe("Moon-bound");
    const character = [{ key: SPECIES_KEY, value: "v" }];
    expect(
      resolveDeepField(character, pack, fld("primary-organs"), [folk, variant], true, { parents }),
    ).toMatchObject({ value: "Sheath, Knotted", source: "Moon folk" });
    expect(
      resolveDeepField(character, pack, fld("reproductive-cycle"), [folk, variant], true, {
        parents,
      }),
    ).toMatchObject({ value: "Moon-bound", source: "Tide folk" });
  });
  it("mature anatomy shows the species baseline beside each personal field without inheriting it", () => {
    expect(Object.keys(MATURE_BASELINE_FIELDS).sort()).toEqual(
      mature.fields.map((f) => f.id).sort(),
    );
    for (const ids of Object.values(MATURE_BASELINE_FIELDS))
      for (const id of ids)
        expect(
          pack.fields.some((f) => f.id === id),
          id,
        ).toBe(true);
    const props = [{ key: SPECIES_KEY, value: "s" }];
    expect(matureBaselineHints(props, "breast-size", [folk])).toEqual([
      {
        id: "mammary-configuration",
        label: "Mammary configuration",
        value: "Two pairs, Rows along the torso",
        source: "Moon folk",
      },
    ]);
    expect(matureBaselineHints(props, "length", [folk]).map((h) => h.value)).toEqual([
      "Males 15–20 cm",
    ]);
    expect(matureBaselineHints([], "dick-type", [folk])).toEqual([]);
    const personal = resolveDeepField(
      props,
      mature,
      mature.fields.find((f) => f.id === "length")!,
      [folk],
      true,
    );
    expect(personal.value).toBe("");
  });
  it("reaches writing context only when the box is shown", () => {
    const character = {
      id: "c",
      name: "Ash",
      type: "character",
      properties: [
        { key: SPECIES_KEY, value: "s" },
        { key: "Age", value: "30" },
      ],
    };
    expect(
      resolvedDeepProperties(character, [folk]).some((p) =>
        p.key.startsWith(deepKey("sexual-biology", "")),
      ),
    ).toBe(false);
    const shown = {
      ...character,
      properties: enablePack(character.properties, "sexual-biology", true, "character"),
    };
    expect(resolvedDeepProperties(shown, [folk])).toContainEqual({
      key: key("reproductive-cycle"),
      value: "Seasonal heat",
    });
  });
  it("never reaches image prompts or visual species defaults", () => {
    const entry = {
      name: "Moon folk",
      type: "species",
      properties: [...folk.properties, { key: "Hair length", value: "Waist-length" }],
    };
    for (const prompt of [
      artworkPrompt(entry),
      figurePrompt(entry, ""),
      visualLoreContext(entry),
    ]) {
      expect(prompt).not.toContain("Rows along the torso");
      expect(prompt).not.toContain("Seasonal heat");
    }
    expect(describingFacts(entry.properties)).toEqual({ "Hair length": "Waist-length" });
    expect(
      inheritedSpeciesFacts([], { ...entry, properties: entry.properties }).map((p) => p.key),
    ).toEqual(["Hair length"]);
  });
});
