import { describe, expect, it } from "vitest";
import {
  activePacks, boundDeepFacts, DEEP_PACKS, deepKey, enablePack, fieldsFor, isPackOpen, packProgress, packsFor, readsUnderage,
  resolveDeepField, resolvedDeepProperties, savedInPack, SPECIES_KEY, CULTURE_KEY, PACKS_KEY,
} from "@/lib/ek/deep-dive";
import { visualLoreContext, SPECIES_LINK_KEY, setSpeciesLink } from "@/lib/ek/visual-lore";
import { characterMeasurementForDeepField, legacyCharacterMeasurement } from "@/lib/ek/character-measurements";
import { artworkPrompt, describingFacts } from "@/lib/ek/archetypes";
import { CULTURE_FIELDS, CULTURE_TYPES, figurePrompt } from "@/lib/ek/culture";
import { BLUEPRINTS, setProp } from "@/lib/ek/blueprints";
import { BUILTIN_TYPES } from "@/lib/ek/lore-types";
import { TRAIT_GROUPS } from "@/lib/ek/traits";
import { BIOME_KEYS } from "@/lib/ek/climate";
import { parsePacksOpen } from "@/lib/ek/theme";
import { remapBackup } from "@/lib/ek/transfer";

const pack = (id: string) => { const p = DEEP_PACKS.find(x => x.id === id); if (!p) throw new Error(`Missing ${id} pack`); return p; };
const field = (packId: string, id: string) => { const f = pack(packId).fields.find(x => x.id === id); if (!f) throw new Error(`Missing ${packId}.${id}`); return f; };
const physiology = pack("physiology"), dimorphism = field("physiology", "dimorphism");
const species = { id: "species-1", name: "Moon folk", type: "species", properties: [{ key: deepKey("physiology", "dimorphism"), value: "Silver plumage" }] };

