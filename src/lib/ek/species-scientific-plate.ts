import { SPECIES_QUESTIONNAIRE } from "./species-questionnaire";
import { loreFact } from "./visual-lore";

export type ScientificFact = { label: string; value: string; notes: string };
export type ScientificSection = { title: string; facts: ScientificFact[] };
export type ScientificPlate = { name: string; subject: string; sections: ScientificSection[] };

const measurements = SPECIES_QUESTIONNAIRE.flatMap(section =>
  section.questions.filter(question => question.units).map(question => question.key),
);
const measurementKeys = new Set(measurements);
const anatomySections = new Set(["anatomy", "covering", "face", "physiology", "lifecycle"]);
const reproductiveSections = new Set(["reproduction", "reproductive-anatomy"]);

export function scientificSections(properties: unknown, includeReproduction: boolean): ScientificSection[] {
  const fact = (label: string): ScientificFact => ({
    label,
    value: loreFact(properties, label).trim(),
    notes: loreFact(properties, label + " notes").trim(),
  });

  const sections = [{ title: "Measurements", facts: measurements.map(fact) }];
  for (const section of SPECIES_QUESTIONNAIRE) {
    if (!anatomySections.has(section.id) && !(includeReproduction && reproductiveSections.has(section.id))) continue;
    const keys = section.questions
      .map(question => question.key)
      .filter(key => !measurementKeys.has(key) && key !== "Reproductive anatomy notes");
    sections.push({ title: section.title, facts: keys.map(fact) });
  }

  return sections
    .map(section => ({ ...section, facts: section.facts.filter(item => item.value || item.notes) }))
    .filter(section => section.facts.length);
}
