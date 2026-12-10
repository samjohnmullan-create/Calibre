import type {Property} from "./api";
import { PERSONALITY_FIELDS } from "./character-personality";
import { CULTURE_SECTIONS } from "./culture";
import { SPECIES_QUESTION_KEYS } from "./species-questionnaire";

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
  return [...new Set([...identityKeys, ...personality, ...traits, ...culture])];
}

export function genericEditorFields(fields: readonly string[], ownedKeys: readonly string[]): string[] {
  const owned = new Set(ownedKeys);
  return [...new Set(fields)].filter(key => !owned.has(key));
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

/** Exact ordinary field rows only. Do not normalize keys, combine
 * distinct facts, or alter private/internal serialized properties. */
const ordinary=(key:string)=>!!key.trim()&&!key.startsWith("_")&&!/^(Token image|Banner image|Figure image|Clothing image)$/i.test(key);
export function repeatedLoreFields(properties:readonly Property[]){
 const byKey=new Map<string,{values:string[];count:number}>();
 for(const p of properties){if(!ordinary(p.key))continue;const group=byKey.get(p.key)??{values:[],count:0};group.count++;if(!group.values.includes(p.value))group.values.push(p.value);byKey.set(p.key,group);}
 return [...byKey].filter(([,g])=>g.count>1).map(([key,g])=>({key,values:g.values,redundant:g.count-g.values.length,conflict:g.values.length>1}));
}
export function removeIdenticalLoreFields(properties:readonly Property[]){
 const seen=new Set<string>();return properties.filter(p=>{if(!ordinary(p.key))return true;const signature=JSON.stringify(p);if(seen.has(signature))return false;seen.add(signature);return true;});
}
