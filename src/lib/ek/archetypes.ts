import {artStyleDirection,type ArtStyle} from "./artwork-controls";
import { visualLoreContext, withSpeciesDefaults, type VisualLoreEntry } from "./visual-lore";
import { identityDescription } from "./character-identity";
import type { Property } from "./api";
import { SPECIES_BODY_PLAN } from "./species-questionnaire";
import { wardrobeDirection, wardrobeOf, wardrobeAssetKind, wardrobeDesignText } from "./wardrobe";

/**
 * What an entry *is* decides its dossier, attributes and Spark artwork.
 * Body form is an ordinary lore property, so a dragon filed as a species or a character
 * is never drawn as a dressed humanoid.
 */
export const BODY_FORM_KEY = "Body form";
export const BODY_FORMS = [
  { id: "Humanoid", hint: "Walks upright — humans, elves, dwarves, orcs, beast-folk" },
  { id: "Dragon / wyrm", hint: "Dragons, drakes, wyverns, wyrms" },
  { id: "Beast", hint: "Wolves, great cats, gryphons, boars, horses" },
  { id: "Monster / aberration", hint: "Hydras, basilisks, horrors with no natural kin" },
  { id: "Serpent / aquatic", hint: "Sea serpents, krakens, eels, leviathans" },
  { id: "Avian", hint: "Rocs, phoenixes, birds of every kind" },
  { id: "Insectoid / arachnid", hint: "Giant spiders, swarms, chitin-clad hives" },
  { id: "Spirit / elemental", hint: "Wraiths, fire elementals, wisps" },
  { id: "Construct / undead", hint: "Golems, animated armour, skeletal hosts" },
  { id: "Plant-like", hint: "Treants, fungal folk, walking blooms" },
] as const;
export type BodyForm = (typeof BODY_FORMS)[number]["id"];
/** Types whose body can be anything — the author picks, Spark never assumes humanoid for beasts. */
const PLAN_FORMS = new Map<string,BodyForm>([
  ["humanoid","Humanoid"],
  ["quadruped","Beast"],
  ["serpentine","Serpent / aquatic"],
  ["aquatic","Serpent / aquatic"],
  ["avian","Avian"],
  ["arthropod","Insectoid / arachnid"],
  ["amorphous","Monster / aberration"],
]);

export const FORM_TYPES = ["species", "character", "ruler", "civilisation", "fauna"];

const FORM_WORDS: [BodyForm, RegExp][] = [
  ["Dragon / wyrm", /\b(dragon|dragons|drake|drakes|wyrm|wyrms|wyvern|wyverns|draconic|dragonkind)\b/i],
  ["Serpent / aquatic", /\b(kraken|leviathan|sea[- ]serpent|serpents?|eels?|squid|octopus|whale|mer-?beast)\b/i],
  ["Avian", /\b(roc|phoenix|bird|birds|hawk|eagle|owl|raven|crow|griffin-?bird)\b/i],
  ["Insectoid / arachnid", /\b(spider|spiders|arachnid|insect|insects|insectoid|beetle|ant|wasp|mantis|scorpion|hive)\b/i],
  ["Spirit / elemental", /\b(spirit|spirits|wraith|ghost|elemental|wisp|shade|phantom)\b/i],
  ["Construct / undead", /\b(golem|construct|automaton|skeleton|undead|lich|zombie|revenant)\b/i],
  ["Monster / aberration", /\b(hydra|basilisk|chimera|manticore|behemoth|horror|aberration|monster|beholder)\b/i],
  ["Beast", /\b(beast|beasts|wolf|wolves|hound|bear|boar|lion|tiger|cat|stag|horse|gryphon|griffin|griffon|ox|elk|mammoth|ape)\b/i],
];
const HUMANOID_WORDS = /\b(humanoid|people|folk|elf|elves|elven|dwarf|dwarves|human|humans|orc|orcs|goblin|halfling|giant|giants|tribe|kin|race)\b/i;

const propText = (props: Property[], key: string) => props.find((p) => p.key === key)?.value?.trim() ?? "";
const propsOf = (properties: unknown): Property[] => (Array.isArray(properties) ? (properties as Property[]).filter((p) => p && typeof p.key === "string") : []);

export interface EntryShape { name: string; type: string; summary?: string | null; properties?: unknown; body_text?: string | null }

