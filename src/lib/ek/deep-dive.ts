import type { Property } from "./api";
import { propValue, setProp } from "./blueprints";
import { DEEP_PACKS, type DeepField, type DeepPack } from "./deep-dive-catalog";

export { DEEP_PACKS, type DeepField, type DeepPack };
export const PACKS_KEY = "_deep_dive_packs";
export const SPECIES_KEY = "_deep_dive_species";
export const CULTURE_KEY = "_deep_dive_culture";
export const DEEP_PREFIX = "Deep dive · ";
/** In the saved list, `id` switches a box on and `!id` hides one that is shown by default. */
const HIDDEN = "!";

export const deepKey = (pack: string, field: string) => `${DEEP_PREFIX}${pack} · ${field}`;
export const isDeepProperty = (key: string) => key.startsWith(DEEP_PREFIX) || [PACKS_KEY, SPECIES_KEY, CULTURE_KEY].includes(key);
/** One person rather than a kind: inherits from baselines and may hold personal fields. */
export const isIndividual = (type: string) => type === "character" || type === "ruler";
export function packsFor(type: string) { return DEEP_PACKS.filter(p => p.types.includes(type)); }
export const isCorePack = (pack: DeepPack, type: string) => Boolean(pack.core?.includes(type));
/** Fields this type can answer; person-only fields never appear on a species or other kind. */
export function fieldsFor(pack: DeepPack, type: string) { return pack.fields.filter(f => !f.individual || isIndividual(type)); }

function tokens(props: Property[]) {
  return propValue(props, PACKS_KEY).split(",").map(t => t.trim()).filter(t => DEEP_PACKS.some(p => p.id === t || HIDDEN + p.id === t));
}
/** Boxes shown on this entry, in catalogue order: those switched on plus default boxes not hidden. */
export function activePacks(props: Property[], type: string): string[] {
  const saved = tokens(props);
  return packsFor(type).filter(p => saved.includes(p.id) || (isCorePack(p, type) && !saved.includes(HIDDEN + p.id))).map(p => p.id);
}
/** Hiding a box preserves its authored facts; no destructive side effect. */
export function enablePack(props: Property[], id: string, enabled: boolean, type: string) {
  const pack = DEEP_PACKS.find(p => p.id === id);
  if (!pack) return props;
  const rest = tokens(props).filter(t => t !== id && t !== HIDDEN + id);
  const core = isCorePack(pack, type);
  const next = enabled ? (core ? rest : [...rest, id]) : (core ? [...rest, HIDDEN + id] : rest);
  return setProp(props, PACKS_KEY, next.join(","));
}
/** A box opens by default only when it is a default box; a remembered choice always wins. */
export function isPackOpen(pack: DeepPack, type: string, remembered: Record<string, boolean> = {}) {
  return remembered[pack.id] ?? isCorePack(pack, type);
}

export function propertiesOf(value: unknown): Property[] {
  return Array.isArray(value) ? value.filter((p): p is Property => p != null && typeof p.key === "string" && typeof p.value === "string") : [];
}
export interface DeepEntry { id: string; type: string; name: string; properties: unknown }
/**
 * Species variant links (child species id → parent species id, from `variant_of` relationships).
 * When given, species baselines walk up the tree: a variant reads empty boxes from its parent, and a
 * character linked to a variant reads through the variant to its ancestors. Own values always win.
 */
