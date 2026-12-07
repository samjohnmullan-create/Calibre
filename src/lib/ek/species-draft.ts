import { z } from "zod";
import type { Property } from "./api";
import { BODY_FORMS, BODY_FORM_KEY } from "./archetypes";
import { SPECIES_QUESTIONNAIRE, setSpeciesRule } from "./species-questionnaire";
import {isPopulationTrait} from "./species-group-draft";
import { anatomyTraitIrrelevant, saveRace, speciesGroupAccess,speciesChoiceEnvelope,speciesChoiceValues,groupTraitValueAllowed,setGroupButtonChoices } from "./species-races";

export const SPECIES_DRAFT_MODELS = [
  { id: "deepseek/deepseek-v4.1-flash", label: "DeepSeek V4.1 Flash" },
  { id: "minimax/minimax-m3.1-flash", label: "MiniMax M3.1 Flash" },
  { id: "z-ai/glm-5.3-flash", label: "GLM 5.3 Flash" },
  { id: "moonshotai/kimi-k3.1-pro", label: "Kimi K3.1 Pro" },
] as const;
export type SpeciesDraftModel = typeof SPECIES_DRAFT_MODELS[number]["id"];
export const SPECIES_BRIEF_LIMIT = 30000;
export const speciesDraftInput = z.object({
  projectId: z.string().uuid(),
  brief: z.string().trim().min(1).max(SPECIES_BRIEF_LIMIT),
  groupCount: z.number().int().min(0).max(5),
  model: z.enum(SPECIES_DRAFT_MODELS.map(model => model.id)),
});

const fact = z.strictObject({ key: z.string(), value: z.string() });
const variation = z.strictObject({ key: z.string(), choices: z.array(z.string()), defaultValue: z.string() });
export const speciesDraftOutput = z.strictObject({
  name: z.string(),
  summary: z.string(),
  bodyForm: z.string(),
  lore: z.array(z.string()),
  traits: z.array(fact),
  variations: z.array(variation),
  groups: z.array(z.strictObject({
    name: z.string(), kind: z.enum(["race", "subspecies", "lineage"]),
    description: z.string(), traits: z.array(fact),
  })),
  assumptions: z.array(z.string()),
});
export type SpeciesDraft = z.infer<typeof speciesDraftOutput>;
export type ValidatedSpeciesDraft = SpeciesDraft & { warnings: string[] };

const normalized = (value: string) => value.trim().toLowerCase();
const fields = SPECIES_QUESTIONNAIRE.flatMap(section => section.questions);
const keys = new Map(fields.map(question => [normalized(question.key), question]));
const forms = new Map(BODY_FORMS.map(form => [normalized(form.id), form.id]));
const speciesTrait = (facts: Property[], key: string) => facts.find(fact => fact.key === key)?.value ?? "";

function cleanFacts(traits: Property[], warnings: string[], label: string) {
  const values = new Map<string, Property>();
  for (const trait of traits.slice(0, 240)) {
    const field = keys.get(normalized(trait.key));
    const value = trait.value.trim().slice(0, 1800);
    if (!field || !value || values.has(field.key)) {
      if (warnings.length < 16 && trait.key.trim()) warnings.push(`${label}: skipped ${trait.key.trim().slice(0, 80)} (unknown, blank or repeated).`);
      continue;
    }
    values.set(field.key, { key: field.key, value });
  }
  return [...values.values()];
}

