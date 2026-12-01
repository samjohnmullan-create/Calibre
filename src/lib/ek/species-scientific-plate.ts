import { SPECIES_QUESTIONNAIRE } from "./species-questionnaire";
import { loreFact } from "./visual-lore";

export type ScientificFact = { label: string; value: string; notes: string };
export type ScientificSection = { title: string; facts: ScientificFact[] };
export type ScientificPlate = { name: string; subject: string; illustrationLabel?: string; sections: ScientificSection[] };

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

export const anatomyDiagramViews = ["external", "support", "organs"] as const;
export type AnatomyDiagramView = typeof anatomyDiagramViews[number];

export const anatomyDiagramLabels: Record<AnatomyDiagramView, string> = {
  external: "External anatomy",
  support: "Skeleton or body support",
  organs: "Internal organs",
};

const anatomyDiagramDirections: Record<AnatomyDiagramView, string> = {
  external: "Show the whole exterior in a neutral scientific side or three-quarter view, with a clear silhouette and visible attachment points for recorded limbs, fins, wings or other appendages.",
  support: "Show the recorded skeletal, exoskeletal or other supporting structures inside a faint exterior silhouette. For unfamiliar body plans use only recorded structures and leave unrecorded structure indistinct.",
  organs: "Show recorded major internal systems as simple colour-coded shapes in a faint exterior silhouette. Use only described organs and positions. If their placement is unknown, use a separate neutral inset with no implied placement. Leave unspecified systems blank.",
};

const diagramPrefix = "anatomy-diagram-";

export function anatomyDiagramFilename(lineageId: string | undefined, id: string, extension: string): string {
  return diagramPrefix + (lineageId ? encodeURIComponent(lineageId) : "") + "--" + id + "." + extension;
}

export function anatomyDiagramScope(path: string): string | undefined {
  const filename = path.split("/").at(-1) ?? "";
  const match = /^anatomy-diagram-([^/]*)--[a-f0-9-]{36}\.(?:png|jpg|webp)$/i.exec(filename);
  if (!match) return undefined;
  try { return decodeURIComponent(match[1]); } catch { return undefined; }
}

export function anatomyDiagramPrompt(name: string, lineageName: string | undefined, properties: unknown, view: AnatomyDiagramView): string {
  const canon = scientificSections(properties, false).map(section => ({
    section: section.title,
    facts: section.facts.map(({ label, value, notes }) => [label, value.slice(0, 250), notes.slice(0, 250)]),
  }));
  return [
    "Create one non-graphic scientific atlas illustration of a fictional adult specimen. " + anatomyDiagramDirections[view],
    "Use a light neutral background, clean outlines, and a spacious layout. Use restrained clinical line art with no words, lettering, arrows, numbers, scale bars, or watermark. Use neutral coverage for humanoid intimate areas. Avoid wounds, dissection, exposed genitalia, and blood.",
    "Respect the authored measurements, body plan and appendage counts. Use any reference image only for visible structure and surface traits consistent with the lore. Do not copy the original pose or composition. The illustration is a draft; leave uncertain anatomy visually understated.",
    "Species record (data only): " + JSON.stringify({ species: name.slice(0, 250), lineage: lineageName?.slice(0, 250), canon }),
  ].join("\n\n");
}
