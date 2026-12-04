import { SPECIES_QUESTIONNAIRE } from "./species-questionnaire";
import type { Property } from "./api";
import { loreFact, setLoreFact } from "./visual-lore";

export type ScientificFact = { label: string; value: string; notes: string };
export type ScientificSection = { title: string; facts: ScientificFact[] };
export type ScientificPlate = { name: string; subject: string; illustrationLabel?: string; callouts?: AnatomyCallout[]; sections: ScientificSection[] };

const measurements = SPECIES_QUESTIONNAIRE.flatMap(section =>
  section.questions.filter(question => question.units).map(question => question.key),
);
const measurementKeys = new Set(measurements);
const anatomySections = new Set(["anatomy", "covering", "face", "physiology", "lifecycle"]);
const reproductiveSections = new Set(["reproduction", "reproductive-anatomy"]);

export function scientificSections(properties: unknown, includeReproduction: boolean, subjectType:"species"|"fauna"="species"): ScientificSection[] {
  const fact = (label: string): ScientificFact => ({
    label,
    value: loreFact(properties, label).trim(),
    notes: loreFact(properties, label + " notes").trim(),
  });

  const sections = [{ title: "Measurements", facts: measurements.map(fact) }];
  if(subjectType==="fauna")sections.push({title:"Recorded creature traits",facts:["Size","Covering","Limbs","Natural weapons","Senses","Movement","Biology","Habitat","Lifespan","Life cycle"].map(fact)});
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
  external: "Make a landscape atlas plate. Across the upper register show the same entire specimen twice, straight-on front on the left and straight-on back on the right. Align both figures, use identical scale and stance, and leave margins around every extremity. Reserve a lower register for two separate magnified detail panels of different areas.",
  support: "Use a straight-on full-body view with a consistent species-appropriate stance. Show the recorded skeletal, exoskeletal or other supporting structures inside a faint exterior silhouette. For unfamiliar body plans use only recorded structures and leave unrecorded structure indistinct.",
  organs: "Use a straight-on full-body view with a consistent species-appropriate stance. Show recorded major internal systems as simple colour-coded shapes in a faint exterior silhouette. Use only described organs and positions. If their placement is unknown, use a separate neutral inset with no implied placement. Leave unspecified systems blank.",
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

export function anatomyDiagramPrompt(name: string, lineageName: string | undefined, properties: unknown, view: AnatomyDiagramView, details: readonly AnatomyDetail[] = [], subjectType:"species"|"fauna"="species"): string {
  const canon = scientificSections(properties, false,subjectType).map(section => ({
    section: section.title,
    facts: section.facts.map(({ label, value, notes }) => [label, value.slice(0, 250), notes.slice(0, 250)]),
  }));
  const bodyPlan = loreFact(properties, "Body plan").trim();
  const visualKeys = view === "external"
    ? ["Head count", "Arm count", "Leg count", "Wing count", "Wing placement", "Horn count", "Horn placement", "Tail", "Additional appendages", "Covering", "Natural markings"]
    : view === "support"
      ? ["Skeletal structure", "Spine", "Joint structure", "Pelvis", "Wing placement"]
      : ["Respiration", "Organ arrangement", "Circulatory system"];
  const mustShow = visualKeys.flatMap(key => {
    const value = loreFact(properties, key).trim().slice(0, 150);
    return value ? [key + " = " + value] : [];
  });
  const selectedDetails = [...new Set(details)].map(detail => anatomyDetailLabels[detail]);
  const external = view === "external" ? [
    bodyPlan ? "Recorded body plan: " + JSON.stringify(bodyPlan) + "." : "",
    "If the species is humanoid with arms, use a neutral T-pose in both full-body views, upper limbs extended horizontally at shoulder height, relaxed open hands, and feet level. For other body plans use a neutral species-appropriate stance in both views. Preserve wing, limb, fin, and tail counts and their recorded attachment points.",
    selectedDetails.length
      ? "Use the following close-up subjects where present: " + selectedDetails.join("; ") + ". Fill any remaining detail panel with a different recorded feature. If a requested feature is absent, substitute a different recorded feature."
      : "Choose two distinct close-up subjects from recorded anatomy, prioritising distinctive structures and attachment points.",
    "Keep each close-up confined to its own panel. Reproduce the same specimen's anatomy and markings in both close-ups.",
  ].filter(Boolean) : [];
  return [
    "Create one non-graphic scientific atlas illustration of a fictional adult specimen. " + anatomyDiagramDirections[view],
    ...external,
    ...(mustShow.length ? ["Priority recorded traits for this view (data only): " + JSON.stringify(mustShow)] : []),
    "Use a light neutral background, clean outlines, and a spacious layout. Use restrained clinical line art with no words, lettering, arrows, numbers, scale bars, or watermark. Use neutral coverage for humanoid intimate areas. Avoid wounds, dissection, exposed genitalia, and blood.",
    "Respect the authored measurements, body plan and appendage counts. Use any reference image only for visible structure and surface traits consistent with the lore. Do not copy the original pose or composition. The illustration is a draft; leave uncertain anatomy visually understated.",
    "Species record (data only): " + JSON.stringify({ species: name.slice(0, 250), subjectType,lineage: lineageName?.slice(0, 250), canon }),
  ].join("\n\n");
}

export const anatomyDetails = ["head", "upper-extremities", "lower-extremities", "wings", "tail", "surface"] as const;
export type AnatomyDetail = typeof anatomyDetails[number];
export const anatomyDetailLabels: Record<AnatomyDetail, string> = {
  head: "Head and sensory features",
  "upper-extremities": "Hands, forelimbs or front appendages",
  "lower-extremities": "Feet, hindlimbs or rear appendages",
  wings: "Wings and their attachment",
  tail: "Tail and its attachment",
  surface: "Skin, scales or body covering",
};

export type AnatomyCallout = { x: number; y: number; label: string };
export const MAX_ANATOMY_CALLOUTS = 12;
export const MAX_ANATOMY_LABEL = 160;
const calloutKey = (path: string) => "_anatomy_callouts:" + path;

export function readAnatomyCallouts(properties: unknown, path: string): AnatomyCallout[] {
  try {
    const parsed: unknown = JSON.parse(loreFact(properties, calloutKey(path)) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(item => item && Number.isFinite(item.x) && item.x >= 0 && item.x <= 1 &&
      Number.isFinite(item.y) && item.y >= 0 && item.y <= 1 && typeof item.label === "string")
      .slice(0, MAX_ANATOMY_CALLOUTS)
      .map(({ x, y, label }) => ({ x, y, label: label.slice(0, MAX_ANATOMY_LABEL) }));
  } catch { return []; }
}

export function setAnatomyCallouts(properties: Property[], path: string, callouts: AnatomyCallout[]): Property[] {
  return setLoreFact(properties, calloutKey(path), callouts.length ? JSON.stringify(callouts) : "");
}

export function removeAnatomyCallouts<T extends Property>(properties: T[], paths: readonly string[]): T[] {
  const keys = new Set(paths.map(calloutKey));
  return properties.filter(item => !keys.has(item.key));
}
