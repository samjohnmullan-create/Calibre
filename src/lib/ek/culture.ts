import {TENCENT_IMAGE_MODEL} from "./ai/cloud-artwork-models";
import {FIGURE_BACKDROP_LABELS,type FigureBackdrop} from "./figure-backdrop";
import { visualLoreContext, type VisualLoreEntry } from "./visual-lore";
import type { Property } from "./api";

/** Culture blueprint: structured traits stored as ordinary lore properties (comma-joined), so lore stays the one source of truth. */
export interface TraitField { key: string; label: string; options: string[]; multi?: boolean }
export interface TraitSection { id: string; label: string; fields: TraitField[] }

export const CULTURE_TYPES = ["civilisation", "species", "character"];

export const CULTURE_SECTIONS: TraitSection[] = [
  { id: "appearance", label: "Appearance", fields: [
    { key: "Stature", label: "Stature", options: ["Diminutive", "Short", "Average", "Tall", "Towering"] },
    { key: "Build", label: "Build", options: ["Slight", "Lithe", "Athletic", "Stocky", "Heavyset", "Gaunt"] },
    { key: "Distinctive features", label: "Distinctive features", multi: true, options: ["Pointed ears", "Horns", "Tusks", "Tail", "Wings", "Feathers", "Scales", "Fur", "Extra eyes", "Glowing eyes", "Long limbs"] },
    { key: "Face shape", label: "Face shape", options: ["Oval", "Round", "Square", "Heart-shaped", "Long", "Angular"] },
    { key: "Ears", label: "Ears", multi: true, options: ["Rounded", "Pointed", "Long", "Furred", "Finned", "Feathered", "No external ears"] },
    { key: "Nose", label: "Nose", options: ["Straight", "Broad", "Rounded", "Aquiline", "Upturned", "Flat", "Muzzle", "Beak"] },
  ] },
  { id: "hair", label: "Hair & facial hair", fields: [
    { key: "Hair", label: "Hair colour & existing styles", multi: true, options: ["None", "Black", "Brown", "Auburn", "Blonde", "White / silver", "Vivid colours", "Braided", "Shaved", "Chestnut", "Copper", "Red", "Grey", "Blue", "Green", "Pink", "Purple", "Two-tone", "Gradient", "Luminous"] },
    { key: "Hair length", label: "Hair length", options: ["Bald", "Cropped", "Short", "Chin-length", "Shoulder-length", "Mid-back", "Waist-length", "Longer than waist"] },
    { key: "Hair texture", label: "Hair texture", multi: true, options: ["Straight", "Wavy", "Curly", "Coiled", "Fine", "Thick", "Wiry", "Silken"] },
    { key: "Hair style", label: "Hair style", multi: true, options: ["Loose", "Braids", "Locs", "Ponytail", "Bun", "Undercut", "Mohawk", "Topknot", "Shaved patterns"] },
    { key: "Facial hair", label: "Facial hair", multi: true, options: ["None", "Stubble", "Moustache", "Goatee", "Short beard", "Long beard", "Braided beard", "Sideburns"] },
  ] },
  { id: "eyes", label: "Eyes & vision", fields: [
    { key: "Eyes", label: "Eye colour", multi: true, options: ["Dark", "Amber", "Green", "Blue", "Grey", "Gold", "Violet", "Pupil-less", "Luminous", "Brown", "Hazel", "Black", "Silver", "Red", "Pink", "White", "Heterochromia", "Colour-changing"] },
    { key: "Eye shape", label: "Eye shape", multi: true, options: ["Almond", "Round", "Hooded", "Deep-set", "Wide-set", "Upturned", "Downturned"] },
    { key: "Pupil shape", label: "Pupil shape", multi: true, options: ["Round", "Vertical slit", "Horizontal slit", "Rectangular", "Star-shaped", "Multiple", "None"] },
    { key: "Eye features", label: "Eye features", multi: true, options: ["Glowing iris", "Reflective", "Dark sclera", "Coloured sclera", "Third eyelid", "Extra eyes", "Compound eyes"] },
  ] },
  { id: "body", label: "Body proportions", fields: [
    { key: "Shoulders", label: "Shoulders", options: ["Narrow", "Average", "Broad", "Sloping", "Square"] },
    { key: "Chest / bust", label: "Chest / bust profile", options: ["Flat", "Slight", "Average", "Full", "Broad"] },
    { key: "Waist", label: "Waist", options: ["Straight", "Defined", "Broad", "Soft"] },
    { key: "Hips", label: "Hips", options: ["Narrow", "Average", "Broad"] },
    { key: "Limb proportions", label: "Limb proportions", multi: true, options: ["Long arms", "Short arms", "Long legs", "Short legs", "Balanced", "Asymmetric"] },
    { key: "Muscle definition", label: "Muscle definition", options: ["Minimal", "Subtle", "Defined", "Pronounced"] },
    { key: "Body fat distribution", label: "Body fat distribution", multi: true, options: ["Even", "Abdomen", "Hips & thighs", "Upper body", "Lean"] },
  ] },
  { id: "skin", label: "Skin & markings", fields: [
    { key: "Skin tone", label: "Skin tone", multi: true, options: ["Pale", "Fair", "Olive", "Tan", "Brown", "Deep brown", "Ashen grey", "Blue", "Green", "Crimson", "Bronze metallic", "Stone-like"] },
    { key: "Skin texture", label: "Texture", multi: true, options: ["Smooth", "Weathered", "Freckled", "Scaled", "Bark-like", "Crystalline flecks", "Iridescent", "Rough", "Leathery", "Chitinous", "Furred", "Feathered", "Translucent", "Stone", "Metallic"] },
    { key: "Skin undertone", label: "Undertone", multi: true, options: ["Warm", "Cool", "Neutral", "Golden", "Rosy", "Olive", "Ashen"] },
    { key: "Body covering pattern", label: "Covering pattern", multi: true, options: ["Solid", "Striped", "Spotted", "Mottled", "Marbled", "Gradient", "Seasonal colours"] },
    { key: "Markings", label: "Markings", multi: true, options: ["Tattoos", "Runic tattoos", "Ritual scars", "Branding", "War paint", "Bioluminescent patterns", "Birthmarks", "Piercings", "Gilded skin"] },
    { key: "Marking placement", label: "Placement", multi: true, options: ["Face", "Neck", "Shoulders", "Arms", "Hands", "Chest", "Back", "Legs", "Whole body", "Tail", "Wings", "Feet"] },
  ] },
  { id: "diet", label: "Diet & sustenance", fields: [
    { key: "Diet", label: "Diet", options: ["Omnivore", "Herbivore", "Carnivore", "Piscivore", "Fungivore", "Arcane sustenance"] },
    { key: "Staples", label: "Staples", multi: true, options: ["Grains", "Root crops", "Herd animals", "Game", "Fish & seafood", "Fungi", "Fruit & nuts", "Dairy", "Insects"] },
    { key: "Food customs", label: "Customs & taboos", multi: true, options: ["Sacred feasts", "Ritual fasting", "Meat taboo", "Shared communal meals", "Preserved war rations", "Spiced cuisine", "Fermented drinks"] },
  ] },
  { id: "society", label: "Cultural traits", fields: [
    { key: "Social structure", label: "Social structure", options: ["Clan elders", "Matriarchal council", "Patriarchal lineage", "Military meritocracy", "Merchant plutocracy", "Monastic order", "Caste system", "Egalitarian commune"] },
    { key: "Core virtues", label: "Core virtues", multi: true, options: ["Hospitality", "Honour", "Martial valour", "Secrecy", "Trade honesty", "Ancestral devotion", "Curiosity", "Harmony with nature", "Piety", "Freedom"] },
    { key: "Arts & customs", label: "Arts & customs", multi: true, options: ["Oral storytelling", "Song & dance", "Weaving", "Metalwork", "Stone carving", "Calligraphy", "Duelling", "Pilgrimage"] },
    { key: "Outlook", label: "Outlook to outsiders", options: ["Welcoming", "Cautious", "Isolationist", "Expansionist", "Hostile", "Mercantile"] },
  ] },
  { id: "magic", label: "Magic", fields: [
    { key: "Magic attitude", label: "Attitude", options: ["Revered & sacred", "Everyday & natural", "Guild-controlled", "Feared", "Outlawed", "Unknown to them"] },
    { key: "Magic traditions", label: "Traditions", multi: true, options: ["Runic carving", "Herbal alchemy", "Channelled aether", "Blood rites", "Song & incantation", "Geomancy", "Spirit pacts", "Elemental", "Necromancy", "Divine miracles"] },
    { key: "Magic prevalence", label: "Prevalence", options: ["None", "Rare", "Uncommon", "Common", "Universal"] },
  ] },
  { id: "advancement", label: "Advancement", fields: [
    { key: "Technology", label: "Technology", options: ["Stone age", "Bronze age", "Iron age", "Early medieval", "High medieval", "Renaissance", "Early industrial", "Arcane-industrial", "Magitech", "Post-cataclysm"] },
    { key: "Writing", label: "Writing", options: ["None (oral)", "Pictographic", "Runic", "Alphabetic", "Widespread literacy"] },
    { key: "Specialities", label: "Specialities", multi: true, options: ["Seafaring", "Architecture", "Medicine", "Astronomy", "Siegecraft", "Agriculture", "Smithing", "Beast taming", "Navigation"] },
  ] },
  { id: "sexual_physiology", label: "Sexual physiology (optional)", fields: [
    { key: "Breast structure", label: "Breast / secondary sexual structure", multi: true, options: ["None", "Single pair", "Multiple pairs", "Variable number", "Internal only", "External only", "Lactating", "Non-lactating", "Magical equivalent", "Size-difference responsive"] },
    { key: "Breast size range", label: "Typical breast size range", options: ["Flat", "Small", "Medium", "Large", "Very large", "Variable by individual", "Variable by form", "Not applicable"] },
    { key: "Primary anatomy", label: "Primary sexual anatomy", multi: true, options: ["Human-analogue penis", "Human-analogue vagina", "Cloaca", "Multi-orifice", "Internal storage", "External only", "Hermaphroditic", "Seasonal", "Form-dependent", "None / asexual"] },
    { key: "Functional notes", label: "How the organs function", multi: true, options: ["Self-lubricating", "Knotting / locking", "Oviposition capable", "Internal fertilisation", "External fertilisation", "Energy / aether component", "Size-difference compatible", "High sensitivity", "Low sensitivity", "Multiple orgasms common"] },
    { key: "Variation", label: "Variation across the race", multi: true, options: ["By sex", "By subrace", "By caste", "By age", "By individual", "By form (human/seal/etc.)", "Hybrid viable", "Hybrid non-viable", "Magical influence"] },
    { key: "Race-level attitudes", label: "Race-level sexual attitudes", multi: true, options: ["Size difference neutral", "Size difference erotic", "Form preference for mating", "Public / private distinction", "Ritual / sacred component", "No cultural taboo", "Strong cultural taboo"] },
  ] },
  { id: "character_sexual", label: "Character sexual (optional)", fields: [
    { key: "Kinks", label: "Kinks & preferred dynamics", multi: true, options: ["Size difference", "Power exchange", "Oviposition", "Multi-partner", "Public", "Ritual", "Gentle", "Rough", "Sensory play", "Role preference dominant", "Role preference submissive", "None recorded"] },
    { key: "Limits", label: "Limits", multi: true, options: ["No hard limits recorded", "Soft limits only", "Hard limits present", "Form-restricted", "Partner-restricted"] },
    { key: "Sexual secrets", label: "Sexual secrets", multi: true, options: ["Hidden from partners", "Hidden from own people", "Hidden from reader until reveal", "None recorded"] },
    { key: "Deviations from race", label: "Personal deviations from race baseline", multi: true, options: ["Finds multi-breast cumbersome", "Dislikes size difference", "Prefers one form only", "Higher / lower drive than typical", "None"] },
  ] },
];

