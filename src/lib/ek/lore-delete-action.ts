import { classifyLore, validCollection, type LoreCollection } from "./lore-catalogue";

const LABELS: Record<string, string> = {
  character: "character", ruler: "ruler", species: "species",
  world: "world lore", continent: "continent", kingdom: "kingdom / country",
  region: "region", settlement: "settlement", landmark: "landmark",
  road: "road / route", territory: "territory", fauna: "creature", flora: "plant",
  biome: "biome", civilisation: "civilisation", language: "language",
  faction: "faction", deity: "deity", religion: "religion", magic: "magic system",
  instrument: "instrument", artefact: "artefact", event: "event", story: "story note",
  lore: "lore entry", idea: "idea", preparation: "preparation", garment: "garment",
  outfit: "outfit design", ensemble: "ensemble", tradition: "musical tradition",
};

/** One destructive action for the canonical dossier, including specialized lore subtypes.
 * Use the saved record identity, not unsaved type changes, to choose the return collection. */
export function loreDeleteAction(entry: { type: string; properties: unknown }): { label: string; collection: LoreCollection } {
  const { subtype, group } = classifyLore(entry);
  const noun = Object.hasOwn(LABELS, subtype) ? LABELS[subtype] : "lore entry";
  return { label: "Delete " + noun, collection: validCollection("group:" + group) ?? "all" };
}
