import { GROK_IMAGE_MODEL, MUSE_IMAGE_MODEL } from "./ai/cloud-artwork-models";
import type { Property } from "./api";
import { FIGURE_KEY } from "./culture";
import { visualLoreContext, type VisualLoreEntry } from "./visual-lore";
import { WARDROBE_KEY, wardrobeDirection, wardrobeOf, type WardrobeDesign } from "./wardrobe";

export const clothingModels = ["openai/gpt-image-2.6-flare", "sourceful/riverflow-v2.6-pro", GROK_IMAGE_MODEL, MUSE_IMAGE_MODEL] as const;
export type ClothingModel = typeof clothingModels[number];

export function isWardrobeConceptModel(model: ClothingModel) {
  return model === GROK_IMAGE_MODEL || model === MUSE_IMAGE_MODEL;
}

export const OUTFIT_KEY = "Clothing image";
export const OUTFIT_SOURCE_KEY = "Clothing base figure";
export const OUTFIT_BRIEF_KEY = "Clothing direction";
export const CLOTHING_KEYS = [OUTFIT_KEY, OUTFIT_SOURCE_KEY, OUTFIT_BRIEF_KEY];
export const isClothingProperty = (key: string) => CLOTHING_KEYS.includes(key) || key === WARDROBE_KEY;
export const CLOTHING_OCCASIONS = ["Everyday", "Ceremonial", "Travel", "Battle", "Court"];
export const CLOTHING_MATERIALS = ["Culture-led", "Linen & wool", "Leather & fur", "Silk & embroidery", "Metal & leather"];

export function outfitPath(properties: Property[]): string | null {
  const base = properties.find(p => p.key === FIGURE_KEY)?.value;
  const source = properties.find(p => p.key === OUTFIT_SOURCE_KEY)?.value;
  return base && base === source ? properties.find(p => p.key === OUTFIT_KEY)?.value || null : null;
}
export function saveOutfit(properties: Property[], path: string, source: string, brief: string): Property[] {
  if (properties.find(p => p.key === FIGURE_KEY)?.value !== source) throw new Error("The base figure changed. Generate clothing for the new figure.");
  return [...properties.filter(p => !CLOTHING_KEYS.includes(p.key)), { key: OUTFIT_KEY, value: path }, { key: OUTFIT_SOURCE_KEY, value: source }, { key: OUTFIT_BRIEF_KEY, value: brief }];
}
export function clothingPrompt(entry: { name: string; summary?: string | null; body_text?: string | null; properties?: unknown }, occasion: string, material: string, brief: string, design?: WardrobeDesign, species?: VisualLoreEntry|null, concept = false): string {
  const properties = Array.isArray(entry.properties) ? entry.properties as Property[] : [];
  const direction = concept ? [
    "Make one full-body wardrobe concept illustration of the character in REFERENCE 1 wearing the requested outfit. Preserve their face, hair, body proportions, distinctive markings, pose, camera angle and framing. Use the reference for the character and replace any previous clothing with the outfit described here.",
    "Show the whole dressed figure from head to feet with generous space around the silhouette, on a plain opaque studio background. Render clear garment construction, layers, textures and colours, with no labels, props or additional characters. Clothing must provide modest coverage.",
  ] : [
    "REFERENCE 1 is the original base figure. Create ONLY a transparent clothing overlay fitted to this exact figure, in the identical canvas, front view, pose, proportions, scale and position. Do not reposition or crop anything.",
    "Render only garments, footwear and clothing accessories where they would sit on this figure. ALL body pixels, face, hair, hands, skin, markings and gaps between garments must be fully transparent. Do not draw a mannequin, person, scenery, floor, shadows, text or checkerboard. The original figure will be composited underneath; do not reproduce it. Preserve the reference's painterly style and lighting. Clothing must provide modest coverage.",
  ];
  return [
    ...direction,
    `Occasion: ${occasion}. Materials: ${material === "Culture-led" ? "Choose from the recorded culture and advancement" : material}.`,
    visualLoreContext(entry,species),
    `Creator's clothing direction: ${brief || "Design a culturally appropriate outfit."}`,
    `Outfit slots (honour every specified item; None means no item in that slot; adapt garments to the reference anatomy):\n${wardrobeDirection(design ?? wardrobeOf(properties))}`,
  ].join("\n\n");
}
export const OUTFIT_LIBRARY_KEY="_wardrobe_outfits";
export type SavedOutfit={name:string;path:string;source:string;design:WardrobeDesign};
export function savedOutfits(properties:Property[]):SavedOutfit[]{
  try{
    const items:unknown=JSON.parse(properties.find(p=>p.key===OUTFIT_LIBRARY_KEY)?.value??"[]");
    if(!Array.isArray(items))return [];
    return items.filter(x=>x&&typeof x.name==="string"&&typeof x.path==="string"&&typeof x.source==="string"&&x.design&&typeof x.design==="object").slice(0,50);
  }catch{return [];}
}
export function rememberOutfit(properties:Property[],item:SavedOutfit):Property[]{
  const list=savedOutfits(properties).filter(x=>x.path!==item.path);
  if(list.length>=50)throw new Error("Wardrobe is full. Remove an outfit before saving another.");
  return [...properties.filter(p=>p.key!==OUTFIT_LIBRARY_KEY),{key:OUTFIT_LIBRARY_KEY,value:JSON.stringify([...list,{...item,name:item.name.trim().slice(0,80)||"Outfit"}])}];
}
export function forgetOutfit(properties:Property[],path:string):Property[]{
  const list=savedOutfits(properties).filter(x=>x.path!==path);
  return [...properties.filter(p=>p.key!==OUTFIT_LIBRARY_KEY),{key:OUTFIT_LIBRARY_KEY,value:JSON.stringify(list)}];
}