describe("optional canonical deep-dive packs", () => {
  it("a new entry shows only its default box", () => {
    expect(activePacks([], "character")).toEqual(["vitals"]);
    expect(activePacks([], "settlement")).toEqual(["townlife"]);
    expect(activePacks([], "custom-type")).toEqual([]);
  });
  it("hiding a pack retains all authored facts", () => {
    const props = [{ key: "Name", value: "Beck" }, ...species.properties];
    expect(enablePack(enablePack(props, "physiology", true, "character"), "physiology", false, "character")).toEqual(props);
  });
  it("hiding the default box keeps its facts and it can be brought back", () => {
    const props = [{ key: deepKey("vitals", "height"), value: "185 cm" }];
    const hidden = enablePack(props, "vitals", false, "character");
    expect(activePacks(hidden, "character")).toEqual([]);
    expect(hidden).toContainEqual({ key: deepKey("vitals", "height"), value: "185 cm" });
    expect(savedInPack(hidden, pack("vitals"))).toBe(1);
    expect(enablePack(hidden, "vitals", true, "character")).toEqual(props);
  });
  it("added boxes appear in catalogue order alongside the default", () => {
    const props = enablePack(enablePack([], "psychology", true, "character"), "standing", true, "character");
    expect(activePacks(props, "character")).toEqual(["vitals", "standing", "psychology"]);
  });
  it("ignores unknown pack names in saved data", () => {
    expect(activePacks([{ key: PACKS_KEY, value: "combat,made-up,!nonsense" }], "character")).toEqual(["vitals", "combat"]);
  });
  it("offers plants ecology and botany without combat or personal romance fields", () => {
    const ids = packsFor("flora").map(p => p.id);
    expect(ids).toEqual(expect.arrayContaining(["ecology", "botany", "apothecary", "growing"]));
    for (const id of ["combat", "physiology", "psychology", "vitals"]) expect(ids).not.toContain(id);
  });
  it("every built-in lore type has a default box and at least two to choose from", () => {
    for (const t of BUILTIN_TYPES) {
      const packs = packsFor(t.key);
      expect(packs.length, t.key).toBeGreaterThanOrEqual(2);
      expect(packs.filter(p => p.core?.includes(t.key)).length, t.key).toBe(1);
    }
  });
  it("characters and rulers get height, weight and the other character-sheet boxes", () => {
    for (const type of ["character", "ruler"]) {
      expect(packsFor(type).map(p => p.id)).toEqual(expect.arrayContaining(["vitals", "abilities", "standing", "background", "psychology", "combat"]));
    }
    expect(fieldsFor(pack("vitals"), "character").map(f => f.label)).toEqual(expect.arrayContaining(["Height", "Weight & mass", "Apparent age", "Dominant hand", "Scars & old injuries"]));
  });
  it("person-only stats never appear on a species sheet", () => {
    const labels = fieldsFor(pack("vitals"), "species").map(f => f.label);
    expect(labels).toEqual(expect.arrayContaining(["Height", "Weight & mass", "Voice"]));
    for (const label of ["Apparent age", "Dominant hand", "Scars & old injuries", "First impression"]) expect(labels).not.toContain(label);
  });
  it("pack and field identifiers are unique, because saved facts are keyed by them", () => {
    expect(new Set(DEEP_PACKS.map(p => p.id)).size).toBe(DEEP_PACKS.length);
    for (const p of DEEP_PACKS) {
      expect(new Set(p.fields.map(f => f.id)).size, p.id).toBe(p.fields.length);
      expect(new Set(p.fields.map(f => f.label)).size, p.id).toBe(p.fields.length);
      expect(p.core?.every(t => p.types.includes(t)) ?? true, p.id).toBe(true);
    }
  });
  it("earlier packs keep their saved keys", () => {
    const saved: Record<string, string[]> = {
      physiology: ["dimorphism", "life-cycle", "sex-characteristics", "reproductive-anatomy", "adaptations", "identity", "affection", "boundaries", "bonding"],
      combat: ["weapons", "defence", "recovery", "training", "stress", "stakes"],
      arcane: ["conduits", "tells", "cost", "backlash", "limits", "society"],
      ecology: ["niche", "range", "signs", "handling", "harvest", "pressure"],
      customs: ["greetings", "food", "death", "signals", "taboos", "bonds"],
      psychology: ["self", "instincts", "values", "desires", "empathy", "arc"],
    };
    for (const [id, fields] of Object.entries(saved)) expect(pack(id).fields.map(f => f.id), id).toEqual(expect.arrayContaining(fields));
    expect(deepKey("physiology", "dimorphism")).toBe("Deep dive · physiology · dimorphism");
  });
  it("no box asks for a fact the same sheet already records elsewhere", () => {
    const norm = (s: string) => s.trim().toLowerCase();
    for (const t of BUILTIN_TYPES) {
      const taken = new Set([
        ...(BLUEPRINTS[t.key]?.fields.map(f => f.key) ?? []),
        ...(TRAIT_GROUPS[t.key] ?? []).flatMap(g => [g.key, g.label]),
        ...(CULTURE_TYPES.includes(t.key) ? CULTURE_FIELDS.flatMap(f => [f.key, f.label]) : []),
        ...(t.key === "biome" ? Object.values(BIOME_KEYS) : []),
      ].map(norm));
      const labels = packsFor(t.key).flatMap(p => fieldsFor(p, t.key).map(f => f.label));
      expect(labels.filter(l => taken.has(norm(l))), t.key).toEqual([]);
      expect(labels.filter((l, i) => labels.indexOf(l) !== i), `${t.key} repeats a label across boxes`).toEqual([]);
    }
  });
  it("inherits live species facts without copying them", () => {
    const props = [{ key: SPECIES_KEY, value: species.id }];
    expect(resolveDeepField(props, physiology, dimorphism, [species], true).value).toBe("Silver plumage");
    expect(resolveDeepField(props, physiology, dimorphism, [{ ...species, properties: [{ key: deepKey("physiology", "dimorphism"), value: "Gold plumage" }] }], true).value).toBe("Gold plumage");
    expect(props).toEqual([{ key: SPECIES_KEY, value: species.id }]);
  });
  it("a character inherits typical height from their species but never another person's scars", () => {
    const folk = { id: "s", name: "Moon folk", type: "species", properties: [{ key: deepKey("vitals", "height"), value: "150–170 cm" }, { key: deepKey("vitals", "scars"), value: "STRAY" }] };
    const props = [{ key: SPECIES_KEY, value: "s" }];
    expect(resolveDeepField(props, pack("vitals"), field("vitals", "height"), [folk], true)).toMatchObject({ value: "150–170 cm", inherited: true, source: "Moon folk" });
    expect(resolveDeepField(props, pack("vitals"), field("vitals", "scars"), [folk], true).value).toBe("");
    expect(packProgress(props, pack("vitals"), "character", [folk])).toEqual({ filled: 1, total: 12 });
  });
  it("boxes without a baseline never inherit", () => {
    const folk = { id: "s", name: "Moon folk", type: "species", properties: [{ key: deepKey("standing", "wealth"), value: "Vast" }] };
    expect(resolveDeepField([{ key: SPECIES_KEY, value: "s" }], pack("standing"), field("standing", "wealth"), [folk], true).value).toBe("");
  });
  it("individual overrides win and clearing returns to the baseline", () => {
    const props = [{ key: SPECIES_KEY, value: species.id }, { key: deepKey("physiology", "dimorphism"), value: "Blue plumage" }];
    expect(resolveDeepField(props, physiology, dimorphism, [species], true).value).toBe("Blue plumage");
    expect(resolveDeepField(setProp(props, deepKey("physiology", "dimorphism"), ""), physiology, dimorphism, [species], true).value).toBe("Silver plumage");
  });
  it("personal identity never inherits from species", () => {
    expect(resolveDeepField([{ key: SPECIES_KEY, value: species.id }], physiology, field("physiology", "identity"), [{ ...species, properties: [{ key: deepKey("physiology", "identity"), value: "she/her" }] }], true).value).toBe("");
  });
  it("missing, hidden or wrong-type baselines fail closed", () => {
    const props = [{ key: SPECIES_KEY, value: species.id }];
    expect(resolveDeepField(props, physiology, dimorphism, [], true).value).toBe("");
    expect(resolveDeepField(props, physiology, dimorphism, [{ ...species, type: "character" }], true).value).toBe("");
  });
  it("customs inherit from civilisation, not biology", () => {
    const culture = { id: "culture-1", name: "River court", type: "civilisation", properties: [{ key: deepKey("customs", "greetings"), value: "Bow once" }] };
    expect(resolveDeepField([{ key: CULTURE_KEY, value: culture.id }], pack("customs"), field("customs", "greetings"), [culture], true).value).toBe("Bow once");
  });
  it("resolved story facts include only shown packs", () => {
    const entry = { id: "beck", name: "Beck", type: "character", properties: enablePack([{ key: SPECIES_KEY, value: species.id }], "physiology", true, "character") };
    expect(resolvedDeepProperties(entry, [species])).toEqual(species.properties);
    expect(resolvedDeepProperties({ ...entry, properties: enablePack(entry.properties, "physiology", false, "character") }, [species])).toEqual([]);
  });
  it("the default box reaches the story without being switched on, and stops when hidden", () => {
    const height = { key: deepKey("vitals", "height"), value: "185 cm" };
    const entry = { id: "beck", name: "Beck", type: "character", properties: [height] };
    expect(resolvedDeepProperties(entry, [])).toEqual([height]);
    expect(resolvedDeepProperties({ ...entry, properties: enablePack([height], "vitals", false, "character") }, [])).toEqual([]);
  });
  it("story facts are trimmed per answer and stop at the entry budget", () => {
    const facts = Array.from({ length: 12 }, (_, i) => ({ key: `k${i}`, value: "x".repeat(2000) }));
    const bound = boundDeepFacts(facts);
    expect(bound.every(f => f.value.length === 1200)).toBe(true);
    expect(bound.length).toBe(7);
    expect(boundDeepFacts([{ key: "a", value: "short" }])).toEqual([{ key: "a", value: "short" }]);
  });
  it("default boxes open first; a remembered choice wins either way", () => {
    expect(isPackOpen(pack("vitals"), "character")).toBe(true);
    expect(isPackOpen(pack("standing"), "character")).toBe(false);
    expect(isPackOpen(pack("vitals"), "ruler")).toBe(false);
    expect(isPackOpen(pack("vitals"), "character", { vitals: false })).toBe(false);
    expect(isPackOpen(pack("standing"), "character", { standing: true })).toBe(true);
  });
  it("remembered box choices survive saving and drop anything malformed", () => {
    expect(parsePacksOpen({ vitals: false, standing: true, "Bad Key": true, combat: "yes" })).toEqual({ vitals: false, standing: true });
    expect(parsePacksOpen(["vitals"])).toBeUndefined();
    expect(parsePacksOpen(null)).toBeUndefined();
  });
  it("image prompts omit deep-dive facts without removing existing visual traits", () => {
    const properties = [{ key: deepKey("physiology", "boundaries"), value: "PRIVATE_BOUNDARY_FACT" }, { key: deepKey("vitals", "scars"), value: "NEW_BOX_FACT" }, { key: "Eyes", value: "Green" }];
    expect(describingFacts(properties)).toEqual({ Eyes: "Green" });
    const entry = { name: "Beck", type: "character", properties };
    for (const prompt of [artworkPrompt(entry), figurePrompt(entry, "")]) {
      expect(prompt).not.toContain("PRIVATE_BOUNDARY_FACT");
      expect(prompt).not.toContain("NEW_BOX_FACT");
    }
  });
  it("keeps deep-dive facts out of linked species visual context and inherited defaults", () => {
    const linked = { name: "Moon folk", type: "species", properties: [
      { key: deepKey("physiology", "boundaries"), value: "PRIVATE_SPECIES_FACT" },
      { key: "Eyes", value: "Silver" },
    ] };
    const prompt = visualLoreContext({ name: "Ari", type: "character", properties: [] }, linked);
    expect(prompt).not.toContain("PRIVATE_SPECIES_FACT");
    expect(prompt).toContain("Silver");
  });
  it("reproductive anatomy offers non-graphic choices and stays outside visual prompts", () => {
    const anatomy = field("physiology", "reproductive-anatomy");
    expect(anatomy.options).toEqual(["Internal", "External", "No reproductive organs", "Varies by individual"]);
    const entry = { name: "Moon folk", type: "species", properties: [{ key: deepKey("physiology", anatomy.id), value: "BIOLOGY_REFERENCE_ONLY" }, { key: "Hair length", value: "Waist-length" }] };
    expect(artworkPrompt(entry)).not.toContain("BIOLOGY_REFERENCE_ONLY");
    expect(figurePrompt(entry, "")).not.toContain("BIOLOGY_REFERENCE_ONLY");
    expect(figurePrompt(entry, "")).toContain("Waist-length");
  });
  it("backups remap baseline IDs while preserving canonical facts", () => {
    let next = 0;
    const backup = remapBackup({ schema: "forgeandink.project", schema_version: 1, lore_entries: [species, { id: "beck", name: "Beck", type: "character", properties: [{ key: SPECIES_KEY, value: species.id }] }] }, "new-world", { newId: () => `new-${++next}` });
    expect(backup.lore_entries[1]?.properties).toEqual([{ key: SPECIES_KEY, value: "new-1" }]);
    expect(backup.lore_entries[0]?.properties).toEqual(species.properties);
  });
});