/** The chosen body form, or a careful guess from the name, summary and classification (never the whole story text). */
export function bodyForm(entry: EntryShape): BodyForm {
  const props = propsOf(entry.properties);
  const chosen = BODY_FORMS.find((f) => f.id.toLowerCase() === propText(props, BODY_FORM_KEY).toLowerCase());
  if (chosen && !(entry.type === "fauna" && chosen.id === "Humanoid")) return chosen.id; // fauna are never people
  const planned = PLAN_FORMS.get(propText(props, SPECIES_BODY_PLAN.key).toLowerCase());
  if (planned && !(entry.type === "fauna" && planned === "Humanoid")) return planned;
  // A person's name ("Grey Wolf") says nothing about their body, so characters and rulers are judged by description only.
  const named = !["character", "ruler"].includes(entry.type);
  const clue = [named ? entry.name : "", entry.summary ?? "", propText(props, "Classification"), propText(props, "Species")].join(" ");
  const hit = FORM_WORDS.find(([, re]) => re.test(clue));
  if (entry.type === "fauna") return hit?.[0] ?? "Beast";
  if (hit && !HUMANOID_WORDS.test(clue)) return hit[0];
  return "Humanoid";
}
export const hasBodyForm = (type: string) => FORM_TYPES.includes(type);
/** Humanoid figures, wardrobes and clothing layers apply only to these. */
export function isHumanoid(entry: EntryShape): boolean {
  if (!["species", "character", "civilisation"].includes(entry.type)) return false;
  return bodyForm(entry) === "Humanoid";
}
export function isCreature(entry: EntryShape): boolean {
  return hasBodyForm(entry.type) && bodyForm(entry) !== "Humanoid";
}
export const isSapient = (props: Property[]) => /sapient|ancient/i.test(propText(props, "Intelligence"));

/** Spark artwork kinds — one per kind of thing, each with its own rules. */
export type ArtworkKind = "portrait" | "creature" | "botanical" | "relic" | "divine" | "architecture" | "landscape" | "culture" | "scene" | "emblem" | "illustration";
export interface ArtworkSpec { kind: ArtworkKind; label: string; description: string; size: "1024x1024" | "1536x1024" | "1024x1536"; transparent: boolean }
const SPECS: Record<ArtworkKind, Omit<ArtworkSpec, "kind">> = {
  portrait: { label: "Character portrait", description: "Waist-up painted portrait, dressed and equipped as the lore describes.", size: "1024x1536", transparent: false },
  creature: { label: "Creature concept art", description: "Whole creature in a natural pose, true to its anatomy — no clothing, no human pose.", size: "1536x1024", transparent: true },
  botanical: { label: "Botanical study", description: "Specimen illustration with roots, leaves, blooms and seeds.", size: "1024x1536", transparent: true },
  relic: { label: "Relic concept view", description: "The object alone, with its materials, engravings and aura.", size: "1024x1024", transparent: true },
  divine: { label: "Mythic avatar", description: "The deity's manifestation, shaped by its domain.", size: "1024x1536", transparent: false },
  architecture: { label: "Architectural vignette", description: "The place itself — walls, rooftops, gates or ruins in their setting.", size: "1536x1024", transparent: false },
  landscape: { label: "Landscape vista", description: "A sweeping view of the land, its terrain, weather and light.", size: "1536x1024", transparent: false },
  culture: { label: "Cultural scene", description: "Everyday life of this people in their homeland.", size: "1536x1024", transparent: false },
  scene: { label: "History painting", description: "The decisive moment of the event.", size: "1536x1024", transparent: false },
  emblem: { label: "Emblem", description: "A symbol or sigil for this group, faith or art.", size: "1024x1024", transparent: true },
  illustration: { label: "Illustration", description: "An evocative illustration of the idea.", size: "1536x1024", transparent: false },
};

export function artworkKind(entry: EntryShape): ArtworkKind {
  const t = entry.type;
  if (hasBodyForm(t)) {
    const form = bodyForm(entry);
    if (form === "Plant-like") return "botanical";
    if (form !== "Humanoid") return "creature";
    return t === "civilisation" ? "culture" : "portrait";
  }
  if (t === "flora") return "botanical";
  if (t === "artefact") return "relic";
  if (t === "deity") return "divine";
  if (["settlement", "landmark"].includes(t)) return "architecture";
  if (["region", "continent", "world", "biome", "territory", "kingdom", "road"].includes(t)) return "landscape";
  if (t === "event") return "scene";
  if (["faction", "religion", "magic", "language"].includes(t)) return "emblem";
  return "illustration";
}
export function artworkSpec(entry: EntryShape): ArtworkSpec { const kind = artworkKind(entry); const asset=entry.type==="artefact"?wardrobeAssetKind(entry.properties):null; return asset?{kind,...SPECS[kind],label:asset==="garment"?"Isolated garment artwork":"Isolated outfit collection",description:asset==="garment"?"One garment, isolated on transparent background; no person or mannequin.":"Separate garments arranged as a flat lay, isolated on transparent background; no person or mannequin."}:{ kind, ...SPECS[kind] }; }

