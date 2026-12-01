import type { Property } from "./api";

export const WARDROBE_KEY = "Wardrobe design";
export const WARDROBE_SLOTS = [
  { id: "head", label: "Head" }, { id: "neck", label: "Neck" },
  { id: "shoulders", label: "Shoulders" }, { id: "torso", label: "Torso" },
  { id: "back", label: "Back" }, { id: "wrists", label: "Wrists" },
  { id: "hands", label: "Hands" }, { id: "fingers", label: "Fingers" },
  { id: "waist", label: "Waist" }, { id: "legs", label: "Legs" },
  { id: "feet", label: "Feet" },
] as const;
export type WardrobeSlot = typeof WARDROBE_SLOTS[number]["id"];
export interface WardrobeDesign {
  slots: Partial<Record<WardrobeSlot, string>>;
  occasion: string;
  material: string;
  brief: string;
}
export function cleanWardrobe(value: unknown): WardrobeDesign {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const source = raw.slots && typeof raw.slots === "object" ? raw.slots as Record<string, unknown> : {};
  const slots: WardrobeDesign["slots"] = {};
  for (const { id } of WARDROBE_SLOTS) {
    if (typeof source[id] === "string" && source[id].trim()) slots[id] = source[id].trim().slice(0, 500);
  }
  return { slots, occasion: typeof raw.occasion === "string" ? raw.occasion : "Everyday", material: typeof raw.material === "string" ? raw.material : "Culture-led", brief: typeof raw.brief === "string" ? raw.brief.slice(0, 2000) : "" };
}
export function wardrobeOf(properties: Property[]): WardrobeDesign {
  try { return cleanWardrobe(JSON.parse(properties.find(p => p.key === WARDROBE_KEY)?.value ?? "{}")); }
  catch { return cleanWardrobe(null); }
}
export function saveWardrobe(properties: Property[], design: WardrobeDesign): Property[] {
  return [...properties.filter(p => p.key !== WARDROBE_KEY), { key: WARDROBE_KEY, value: JSON.stringify(cleanWardrobe(design)) }];
}
export function mergeWardrobe(design: WardrobeDesign, suggestions: WardrobeDesign["slots"]): WardrobeDesign {
  const slots = { ...design.slots };
  for (const { id } of WARDROBE_SLOTS) if (!slots[id]?.trim() && suggestions[id]?.trim()) slots[id] = suggestions[id];
  return cleanWardrobe({ ...design, slots });
}
export function wardrobeDirection(design: WardrobeDesign): string {
  return WARDROBE_SLOTS.filter(s => design.slots[s.id]).map(s => `${s.label}: ${design.slots[s.id]}`).join("\n");
}
/** Stored with ordinary artefact lore; no image paths or rendered figure layers. */
export const WARDROBE_ASSET_KEY="_wardrobe_asset_kind";
export function wardrobeAssetKind(value:unknown):"garment"|"outfit"|null {
 const kind=Array.isArray(value)?value.find(p=>p?.key===WARDROBE_ASSET_KEY)?.value:undefined;
 return kind==="garment"||kind==="outfit"?kind:null;
}
export function wardrobeDesignText(design:WardrobeDesign):string {
 const slots=wardrobeDirection(design);
 if(!slots&&!design.brief.trim())return "";
 return [slots,design.occasion?"Occasion: "+design.occasion:"",design.material?"Materials: "+design.material:"",design.brief.trim()?"Design notes: "+design.brief.trim():""].filter(Boolean).join("\n");
}