export function cleanSpeciesDraft(draft: SpeciesDraft, requestedGroups: number): ValidatedSpeciesDraft {
  const warnings: string[] = [];
  const name = draft.name.trim().slice(0, 120);
  const summary = draft.summary.trim().slice(0, 2400);
  const lore = draft.lore.map(paragraph => paragraph.trim().slice(0, 3000)).filter(Boolean).slice(0, 8);
  const traits = cleanFacts(draft.traits, warnings, "Species");
  if (!name || !summary || !lore.length || !traits.length) throw new Error("The model returned an incomplete species draft. Try another model.");

  const bodyForm = forms.get(normalized(draft.bodyForm)) ?? "";
  const variations = new Map<string, SpeciesDraft["variations"][number]>();
  for (const variation of draft.variations.slice(0, 45)) {
    const field = keys.get(normalized(variation.key));
    if (!field || field.rule === false || !speciesTrait(traits, field.key) || variations.has(field.key)) continue;
    const choices = [...new Set(variation.choices.map(choice => choice.trim().slice(0, 160)).filter(Boolean))].slice(0, 12);
    if (choices.length < 2 && !(isPopulationTrait(field.key)&&(choices.length===0||choices.length===1&&choices[0]===variation.defaultValue.trim()))) continue;
    const selected = variation.defaultValue.trim();
    variations.set(field.key, { key: field.key, choices, defaultValue: choices.includes(selected) ? selected : "" });
  }

  // A list of possible appearances is population context, not one individual's value.
  // Preserve an explicit rule when supplied; do not infer a single default from the first option.
  for(const t of traits){
    const q=keys.get(normalized(t.key));
    if(!q||q.rule===false||!isPopulationTrait(t.key)||variations.has(q.key))continue;
    const choices=speciesChoiceValues(t.value);
    const listed=q.options?.length?choices:[];
    variations.set(q.key,{key:q.key,choices:listed,defaultValue:""});
  }
  let parent=[...traits];for(const v of variations.values())parent=setSpeciesRule(parent,v.key,{mode:"choice",options:v.choices,...(v.defaultValue?{defaultValue:v.defaultValue}:{})});
  const seenGroups = new Set<string>();
  const groups = draft.groups.slice(0, requestedGroups).flatMap(group => {
    const groupName = group.name.trim().slice(0, 120);
    const description = group.description.trim().slice(0, 1800);
    const key = normalized(groupName);
    if (!key || key === normalized(name) || seenGroups.has(key)) return [];
    seenGroups.add(key);
    const candidate = cleanFacts(group.traits, warnings, groupName).filter(trait => {
      const base = speciesTrait(traits, trait.key);
      return speciesGroupAccess(parent).canAddDifference(trait.key, group.kind) && groupTraitValueAllowed(parent,trait.key,trait.value) && normalized(base) !== normalized(trait.value);
    });
    const differences = candidate.filter(trait => !anatomyTraitIrrelevant(trait.key, key =>
      speciesTrait(candidate, key) || speciesTrait(traits, key)));
    if (differences.length < group.traits.length && warnings.length < 18) warnings.push(`${groupName}: omitted differences that matched the species, fell outside its group permissions, or did not fit the anatomy.`);
    return [{ name: groupName, kind: group.kind, description, traits: differences }];
  });
  if (groups.length < requestedGroups) warnings.push(`The model supplied ${groups.length} of the ${requestedGroups} requested groups.`);
  const missing = SPECIES_QUESTIONNAIRE.filter(section => !section.questions.some(question => speciesTrait(traits, question.key))).map(section => section.title);
  if (missing.length) warnings.push("Sections with no generated values: " + missing.join(", ") + ".");
  return {
    name, summary, bodyForm, lore, traits, variations: [...variations.values()], groups, warnings,
    assumptions: draft.assumptions.map(note => note.trim().slice(0, 700)).filter(Boolean).slice(0, 12),
  };
}

export function draftSpeciesProperties(draft: ValidatedSpeciesDraft, groupId: () => string): Property[] {
  let properties = [...draft.traits];
  if (draft.bodyForm) properties.push({ key: BODY_FORM_KEY, value: draft.bodyForm });
  for (const variation of draft.variations) {
    properties = setSpeciesRule(properties, variation.key, {
      mode: "choice", options: variation.choices,
      ...(variation.defaultValue ? { defaultValue: variation.defaultValue } : {}),
    });
  }
  for (const group of draft.groups) {
    let groupProperties=group.traits;
    for(const t of group.traits){
      const q=keys.get(normalized(t.key));
      if(!q||!isPopulationTrait(t.key))continue;
      const allowed=speciesChoiceEnvelope(properties,q.key);
      if(allowed!==undefined){if(!groupTraitValueAllowed(properties,q.key,t.value)){groupProperties=groupProperties.filter(f=>f.key!==t.key);continue;}groupProperties=setGroupButtonChoices(properties,groupProperties,q,t.value);}
      else groupProperties=setSpeciesRule(groupProperties,t.key,{mode:"choice",options:[]});
    }
    properties = saveRace(properties, { id: groupId(), name: group.name, kind: group.kind, description: group.description, properties: groupProperties });
  }
  return properties;
}