/** Property keys that hold files, layouts or machine data — never sent to Spark as description. */
const NOT_DESCRIPTIVE = /image|path|style|wardrobe|banner|token|heraldry|^_|^Deep dive · /i;
export function describingFacts(properties: unknown, limit = 40): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of propsOf(properties)) {
    const v = typeof p.value === "string" ? p.value.trim() : "";
    if (!p.key.trim() || !v || NOT_DESCRIPTIVE.test(p.key) || v.startsWith("{") || /\.(webp|png|jpe?g)$/i.test(v)) continue;
    if (Object.keys(out).length >= limit) break;
    out[p.key] = v.slice(0, 400);
  }
  return out;
}

const RULES: Record<ArtworkKind, string> = {
  portrait: "Painted fantasy character portrait of ONE individual, waist-up, three-quarter view, expressive face, Follow the creator’s outfit direction and the individual’s explicitly recorded clothing. When clothing is unspecified, use simple, plain everyday clothing suited to the subject’s anatomy. Include armour, jewellery, weapons or equipment only when requested or explicitly recorded for this individual. Identity references guide likeness only unless the creator selects an outfit reference. Softly painted backdrop that hints at their home or calling. Painterly, richly lit, no text.",
  creature: "Full-body creature concept art of ONE creature, whole body visible from snout or head to tail, in a natural dynamic posture for its anatomy (coiled, perched, prowling, swimming, wings spread — whatever fits). Render its hide, scales, fur, feathers or carapace in detail, plus horns, wings, limbs, tail and any elemental glow the lore describes. It is NOT a person: no human face, no humanoid standing A-pose, no clothing, no armour, no wraps, no saddle, no jewellery, no held items. Isolated on a fully transparent background — no scenery, no ground, no shadow, no text.",
  botanical: "Botanical specimen illustration of ONE plant or fungus, the whole organism visible: roots or mycelium, stems, leaves, blooms, fruit or seed pods, with any bioluminescence or magical traits the lore describes. Scientific field-guide composition with fine painterly detail. Isolated on a fully transparent background — no pot, no ground, no labels, no text.",
  relic: "Concept view of ONE object, centred and fully visible, three-quarter angle showing its form, materials, wear, engravings, gems and any magical aura the lore describes. Nobody holds it. Isolated on a fully transparent background — no table, no stand, no hands, no text.",
  divine: "Mythic depiction of a deity's manifestation, towering and otherworldly, its form shaped by its domain, symbol and aspect — not necessarily human. Dramatic celestial or elemental lighting, devotional painting quality, no worshippers in front of it, no text.",
  architecture: "Architectural vignette of the place itself: its walls, rooftops, towers, gates, streets or ruins in their surrounding terrain, three-quarter elevated view, materials and building style faithful to the lore, signs of the life lived there. Painterly concept art, no text, no map labels.",
  landscape: "Sweeping fantasy landscape vista of this land: its terrain, waterways, vegetation, weather and light as the lore describes, a sense of scale and distance, small signs of who lives there if any. Painterly environment concept art, no text, no map, no borders.",
  culture: "A scene of everyday life among this people in their homeland: their dress, architecture, crafts, food and customs as the lore describes, several figures going about life, warm painterly concept art, no text.",
  scene: "Dramatic history painting of the decisive moment of this event, with its participants, setting, weather and stakes as the lore describes. Composed like a classical narrative painting, no text, no captions.",
  emblem: "ONE bold emblem or sigil that represents this group, faith, art or tongue — a symbolic device built from motifs in the lore, crisp silhouette, metallic or painted finish, centred. Isolated on a fully transparent background — no banner, no frame, no letters or words.",
  illustration: "One evocative fantasy illustration that captures this idea, its mood and key images from the lore. Painterly, no text.",
};