export interface DeepLineage { selfId?: string; parents?: ReadonlyMap<string, string> }
/** The character's species link (same key as SPECIES_LINK_KEY in visual-lore.ts), used when no explicit deep-dive baseline is chosen. */
export const SPECIES_LINK_FALLBACK_KEY = "_species_entry_id";
/** Only canonical IDs from the caller's visible index are followed; never match ambiguous names. */
export function baselineFor(props: Property[], entries: DeepEntry[], pack: DeepPack) {
  if (!pack.baseline) return undefined;
  if (pack.baseline === "culture") return entries.find(e => e.id === propValue(props, CULTURE_KEY) && e.type === "civilisation");
  // An explicit (even unavailable) baseline choice wins and fails closed; otherwise follow the linked species.
  const id = propValue(props, SPECIES_KEY) || propValue(props, SPECIES_LINK_FALLBACK_KEY);
  return id ? entries.find(e => e.id === id && e.type === "species") : undefined;
}
/** Visible species ancestors of `id`, nearest first. Cycle-safe; unknown or non-species links stop the walk. */
export function speciesAncestors(id: string, entries: DeepEntry[], parents?: ReadonlyMap<string, string>): DeepEntry[] {
  if (!parents) return [];
  const out: DeepEntry[] = [];
  const seen = new Set([id]);
  let cursor = parents.get(id);
  while (cursor && !seen.has(cursor)) {
    const next = entries.find(e => e.id === cursor && e.type === "species");
    if (!next) break;
    out.push(next); seen.add(cursor); cursor = parents.get(cursor);
  }
  return out;
}
export function resolveDeepField(props: Property[], pack: DeepPack, field: DeepField, entries: DeepEntry[], individual: boolean, lineage: DeepLineage = {}) {
  const key = deepKey(pack.id, field.id);
  const own = propValue(props, key);
  if (own || field.personal || field.individual) return { value: own, inherited: false };
  let chain: DeepEntry[] = [];
  if (individual) {
    const baseline = baselineFor(props, entries, pack);
    if (!baseline) return { value: "", inherited: false, source: undefined };
    chain = [baseline, ...(pack.baseline === "species" ? speciesAncestors(baseline.id, entries, lineage.parents) : [])];
  } else if (pack.baseline === "species" && lineage.selfId) {
    chain = speciesAncestors(lineage.selfId, entries, lineage.parents);
  }
  if (!chain.length) return { value: own, inherited: false };
  for (const entry of chain) {
    const value = propValue(propertiesOf(entry.properties), key);
    if (value) return { value, inherited: true, source: entry.name };
  }
  return { value: "", inherited: false, source: chain[0].name };
}
/** Sex characteristics as resolved for this entry (own value, else species baseline), split into choices. */
export function sexCharacteristics(props: Property[], entries: DeepEntry[], type: string, lineage: DeepLineage = {}): string[] {
  const pack = DEEP_PACKS.find(p => p.id === "physiology"), field = pack?.fields.find(f => f.id === "sex-characteristics");
  if (!pack || !field) return [];
  return resolveDeepField(props, pack, field, entries, isIndividual(type), lineage).value.split(",").map(v => v.trim().toLowerCase()).filter(Boolean);
}
/** Conservative: true only when Age or Apparent age clearly reads under 18. "18+", "300", "3 centuries" and "ancient" do not count. */
export function readsUnderage(props: Property[]): boolean {
  return [propValue(props, "Age"), propValue(props, deepKey("vitals", "apparent-age"))].some(text => {
    if (/\b(child|children|kid|teens?|teenager|adolescent|minor|underage|infant|toddler|preteen|juvenile)\b/i.test(text)) return true;
    for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(\+|centur\w*|millenni\w*|thousand|hundred|k\b)?/gi)) {
      if (!m[2] && Number(m[1]) < 18) return true;
    }
    return false;
  });
}
/** Fields that apply to this entry now. Fields hidden by sex or age keep their saved values. */
export function applicableFields(props: Property[], pack: DeepPack, type: string, entries: DeepEntry[], lineage: DeepLineage = {}) {
  const fields = fieldsFor(pack, type);
  if (!fields.some(f => f.sex || f.adult)) return fields;
  const sexes = sexCharacteristics(props, entries, type, lineage);
  const minor = readsUnderage(props);
  return fields.filter(f => !(f.adult && minor) && (!f.sex || f.sex.some(s => sexes.includes(s.toLowerCase()))));
}
/** How much of a box is answered, counting facts inherited from a baseline. */
export function packProgress(props: Property[], pack: DeepPack, type: string, entries: DeepEntry[], lineage: DeepLineage = {}) {
  const fields = applicableFields(props, pack, type, entries, lineage);
  return { filled: fields.filter(f => resolveDeepField(props, pack, f, entries, isIndividual(type), lineage).value).length, total: fields.length };
}
/** Facts this entry wrote itself in a box, shown on hidden boxes so nothing looks lost. */
export function savedInPack(props: Property[], pack: DeepPack) {
  return pack.fields.filter(f => propValue(props, deepKey(pack.id, f.id))).length;
}
export function resolvedDeepProperties(entry: DeepEntry, entries: DeepEntry[], parents?: ReadonlyMap<string, string>): Property[] {
  const props = propertiesOf(entry.properties);
  const active = activePacks(props, entry.type);
  const lineage: DeepLineage = { selfId: entry.id, parents };
  return packsFor(entry.type).filter(p => active.includes(p.id)).flatMap(pack => applicableFields(props, pack, entry.type, entries, lineage).flatMap(field => {
    const { value } = resolveDeepField(props, pack, field, entries, isIndividual(entry.type), lineage);
    return value ? [{ key: deepKey(pack.id, field.id), value }] : [];
  }));
}
/**
 * Personal Mature anatomy fields never inherit, but each one shows the species sexual-biology facts it
 * builds on, so a character starts from their species baseline and records only what is personal.
 */
export const MATURE_BASELINE_FIELDS: Record<string, string[]> = {
  "breast-size": ["mammary-configuration", "mammary-form"],
  "dick-type": ["primary-organs", "organ-function"],
  length: ["size-norms"],
  "other-organs": ["primary-organs", "organ-function"],
};
export function matureBaselineHints(props: Property[], matureFieldId: string, entries: DeepEntry[], lineage: DeepLineage = {}) {
  const pack = DEEP_PACKS.find(p => p.id === "sexual-biology");
  if (!pack) return [];
  return (MATURE_BASELINE_FIELDS[matureFieldId] ?? []).flatMap(id => {
    const field = pack.fields.find(f => f.id === id);
    if (!field) return [];
    const resolved = resolveDeepField(props, pack, field, entries, true, lineage);
    return resolved.value ? [{ id, label: field.label, value: resolved.value, source: resolved.inherited ? resolved.source ?? "species" : "this character" }] : [];
  });
}
/** Keep one entry's deep-dive facts within a writing budget: long answers are trimmed, and facts past the budget are left out whole. */
export function boundDeepFacts(facts: Property[], perFact = 1200, total = 9000): Property[] {
  const out: Property[] = [];
  let used = 0;
  for (const fact of facts) {
    const value = fact.value.slice(0, perFact);
    if (used + value.length > total) break;
    used += value.length;
    out.push({ ...fact, value });
  }
  return out;
}
