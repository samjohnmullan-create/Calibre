import { describe, expect, it } from "vitest";
import { applicableFields, DEEP_PACKS, deepKey, enablePack, packProgress, packsFor, readsUnderage, resolvedDeepProperties, SPECIES_KEY } from "@/lib/ek/deep-dive";

const pack = DEEP_PACKS.find(p => p.id === "mature-anatomy")!;
const sex = (value: string) => ({ key: deepKey("physiology", "sex-characteristics"), value });
const shown = (props: { key: string; value: string }[], entries: { id: string; type: string; name: string; properties: unknown }[] = []) => applicableFields(props, pack, "character", entries).map(f => f.id);

describe("mature anatomy deep dive", () => {
  it("is an opt-in box for characters and rulers only", () => {
    expect(pack.core ?? []).toEqual([]);
    expect(pack.baseline).toBeUndefined();
    expect(packsFor("character").map(p => p.id)).toContain("mature-anatomy");
    expect(packsFor("ruler").map(p => p.id)).toContain("mature-anatomy");
    expect(packsFor("species").map(p => p.id)).not.toContain("mature-anatomy");
    expect(pack.fields.every(f => f.personal && f.individual && f.adult)).toBe(true);
    expect(DEEP_PACKS.find(p => p.id === "physiology")!.fields.find(f => f.id === "sex-characteristics")!.options).toEqual(["Male", "Female", "Intersex", "Sexless", "Variable", "Other"]);
  });
  it("shows fields that follow Sex characteristics", () => {
    expect(shown([])).toEqual([]);
    expect(shown([sex("Female")])).toEqual(["breast-size"]);
    expect(shown([sex("Male")])).toEqual(["dick-type", "length"]);
    expect(shown([sex("Other")])).toEqual(["other-organs"]);
    expect(shown([sex("Intersex")])).toEqual(["other-organs"]);
    expect(shown([sex("Variable")])).toEqual(["other-organs"]);
    expect(shown([sex("Sexless")])).toEqual([]);
    expect(shown([sex("Male, Female")])).toEqual(["breast-size", "dick-type", "length"]);
  });
  it("follows a species baseline for sex", () => {
    const folk = { id: "s", name: "Moon folk", type: "species", properties: [sex("Female")] };
    expect(shown([{ key: SPECIES_KEY, value: "s" }], [folk])).toEqual(["breast-size"]);
  });
  it("hides everything when Age or Apparent age reads under 18, without deleting saved values", () => {
    const props = [sex("Female"), { key: deepKey("mature-anatomy", "breast-size"), value: "Large" }];
    for (const age of ["16", "15 years old", "a teenager", "child"]) expect(shown([...props, { key: "Age", value: age }]), age).toEqual([]);
    expect(shown([...props, { key: deepKey("vitals", "apparent-age"), value: "Looks 16" }])).toEqual([]);
    for (const age of ["18", "18+", "34", "300", "3 centuries", "Ancient", "Late twenties", ""]) expect(readsUnderage([{ key: "Age", value: age }]), age).toBe(false);
    const minor = [...props, { key: "Age", value: "16" }];
    expect(packProgress(minor, pack, "character", [])).toEqual({ filled: 0, total: 0 });
    expect(minor).toContainEqual({ key: deepKey("mature-anatomy", "breast-size"), value: "Large" });
  });
  it("offers a wide adult fantasy and sci-fi option set with no youth language", () => {
    const byId = Object.fromEntries(pack.fields.map(f => [f.id, f]));
    expect(byId["breast-size"]!.options!.length).toBeGreaterThan(20);
    expect(byId["dick-type"]!.options!.length).toBeGreaterThan(40);
    expect(byId["length"]!.options).toEqual(expect.arrayContaining(["Average", "Very long", "Prehensile reach", "Variable length"]));
    expect(byId["other-organs"]!.options!.length).toBeGreaterThan(40);
    expect(byId["dick-type"]!.options).toEqual(expect.arrayContaining(["Knotted", "Draconic", "Cybernetic", "Hemipenes", "Hard-light"]));
    expect(byId["other-organs"]!.options).toEqual(expect.arrayContaining(["Cloaca", "Ovipositor", "Shapeshifted", "Access port"]));
    const youth = /\b(young|teen|child|kid|school|loli|shota|petite|minor|underage|preteen|infant|toddler|juvenile)\b/i;
    for (const field of pack.fields) for (const option of field.options ?? []) expect(option, field.id + ":" + option).not.toMatch(youth);
  });
  it("counts and resolves only applicable fields", () => {
    const props = enablePack([sex("Male"), { key: deepKey("mature-anatomy", "breast-size"), value: "Large" }, { key: deepKey("mature-anatomy", "length"), value: "15 cm" }], "mature-anatomy", true, "character");
    expect(packProgress(props, pack, "character", [])).toEqual({ filled: 1, total: 2 });
    const facts = resolvedDeepProperties({ id: "c", type: "character", name: "C", properties: props }, []).filter(p => p.key.includes("mature-anatomy"));
    expect(facts).toEqual([{ key: deepKey("mature-anatomy", "length"), value: "15 cm" }]);
  });
});