export const CULTURE_FIELDS = CULTURE_SECTIONS.flatMap((s) => s.fields);
export const FIGURE_KEY = "Figure image";
const keys = new Set([...CULTURE_FIELDS.map((f) => f.key), FIGURE_KEY]);
export const isCultureProperty = (k: string) => keys.has(k);

export function traitValues(props: Property[], key: string): string[] {
  const v = props.find((p) => p.key === key)?.value ?? "";
  return v.split(",").map((s) => s.trim()).filter(Boolean);
}
export function setTrait(props: Property[], key: string, values: string[]): Property[] {
  const clean = [...new Set(values.map((v) => v.trim()).filter(Boolean))];
  const rest = props.filter((p) => p.key !== key);
  return clean.length ? [...rest, { key, value: clean.join(", ") }] : rest;
}
/** Single-choice fields replace; multi-choice fields toggle. */
export function toggleTrait(props: Property[], field: TraitField, option: string): Property[] {
  const have = traitValues(props, field.key);
  if (!field.multi) return setTrait(props, field.key, have.includes(option) ? [] : [option]);
  return setTrait(props, field.key, have.includes(option) ? have.filter((v) => v !== option) : [...have, option]);
}
/** Spark fills only empty fields; anything the author chose is kept. */
export function mergeSuggested(props: Property[], suggested: Property[]): Property[] {
  let out = props;
  for (const s of suggested) {
    const f = CULTURE_FIELDS.find((x) => x.key === s.key);
    if (!f || traitValues(out, f.key).length) continue;
    const vals = s.value.split(",").map((v) => v.trim()).filter(Boolean);
    out = setTrait(out, f.key, f.multi ? vals.slice(0, 4) : vals.slice(0, 1));
  }
  return out;
}