/** Medium-neutral subject requirements for explicit style choices. Legacy default rules remain unchanged. */
const SUBJECT_RULES:Record<ArtworkKind,string>={
 portrait:"Depict ONE individual. Waist-up, three-quarter view unless explicitly requested otherwise. Preserve identity, canonical age, anatomy, distinctive features and recorded clothing. When unspecified, use plain everyday clothing suited to the subject; no invented armour, weapons or jewellery. Backdrop consistent with the subject's lore.",
 creature:"Depict ONE complete creature, with all anatomy, limbs, tail and distinctive features faithfully represented. Natural posture for its anatomy; not a person. No clothing, armour, accessories or human posing. Fully transparent background, no scenery, ground or shadow.",
 botanical:"Depict ONE complete plant or fungus specimen with roots, leaves, stems, flowers and other documented parts. Preserve botanical details. Fully transparent background, no pot, scenery, ground or labels.",
 relic:"Depict ONE complete isolated object, centred, with its recorded materials, construction, wear and details. Fully transparent background, no table, stand, hands or shadow.",
 divine:"Depict the deity's recorded manifestation and domain faithfully, not necessarily human. Preserve symbols, scale and elemental features; no worshippers obscuring the subject.",
 architecture:"Depict the actual recorded place, its structures, materials and surrounding terrain. Show spatial relationships and architectural detail; no map labels.",
 landscape:"Depict the recorded land, terrain, waterways, vegetation, weather and scale faithfully; no map borders or labels.",
 culture:"Depict everyday life among this people, using their recorded dress, architecture, crafts, food and customs. Preserve cultural identity.",
 scene:"Depict the decisive moment of this historical event as recorded, with its participants, setting, weather and stakes. Respect chronology, individual identities and lore; do not invent a different event.",
 emblem:"Create ONE centred emblem or sigil using recorded motifs, a crisp readable silhouette and the requested medium. Fully transparent background, no banner, frame or text.",
 illustration:"Depict the central idea and its specific recorded subjects, atmosphere and details faithfully."
};
const FORM_NOTES: Partial<Record<BodyForm, string>> = {
  "Dragon / wyrm": "Body form: dragon — reptilian, scaled, horned head, long neck and tail; wings only if the lore does not say otherwise.",
  Beast: "Body form: beast — a natural animal body, standing or moving on its limbs.",
  "Monster / aberration": "Body form: monster — unnatural anatomy exactly as described.",
  "Serpent / aquatic": "Body form: serpentine or aquatic — fins, coils or tentacles as described.",
  Avian: "Body form: avian — feathered, beaked, winged.",
  "Insectoid / arachnid": "Body form: insectoid or arachnid — chitin, segmented limbs, multiple eyes as described.",
  "Spirit / elemental": "Body form: spirit or elemental — partly ethereal, made of its element, translucent edges.",
  "Construct / undead": "Body form: construct or undead — built or risen matter as described.",
  "Plant-like": "Body form: plant-like — bark, leaves, roots or fungal tissue.",
};

/** Clothing the entry itself records (Wardrobe design slots and brief), or "" when the lore item specifies none. */
export function loreClothing(properties: unknown): string {
  const design = wardrobeOf(propsOf(properties));
  return [wardrobeDirection(design).replace(/\n/g, "; "), design.brief.trim()].filter(Boolean).join("; ");
}

/** The full prompt Spark paints from. Built only from the entry's own canon plus the creator's direction. */
export function artworkPrompt(entry: EntryShape, brief = "", portraitRules?: string, species?: VisualLoreEntry|null, style?:ArtStyle): string {
  const effective = withSpeciesDefaults(entry,species);
  const spec = artworkSpec(effective);
  const form = hasBodyForm(entry.type) ? bodyForm(effective) : null;
  const asset=entry.type==="artefact"?wardrobeAssetKind(entry.properties):null;
  const assetDirection=asset==="garment"?"Create one isolated garment or accessory, complete and fully visible, showing construction, fabric, stitching and fastenings. No wearer, body parts, mannequin, hanger, scenery, ground, labels or drop shadow. Fully transparent background.":asset==="outfit"?"Create a coherent flat lay of the recorded garments and accessories, individually visible with space between pieces. No wearer, mannequin, human body, scenery, labels or shadow. Fully transparent background. Follow every specified slot; None means no garment in that slot.":" ";
  return [
    asset ? assetDirection : spec.kind === "portrait" && portraitRules ? portraitRules : style&&style!=="default" ? SUBJECT_RULES[spec.kind] : RULES[spec.kind],
    artStyleDirection(style),
    asset==="outfit"?wardrobeDesignText(wardrobeOf(propsOf(entry.properties))):"",
    form && FORM_NOTES[form] ? FORM_NOTES[form] : "",
    `SUBJECT: "${entry.name}" (${entry.type}). Make it unmistakably THIS ${entry.type}, distinct from generic ${(spec.kind === "portrait" && portraitRules || style&&style!=="default") ? "stock imagery" : "fantasy stock"} — use every specific detail below.`,
    ["character","ruler"].includes(entry.type) ? identityDescription(entry.properties) : "",
    visualLoreContext(entry,species),
    !portraitRules && (spec.kind==="portrait"||spec.kind==="culture") && loreClothing(entry.properties) ? "Recorded wardrobe design: "+loreClothing(entry.properties)+". Fit the specified clothing to this subject and preserve their individual identity." : "",
    `Creator's direction: ${brief.trim() || "Stay faithful to the facts and lore."}`,
    "Never include text, letters, numbers, watermarks or signatures.",
  ].filter(Boolean).join("\n\n");
}

