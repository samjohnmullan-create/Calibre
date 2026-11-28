import { bodyForm, dossierKey, hasBodyForm, isCreature, type EntryShape } from "./archetypes";
import { selected, traitGroupsFor } from "./traits";

/** Tags are short, lowercase, hyphenated words so one idea is one tag across the whole world. */
export const MAX_TAG_LENGTH = 40;
export function normaliseTag(raw: string): string {
  return raw.normalize("NFKC").replace(/\([^)]*\)/g, " ").trim().replace(/^#+/, "").toLowerCase()
    .replace(/['’]/g, "").replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "")
    .slice(0, MAX_TAG_LENGTH).replace(/-+$/, "");
}
export const sameTag = (a: string, b: string) => normaliseTag(a) === normaliseTag(b);
export function addTag(tags: string[], raw: string): string[] {
  const t = normaliseTag(raw);
  return !t || tags.some((x) => sameTag(x, t)) ? tags : [...tags, t];
}
export const hasTag = (tags: string[], t: string) => tags.some((x) => sameTag(x, t));

/** Starter tags for each kind of page — a dragon is offered #apex-predator, a town #trade-hub. */
const PRESETS: Record<string, string[]> = {
  creature: ["beast", "predator", "apex-predator", "flying", "venomous", "nocturnal", "lair", "mount", "legendary"],
  character: ["protagonist", "antagonist", "ally", "mentor", "noble", "outlaw", "mage", "veteran", "merchant", "spy"],
  ruler: ["monarch", "tyrant", "usurper", "dynasty", "regent", "warlord", "beloved"],
  species: ["elder-race", "beast-folk", "fey", "long-lived", "nomadic", "subterranean", "seafaring"],
  flora: ["medicinal", "poisonous", "edible", "reagent", "sacred", "crop", "rare"],
  civilisation: ["nomadic", "seafaring", "imperial", "tribal", "mercantile", "isolationist", "theocratic"],
  world: ["primary-world", "plane", "cosmology"],
  continent: ["old-world", "new-world", "frontier", "unexplored"],
  kingdom: ["monarchy", "empire", "republic", "theocracy", "vassal", "at-war", "fallen"],
  region: ["wilderness", "frontier", "highlands", "wetlands", "haunted", "contested", "unexplored"],
  settlement: ["capital", "port", "trade-hub", "walled-city", "mining-town", "fortress", "holy-city", "ruined"],
  landmark: ["ruin", "dungeon", "shrine", "natural-wonder", "haunted", "sacred-site", "lost"],
  road: ["trade-route", "pilgrim-road", "military-road", "dangerous", "smuggling", "sea-lane"],
  territory: ["contested", "occupied", "frontier", "lawless", "buffer-zone"],
  biome: ["wilds", "enchanted", "blighted", "fertile", "harsh"],
  faction: ["noble-house", "guild", "secret-society", "criminal", "mercenary", "religious-order", "rebels"],
  deity: ["pantheon", "forgotten-god", "dark-god", "nature", "war", "death", "harvest"],
  religion: ["state-faith", "heresy", "mystery-cult", "persecuted", "monastic"],
  magic: ["forbidden", "elemental", "divine-magic", "arcane", "blood-magic", "ritual"],
  artefact: ["weapon", "relic", "cursed", "legendary", "regalia", "lost", "sentient"],
  event: ["battle", "war", "treaty", "coronation", "cataclysm", "founding", "prophecy"],
  language: ["living-language", "dead-language", "sacred-tongue", "trade-tongue", "script"],
  story: ["plot-thread", "subplot", "foreshadowing", "mystery", "twist"],
  lore: ["myth", "legend", "rumour", "prophecy", "history"],
  idea: ["to-explore", "maybe", "big-idea"],
};
export function presetTags(entry: EntryShape): string[] {
  return PRESETS[dossierKey(entry)] ?? PRESETS[entry.type] ?? [];
}

const FORM_TAGS: Record<string, string> = {
  "Dragon / wyrm": "draconic", Beast: "beast", "Monster / aberration": "monster", "Serpent / aquatic": "aquatic",
  Avian: "avian", "Insectoid / arachnid": "insectoid", "Spirit / elemental": "spirit", "Construct / undead": "construct", "Plant-like": "plant-folk",
};
const OPTION_TAGS: Record<string, Record<string, string>> = {
  "Breath & element": { Fire: "fire-breather", Frost: "frost-breather", Lightning: "lightning-breather", Acid: "acid-spitter", "Poison gas": "poison-breath", Shadow: "shadow", Radiant: "radiant", Storm: "storm-caller" },
  Movement: { Flies: "flying", Swims: "aquatic", Amphibious: "amphibious", Climbs: "climber", Burrows: "burrower", Glides: "gliding" },
  Intelligence: { Cunning: "cunning", Sapient: "sapient", "Ancient & wise": "ancient" },
};
/** Tags implied by what the author already chose — body form and tag-worthy trait groups. */
export function derivedTags(entry: EntryShape): string[] {
  const props = Array.isArray(entry.properties) ? (entry.properties as { key: string; value: string }[]) : [];
  const out: string[] = [];
  if (hasBodyForm(entry.type) && isCreature(entry)) out.push(FORM_TAGS[bodyForm(entry)] ?? "creature");
  for (const g of traitGroupsFor(entry)) {
    if (!g.tags) continue;
    for (const v of selected(props, g.key)) {
      if (g.plain?.some((p) => p.toLowerCase() === v.toLowerCase())) continue;
      out.push(OPTION_TAGS[g.key]?.[v] ?? normaliseTag(v));
    }
  }
  return [...new Set(out.filter(Boolean))];
}

export interface TagCount { tag: string; count: number }
/** Every tag in the world with how many entries use it, most used first. */
export function worldTagCounts(entries: { tags: string[] | null }[]): TagCount[] {
  const counts = new Map<string, TagCount>();
  for (const e of entries) for (const t of new Set((e.tags ?? []).map((x) => x.trim()).filter(Boolean))) {
    const k = t.toLowerCase(); const hit = counts.get(k);
    if (hit) hit.count++; else counts.set(k, { tag: t, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
/** World tags matching what is being typed: prefix matches first, then contains. */
export function tagCompletions(query: string, world: TagCount[], have: string[], limit = 8): TagCount[] {
  const q = normaliseTag(query);
  if (!q) return [];
  const free = world.filter((w) => !hasTag(have, w.tag));
  const starts = free.filter((w) => normaliseTag(w.tag).startsWith(q));
  const contains = free.filter((w) => !normaliseTag(w.tag).startsWith(q) && normaliseTag(w.tag).includes(q));
  return [...starts, ...contains].slice(0, limit);
}
/** One-tap suggestions: implied by traits first, then presets this world already uses, then the rest. */
export function suggestedTags(entry: EntryShape, have: string[], world: TagCount[], limit = 10): string[] {
  const used = new Set(world.map((w) => normaliseTag(w.tag)));
  const presets = presetTags(entry);
  const ordered = [...derivedTags(entry), ...presets.filter((p) => used.has(p)), ...presets.filter((p) => !used.has(p))];
  const out: string[] = [];
  for (const t of ordered) if (!hasTag(have, t) && !out.includes(t)) out.push(t);
  return out.slice(0, limit);
}