export const FIGURE_MODES = ["lore", "references", "custom"] as const;
export const FIGURE_MODELS = ["openai/gpt-image-2.6-flare", "sourceful/riverflow-v2.6-pro",TENCENT_IMAGE_MODEL] as const;
export const FIGURE_CUSTOM_FIELDS = ["species", "sex", "age", "height", "build", "skin", "hair", "features", "style"] as const;
export type FigureMode = typeof FIGURE_MODES[number];
export type FigureModel = typeof FIGURE_MODELS[number];
export const FIGURE_RESOLUTIONS = ["standard", "high", "ultra"] as const;
export type FigureResolution = typeof FIGURE_RESOLUTIONS[number];
export const FIGURE_SIZES: Record<FigureResolution, string> = {standard:"1024x1536",high:"1536x2304",ultra:"2560x3840"};
export const RIVERFLOW_MAX_SIDE = 4096;
export const RIVERFLOW_MAX_PIXELS = 10_000_000;
export function riverflowCanvasAllowed(width:number,height:number):boolean {return Number.isInteger(width)&&Number.isInteger(height)&&width>=256&&height>=256&&width<=RIVERFLOW_MAX_SIDE&&height<=RIVERFLOW_MAX_SIDE&&width*height<=RIVERFLOW_MAX_PIXELS&&Math.max(width,height)<=16*Math.min(width,height);}
export function figureSize(model:FigureModel,resolution:FigureResolution="standard"):string {return model===FIGURE_MODELS[1]?FIGURE_SIZES[resolution]:FIGURE_SIZES.standard;}
export type FigureCustom = Partial<Record<typeof FIGURE_CUSTOM_FIELDS[number], string>>;

