import { describe, it, expect } from "vitest";
import { toggleTrait, selected, groupOptions, TRAIT_GROUPS, traitTemplate } from "@/lib/ek/traits";
import { resourcesOf } from "@/lib/ek/economy";
import { templateFields } from "@/lib/ek/blueprints";

describe("traits", () => {
  it("toggles options on and off, removing empty groups", () => {
    let p = toggleTrait([{ key: "Habitat", value: "Bog" }], "Diet", "Carnivore");
    p = toggleTrait(p, "Diet", "Scavenger");
    expect(selected(p, "Diet")).toEqual(["Carnivore", "Scavenger"]);
    p = toggleTrait(toggleTrait(p, "Diet", "carnivore"), "Diet", "Scavenger");
    expect(p).toEqual([{ key: "Habitat", value: "Bog" }]);
  });
  it("offers world-saved and entry-only custom options after presets", () => {
    const g = TRAIT_GROUPS.fauna[0];
    const opts = groupOptions(g, [{ key: "Diet", value: "Moonlight" }], [traitTemplate("Diet", "Souls")]);
    expect(opts.slice(-2)).toEqual(["Souls", "Moonlight"]);
  });
  it("harvested goods feed the map economy", () => {
    expect(resourcesOf([{ key: "Harvested goods", value: "Timber, Grapes" }])).toEqual(["timber", "vineyard"]);
  });
  it("custom trait options never appear as blueprint fields", () => {
    const fields = templateFields("flora", [traitTemplate("Effects", "Glows"), "Smell"]);
    expect(fields).toContain("Smell");
    expect(fields.some((f) => f.startsWith("trait:"))).toBe(false);
  });
  it("offers habitat tick-boxes for fauna and flora that feed map filters", () => {
    expect(TRAIT_GROUPS.fauna.some((g) => g.key === "Habitat")).toBe(true);
    expect(TRAIT_GROUPS.flora.some((g) => g.key === "Habitat")).toBe(true);
  });
  it("offers domain, attunement and magic source/cost groups", () => {
    expect(TRAIT_GROUPS.deity.some((g) => g.key === "Domain")).toBe(true);
    expect(TRAIT_GROUPS.artefact.some((g) => g.key === "Attunement")).toBe(true);
    expect(TRAIT_GROUPS.magic.some((g) => g.key === "Source")).toBe(true);
    expect(TRAIT_GROUPS.magic.some((g) => g.key === "Cost")).toBe(true);
  });
});
