import { describe, expect, it } from "vitest";
import {
  ancestorIds,
  buildSpeciesTree,
  countVariants,
  descendantIds,
  effectiveSpecies,
  filterSpeciesTree,
  inheritedVariantTraits,
  parentOptions,
  speciesParents,
  VARIANT_KIND_KEY,
  VARIANT_REL,
  variantKindLabel,
} from "@/lib/ek/species-tree";
import { REL_TYPES, relLabel } from "@/lib/ek/lore-types";
import { deepKey } from "@/lib/ek/deep-dive";

const sp = (
  id: string,
  name: string,
  properties: { key: string; value: string }[] = [],
  summary = "",
) => ({ id, name, type: "species", summary, properties });
const rel = (
  source_id: string,
  target_id: string,
  created_at = "2026-01-01",
  rel_type = VARIANT_REL,
) => ({ source_id, target_id, rel_type, created_at });

const elf = sp("elf", "Elf", [
  { key: "Lifespan", value: "800 years" },
  { key: "Ears", value: "Pointed" },
  { key: "_species_races", value: "[]" },
  { key: "Figure image", value: "p/figure.webp" },
  { key: deepKey("vitals", "height"), value: "180 cm" },
]);
const wood = sp(
  "wood",
  "Wood elf",
  [
    { key: "Ears", value: "Long and tufted" },
    { key: VARIANT_KIND_KEY, value: "subspecies" },
  ],
  "Forest dwellers",
);
const deep = sp("deep", "Deep wood elf", [{ key: "Habitat", value: "Old forest" }]);
const sun = sp("sun", "Sun elf");
const orc = sp("orc", "Orc");
const all = [orc, wood, elf, deep, sun];
const ids = new Set(all.map((s) => s.id));
const rels = [
  rel("wood", "elf"),
  rel("deep", "wood"),
  rel("sun", "elf"),
  rel("orc", "elf", "2026-01-01", "enemy_of"),
];

describe("species hierarchy", () => {
  it("registers a variant_of relationship type", () => {
    expect(REL_TYPES.find((r) => r.key === "variant_of")).toBeTruthy();
    expect(relLabel("variant_of", false)).toBe("variant of");
    expect(relLabel("variant_of", true)).toBe("has variant");
  });
  it("reads one parent per species from variant_of links only", () => {
    const parents = speciesParents(rels, ids);
    expect(Object.fromEntries(parents)).toEqual({ wood: "elf", deep: "wood", sun: "elf" });
  });
  it("keeps the earliest parent and ignores links that would make a cycle or leave the visible set", () => {
    const parents = speciesParents(
      [
        rel("wood", "elf", "2026-01-01"),
        rel("wood", "orc", "2026-02-01"),
        rel("elf", "deep", "2026-03-01"),
        rel("deep", "wood"),
        rel("wood", "hidden"),
      ],
      ids,
    );
    expect(parents.get("wood")).toBe("elf");
    expect(parents.get("elf")).toBeUndefined();
    expect(parents.get("deep")).toBe("wood");
  });
  it("builds roots first with variants nested alphabetically", () => {
    const tree = buildSpeciesTree(all, speciesParents(rels, ids));
    expect(tree.map((n) => n.entry.name)).toEqual(["Elf", "Orc"]);
    expect(tree[0].children.map((n) => n.entry.name)).toEqual(["Sun elf", "Wood elf"]);
    expect(tree[0].children[1].children.map((n) => [n.entry.name, n.depth])).toEqual([
      ["Deep wood elf", 2],
    ]);
    expect(countVariants(tree[0])).toBe(3);
  });
  it("treats a variant whose parent is not visible as a root", () => {
    const tree = buildSpeciesTree([wood, deep], speciesParents(rels, ids));
    expect(tree.map((n) => n.entry.name)).toEqual(["Wood elf"]);
  });
  it("search keeps matching variants under their parents and says what to expand", () => {
    const tree = buildSpeciesTree(all, speciesParents(rels, ids));
    const found = filterSpeciesTree(tree, "deep");
    expect(found.tree.map((n) => n.entry.name)).toEqual(["Elf"]);
    expect(found.tree[0].children.map((n) => n.entry.name)).toEqual(["Wood elf"]);
    expect(found.tree[0].children[0].children.map((n) => n.entry.name)).toEqual(["Deep wood elf"]);
    expect([...found.matches]).toEqual(["deep"]);
    expect([...found.expand].sort()).toEqual(["elf", "wood"]);
    expect(filterSpeciesTree(tree, "forest").matches).toEqual(new Set(["wood"]));
    expect(filterSpeciesTree(tree, "subspecies").matches).toEqual(new Set(["wood"]));
    expect(filterSpeciesTree(tree, "").tree).toBe(tree);
    expect(filterSpeciesTree(tree, "zzz").tree).toEqual([]);
  });
  it("a matching parent keeps its whole family visible", () => {
    const tree = buildSpeciesTree(all, speciesParents(rels, ids));
    const found = filterSpeciesTree(tree, "elf");
    expect(found.tree[0].children.map((n) => n.entry.name)).toEqual(["Sun elf", "Wood elf"]);
  });
  it("walks ancestors and descendants and never offers a cycle as a parent", () => {
    const parents = speciesParents(rels, ids);
    expect(ancestorIds("deep", parents)).toEqual(["wood", "elf"]);
    expect([...descendantIds("elf", parents)].sort()).toEqual(["deep", "sun", "wood"]);
    expect(parentOptions("wood", all, parents).map((s) => s.id)).toEqual(["elf", "orc", "sun"]);
  });
  it("variants inherit empty traits from the nearest ancestor and their own values override", () => {
    const parents = speciesParents(rels, ids);
    const chain = ancestorIds("deep", parents).map((id) => all.find((s) => s.id === id)!);
    const inherited = inheritedVariantTraits(deep.properties, chain);
    expect(inherited.map(({ key, value, source }) => ({ key, value, source }))).toEqual([
      { key: "Ears", value: "Long and tufted", source: "Wood elf" },
      { key: "Lifespan", value: "800 years", source: "Elf" },
    ]);
  });
  it("never inherits internal keys, artwork, deep-dive boxes or traits the variant cleared", () => {
    const cleared = [{ key: "_species_trait_exclusions", value: JSON.stringify(["lifespan"]) }];
    const inherited = inheritedVariantTraits(cleared, [elf]).map((p) => p.key);
    expect(inherited).toEqual(["Ears"]);
  });
  it("effective species merges inherited traits without copying them into the variant", () => {
    const eff = effectiveSpecies(wood, [elf]);
    expect(eff.properties).toContainEqual({ key: "Lifespan", value: "800 years" });
    expect(eff.properties).toContainEqual({ key: "Ears", value: "Long and tufted" });
    expect(wood.properties.some((p) => p.key === "Lifespan")).toBe(false);
    expect(effectiveSpecies(elf, [])).toBe(elf);
  });
  it("labels variant kinds", () => {
    expect(variantKindLabel(wood.properties)).toBe("Subspecies");
    expect(variantKindLabel([])).toBe("Variant");
  });
});
