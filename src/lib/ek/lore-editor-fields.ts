import { PERSONALITY_FIELDS } from "./character-personality";
import { CULTURE_SECTIONS } from "./culture";
import { SPECIES_QUESTION_KEYS } from "./species-questionnaire";
import {INSTRUMENT_FIELDS} from "./instrument-forge";

/** Exact canonical keys only. The specialist owns the editing control, not a
 * second copy of the value. Do not change saved templates or property keys. */
export function specialistEditorKeys(
  type: string,
  identityKeys: readonly string[],
  traitGroups: readonly { key: string }[],
  cultureSections: readonly string[],
  visible: (key: string) => boolean = () => true,
): string[] {
  const personality = type === "character" || type === "ruler" ? PERSONALITY_FIELDS.map(f => f.key) : [];
  const traits = traitGroups.map(g => g.key).filter(visible);
  const culture = CULTURE_SECTIONS.filter(s => cultureSections.includes(s.id))
    .flatMap(s => s.fields.map(f => f.key)).filter(visible);
  return [...new Set([...identityKeys, ...personality, ...traits, ...culture, ...specialistOnlyKeys(type)])];
}

export function genericEditorFields(fields: readonly string[], ownedKeys: readonly string[]): string[] {
  const owned = new Set(ownedKeys);
  return fields.filter(key => !owned.has(key));
}

/** Species questionnaire fields have one editing home. Retain all older
 * options and saved values in the same property store. */
export function speciesQuestionOwnsField(type: string, key: string): boolean {
  return type === "species" && SPECIES_QUESTION_KEYS.includes(key);
}
export const PHYSICAL_CULTURE_SECTIONS = ["appearance","hair","eyes","body","skin","diet"] as const;
export function splitCharacterCultureSections(sections: readonly string[]) {
  const physical = new Set<string>(PHYSICAL_CULTURE_SECTIONS);
  return { biology: sections.filter(s => physical.has(s)), society: sections.filter(s => !physical.has(s)) };
}

/** Specialist text tools retain the same canonical keys. */
export function specialistOnlyKeys(type:string):string[]{
 return type==="language"?["Lexicon"]:type==="instrument"?INSTRUMENT_FIELDS.map(f=>f.key):[];
}
/** A reader view should display each canonical field once, even if old
 * templates, traits and cultural editors describe that same property. */
export function claimReaderField(seen:Set<string>,key:string):boolean{
 if(seen.has(key))return false;
 seen.add(key);return true;
}