describe("shared species baseline", () => {
 it("uses the main species link without asking for another selection", () => {
  const props=[{key:SPECIES_LINK_KEY,value:species.id}];
  expect(resolveDeepField(props,physiology,dimorphism,[species],true)).toMatchObject({value:"Silver plumage",inherited:true});
 });
 it("preserves old conflicting baselines until explicitly reconciled", () => {
  const other={...species,id:"other",name:"Other",properties:[{key:deepKey("physiology","dimorphism"),value:"Gold plumage"}]};
  const own={key:deepKey("vitals","height"),value:"170 cm"};
  const props=[{key:SPECIES_LINK_KEY,value:species.id},{key:SPECIES_KEY,value:other.id},own];
  expect(resolveDeepField(props,physiology,dimorphism,[species,other],true).value).toBe("Gold plumage");
  const next=setSpeciesLink(props,species);
  expect(next.some(p=>p.key===SPECIES_KEY)).toBe(false);
  expect(next).toContainEqual(own);
  expect(resolveDeepField(next,physiology,dimorphism,[species,other],true).value).toBe("Silver plumage");
 });
 it("does not fall back to a different species if a saved legacy baseline is unavailable", () => {
  const props=[{key:SPECIES_LINK_KEY,value:species.id},{key:SPECIES_KEY,value:"missing"}];
  expect(resolveDeepField(props,physiology,dimorphism,[species],true).value).toBe("");
 });
});


