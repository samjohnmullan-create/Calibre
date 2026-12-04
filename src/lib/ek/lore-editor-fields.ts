import { PERSONALITY_FIELDS } from "./character-personality";
import { CULTURE_SECTIONS } from "./culture";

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
  return fields.filter(key => !owned.has(key));
}