/** Each type's own page: dossier title and the facts shown at a glance. */
export interface Dossier { title: string; vitals: string[] }
const DOSSIERS: Record<string, Dossier> = {
  character: { title: "Character dossier", vitals: ["Species", "Sex", "Age", "Occupation", "Allegiance", "Home"] },
  ruler: { title: "Ruler's dossier", vitals: ["Species", "Sex", "Age", "Titles & styles", "Realm", "Seat", "Reign"] },
  species: { title: "Species dossier", vitals: ["Classification", "Stature", "Lifespan", "Homeland", "Technology"] },
  creature: { title: "Creature dossier", vitals: [BODY_FORM_KEY, "Size", "Diet", "Temperament", "Movement", "Breath & element", "Rarity"] },
  flora: { title: "Botanical record", vitals: ["Growth form", "Effects", "Habitat", "Rarity"] },
  civilisation: { title: "Culture dossier", vitals: ["Homeland", "Government", "Social structure", "Technology", "Outlook"] },
  world: { title: "World codex", vitals: ["Suns & moons", "Ages & eras", "Peoples"] },
  continent: { title: "Continent survey", vitals: ["Climate bands", "Realms", "Coasts & seas"] },
  kingdom: { title: "Realm dossier", vitals: ["Government", "Capital", "Ruling dynasty", "Population"] },
  region: { title: "Regional survey", vitals: ["Topography", "Elevation", "Climate & weather hazards", "Travel & passability"] },
  settlement: { title: "Town record", vitals: ["Settlement tier", "Population", "Governance", "Character", "Built from"] },
  landmark: { title: "Site record", vitals: ["Site type", "Condition", "Access", "Aura"] },
  road: { title: "Route record", vitals: ["Route kind", "Surface & condition", "Tolls & checkpoints", "Seasonal access"] },
  territory: { title: "Territory brief", vitals: ["Status", "Controlled by", "Claimants"] },
  biome: { title: "Biome survey", vitals: ["Biome kind", "Climate", "Hazards"] },
  faction: { title: "Faction dossier", vitals: ["Faction kind", "Leader", "Seat", "Motto", "Reach"] },
  deity: { title: "Divine record", vitals: ["Domain", "Divine rank", "Symbol", "Disposition"] },
  religion: { title: "Faith record", vitals: ["Structure", "Standing", "Holy symbol", "Clergy"] },
  magic: { title: "Arcane treatise", vitals: ["Source", "Cost", "Hardness", "Prevalence"] },
  artefact: { title: "Relic record", vitals: ["Item kind", "Rarity", "Materials", "Attunement"] },
  event: { title: "Chronicle entry", vitals: ["Event kind", "Location", "Scale", "Outcome"] },
  language: { title: "Language notes", vitals: ["Status", "Speakers", "Script", "Tone"] },
  story: { title: "Story note", vitals: ["Note kind", "Story status"] },
  lore: { title: "Lore fragment", vitals: ["Lore status", "Source", "Reliability"] },
  idea: { title: "Idea", vitals: ["Idea status"] },
};
/** Dossier key: creature-bodied species and beasts share the creature dossier. */
export function dossierKey(entry: EntryShape): string {
  if (entry.type === "fauna" || (entry.type === "species" && isCreature(entry))) return "creature";
  return entry.type;
}
export function dossierFor(entry: EntryShape, label: string): Dossier {
  const d = DOSSIERS[dossierKey(entry)];
  if (!d) return { title: label, vitals: [] };
  if (isCreature(entry) && entry.type !== "fauna" && entry.type !== "species") return { ...d, vitals: [BODY_FORM_KEY, ...d.vitals] };
  return d;
}
/** At-a-glance facts that are actually filled in, in dossier order. Long values are trimmed for the strip. */
export function vitals(entry: EntryShape, label: string): { key: string; value: string }[] {
  const props = propsOf(entry.properties);
  return dossierFor(entry, label).vitals.map((key) => {
    const value = key === BODY_FORM_KEY && hasBodyForm(entry.type) ? bodyForm(entry) : propText(props, key);
    return { key, value: value.length > 80 ? `${value.slice(0, 77)}…` : value };
  }).filter((v) => v.value);
}