export function figurePrompt(entry: { name: string; type: string; summary?: string | null; properties?: unknown; body_text?: string | null }, brief: string, options?: { mode?: FigureMode; custom?: FigureCustom; species?: VisualLoreEntry|null; backdrop?:FigureBackdrop }) {
  return [
    "Full-body concept art of ONE fantasy figure, standing front view, neutral A-pose, arms slightly away from the body, whole figure visible head to feet, centred, consistent proportions, soft even studio lighting, painterly character-sheet style. "+(options?.backdrop?"Opaque solid "+FIGURE_BACKDROP_LABELS[options.backdrop]+" chroma-key background, flat uniform colour from edge to edge; no gradient, reflections, scenery, floor, shadow, text or colour spill. Leave a generous clear margin around the complete figure.":"Transparent background: no scenery, no floor, no shadow, no text."),
    "BASE LAYER: the figure wears only a simple, modest, form-fitting neutral undergarment base (plain undyed linen wraps covering chest and hips). No clothing, armour, jewellery or held items — those are added later as separate layers. Keep arms, shoulders, legs, neck and face fully visible so skin tone, texture and markings are rendered in clear detail.",
    visualLoreContext(entry,options?.species),
    options?.mode === "references" ? "Use the selected reference images as the primary visual identity and style, while explicit canonical traits take precedence when a reference conflicts." : options?.mode === "custom" ? `CUSTOM APPEARANCE (takes priority over conflicting unlocked lore traits; locked visual DNA remains unchanged; unspecified fields use lore): ${JSON.stringify(Object.fromEntries(Object.entries(options.custom ?? {}).filter(([,value]) => value.trim())))}` : "Use recorded lore and physical traits as the visual identity.",
    `Creator's direction: ${brief || "Represent a typical member faithfully to the traits."}`,
    "Always keep the fixed neutral front-facing A-pose, complete uncropped silhouette, modest base garments and "+(options?.backdrop?"uniform keyed backdrop":"transparent background")+". Match the chosen visual style without changing this framing.",
    "Do not include explicit sexual anatomy or genitalia in the figure; keep the modest base garment covering chest and hips. Sexual physiology details are for lore reference only and are not to be visualised here.",
  ].join("\n\n");
}
