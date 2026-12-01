import type { Property } from "./api";
import { loreProperties, loreFact, setLoreFact, selectedSpeciesId, inheritedSpeciesFacts, isSpeciesTraitExcluded, setSpeciesLink, type VisualLoreEntry } from "./visual-lore";
import { readVisualDNALocks, isVisualDNALocked } from "./visual-dna";
import { readRaces, selectedRaceId, setRace } from "./species-races";

export type LineagePerson = VisualLoreEntry & { id: string; project_id: string; is_secret?: boolean };
export type LineageEdge = { source_id: string; target_id: string; rel_type: string };
export type TraitOption = { parentId: string; parentName: string; key: string; value: string };
const inheritable = /^(body form|head count|arm count|leg count|fingers per hand|toes per foot|covering|wings|tail|horns|hands|feet|jaw|cheekbones|nose|mouth|teeth|ears|eye count|eye placement|eyes|eye colour|eye shape|pupil shape|eye features|sclera colour|hair colour|hair growth|hair texture|skin tone|skin texture|skin undertone|body covering pattern|natural markings|limb proportions|face shape|additional appendages)$/i;
const norm = (key: string) => key.trim().toLowerCase();
export function lineagePeople(entries: LineagePerson[], projectId: string) {
  return entries.filter(e => e.project_id === projectId && ["character","ruler"].includes(e.type ?? ""));
}
export function biologicalParents(id: string, edges: LineageEdge[], entries: LineagePerson[], projectId: string) {
  const ids = new Set(edges.filter(e => e.rel_type === "parent_of" && e.target_id === id && e.source_id !== id).map(e => e.source_id));
  return lineagePeople(entries, projectId).filter(e => ids.has(e.id));
}
export function parentTraitOptions(parents: LineagePerson[], entries: LineagePerson[], projectId: string): TraitOption[] {
  return lineagePeople(parents, projectId).filter(p => !p.is_secret).flatMap(parent => {
    const species = entries.find(e => e.project_id === projectId && e.type === "species" && !e.is_secret && e.id === selectedSpeciesId(parent.properties));
    const seen = new Set<string>();
    return [...readVisualDNALocks(parent.properties), ...loreProperties(parent.properties), ...inheritedSpeciesFacts(parent.properties, species)]
      .filter(p => inheritable.test(p.key.trim()) && p.value.trim() && !isSpeciesTraitExcluded(parent.properties,p.key) && !seen.has(norm(p.key)) && !!seen.add(norm(p.key)))
      .map(p => ({ parentId: parent.id, parentName: parent.name, key: p.key, value: p.value }));
  });
}
/** Choices are explicit; never replace existing or locked child traits, or copy personal assets. */
export function applyParentTraits(properties: Property[], choices: TraitOption[], allowed: TraitOption[]): Property[] {
  let next = properties;
  for (const choice of choices) {
    if (!allowed.some(p => p.parentId === choice.parentId && norm(p.key) === norm(choice.key) && p.value === choice.value)) continue;
    if (loreFact(next, choice.key).trim() || isVisualDNALocked(next, choice.key) || isSpeciesTraitExcluded(next, choice.key)) continue;
    next = setLoreFact(next, choice.key, choice.value);
  }
  return next;
}
export function childSpeciesDefaults(parents: LineagePerson[], entries: LineagePerson[], projectId: string): Property[] {
  const valid = lineagePeople(parents,projectId);
  if (valid.length < 2 || valid.some(p => p.is_secret) || new Set(valid.map(p => p.id)).size !== valid.length) return [];
  const id = selectedSpeciesId(valid[0].properties);
  if (!id || !valid.every(p => selectedSpeciesId(p.properties) === id)) return [];
  const species = entries.find(e => e.id === id && e.type === "species" && e.project_id === projectId && !e.is_secret);
  if (!species) return [];
  const base = setSpeciesLink([], species);
  const raceId = selectedRaceId(valid[0].properties);
  if (!raceId || !valid.every(p => selectedRaceId(p.properties) === raceId)) return base;
  return setRace(base, readRaces(species.properties).find(r => r.id === raceId));
}