describe("single character measurement editor", () => {
  it("uses the authoritative individual measurement when the old field is absent", () => {
    expect(resolveDeepField([{key:"Height",value:"178 cm"}],pack("vitals"),field("vitals","height"),[],true).value).toBe("178 cm");
    expect(resolveDeepField([{key:"Weight",value:"70 kg"}],pack("vitals"),field("vitals","weight"),[],true).value).toBe("70 kg");
    expect(resolveDeepField([{key:"Apparent age",value:"35"}],pack("vitals"),field("vitals","apparent-age"),[],true).value).toBe("35");
  });
  it("retains unresolved legacy measurements and never treats a species value as an individual one", () => {
    const props=[{key:"Height",value:"178 cm"},{key:deepKey("vitals","height"),value:"181 cm"}];
    expect(resolveDeepField(props,pack("vitals"),field("vitals","height"),[],true).value).toBe("181 cm");
    expect(resolveDeepField([{key:"Height",value:"178 cm"}],pack("vitals"),field("vitals","height"),[],false).value).toBe("");
    expect(legacyCharacterMeasurement(props,"Height")).toBe("181 cm");
    expect(characterMeasurementForDeepField("species","vitals","height")).toBeUndefined();
    expect(characterMeasurementForDeepField("character","vitals","scars")).toBeUndefined();
  });
  it("recognises the canonical apparent age as well as the legacy age", () => {
    expect(readsUnderage([{key:"Apparent age",value:"16"}])).toBe(true);
    expect(readsUnderage([{key:"Apparent age",value:"35"}])).toBe(false);
  });
});
