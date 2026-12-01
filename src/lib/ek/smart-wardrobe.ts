import type { Property } from "./api";
import { CLOTHING_KEYS, OUTFIT_SOURCE_KEY, outfitPath, rememberOutfit, savedOutfits } from "./clothing";
import { WARDROBE_ASSET_KEY, wardrobeAssetKind, wardrobeDesignText, WARDROBE_KEY, WARDROBE_SLOTS, cleanWardrobe, saveWardrobe, wardrobeOf, wardrobeDirection, type WardrobeDesign, type WardrobeSlot } from "./wardrobe";

export { WARDROBE_ASSET_KEY, wardrobeAssetKind } from "./wardrobe";
export const WARDROBE_SOURCE_KEY="_wardrobe_outfit_source";
export const garmentSourceKey=(slot:WardrobeSlot)=>"_wardrobe_garment_"+slot;
export const garmentFields=["Material","Colour","Texture","Condition","Layer","Cultural origin","Historical period","Species compatibility","Fitting notes"] as const;
export type GarmentField=typeof garmentFields[number];
export type WardrobeAssetEntry={id:string;project_id:string;name:string;type:string;properties?:unknown;summary?:string|null;is_secret?:boolean};
function props(value:unknown):Property[]{return Array.isArray(value)?value.filter(p=>p&&typeof p.key==="string"&&typeof p.value==="string"):[];}
function read(value:unknown,key:string){return props(value).find(p=>p.key===key)?.value??"";}
export function garmentSlot(value:unknown):WardrobeSlot|undefined {
 return WARDROBE_SLOTS.find(s=>s.id===read(value,"Wardrobe slot"))?.id;
}
export function wardrobeLibrary(entries:WardrobeAssetEntry[],projectId:string){
 return entries.filter(e=>e.project_id===projectId&&e.type==="artefact"&&!e.is_secret&&wardrobeAssetKind(e.properties)).sort((a,b)=>a.name.localeCompare(b.name));
}
export function garmentProperties(slot:WardrobeSlot,fields:Partial<Record<GarmentField,string>>):Property[]{
 return [{key:WARDROBE_ASSET_KEY,value:"garment"},{key:"Wardrobe slot",value:slot},...garmentFields.flatMap(key=>fields[key]?.trim()?[{key,value:fields[key]!.trim().slice(0,240)}]:[])];
}
export function outfitProperties(design:WardrobeDesign):Property[]{
 return saveWardrobe([{key:WARDROBE_ASSET_KEY,value:"outfit"}],design);
}
export function garmentDirection(entry:WardrobeAssetEntry):string{
 return [entry.name,entry.summary?.trim(),...garmentFields.map(key=>{const v=read(entry.properties,key);return v.trim()?key+": "+v.trim():"";})].filter(Boolean).join("; ");
}
/** Do not display a stale overlay as a newly chosen design. Keep its original bytes and library entry. */
export function detachRenderedOutfit(properties:Property[]):Property[]{
 let next=properties;
 const path=outfitPath(properties);
 const source=read(properties,OUTFIT_SOURCE_KEY);
 if(path&&source&&!savedOutfits(properties).some(o=>o.path===path))next=rememberOutfit(next,{name:"Previous outfit",path,source,design:wardrobeOf(properties)});
 return next.filter(p=>!CLOTHING_KEYS.includes(p.key));
}
export function applyOutfitTemplate(properties:Property[],asset:WardrobeAssetEntry):Property[]{
 if(asset.type!=="artefact"||asset.is_secret||wardrobeAssetKind(asset.properties)!=="outfit")throw new Error("Select an available outfit design.");
 const design=wardrobeOf(props(asset.properties));
 if(!wardrobeDirection(design)&&!design.brief.trim())throw new Error("The outfit has no recorded design.");
 return saveWardrobe([...detachRenderedOutfit(properties).filter(p=>p.key!==WARDROBE_SOURCE_KEY&&!p.key.startsWith("_wardrobe_garment_")),{key:WARDROBE_SOURCE_KEY,value:asset.id}],design);
}
export function applyGarmentTemplate(properties:Property[],asset:WardrobeAssetEntry):Property[]{
 const slot=garmentSlot(asset.properties);
 if(asset.type!=="artefact"||asset.is_secret||wardrobeAssetKind(asset.properties)!=="garment"||!slot)throw new Error("Select an available garment with a valid slot.");
 const text=garmentDirection(asset);
 if(text.length>500)throw new Error("This garment description exceeds the 500-character slot limit. Shorten it in the garment's lore entry.");
 const design=wardrobeOf(properties);
 return saveWardrobe([...detachRenderedOutfit(properties).filter(p=>p.key!==garmentSourceKey(slot)&&p.key!==WARDROBE_SOURCE_KEY),{key:garmentSourceKey(slot),value:asset.id}],cleanWardrobe({...design,slots:{...design.slots,[slot]:text}}));
}
export function readWardrobeSources(properties:Property[]):string[]{
 return [...new Set([read(properties,WARDROBE_SOURCE_KEY),...WARDROBE_SLOTS.map(s=>read(properties,garmentSourceKey(s.id)))].filter(Boolean))];
}

/** Server and picker share the same availability and complete-design validation. */
export function outfitDirectionForPortrait(asset:WardrobeAssetEntry,projectId:string):string {
 if(asset.project_id!==projectId||asset.type!=="artefact"||asset.is_secret||wardrobeAssetKind(asset.properties)!=="outfit")throw new Error("Choose an available outfit from this world.");
 const direction=wardrobeDesignText(wardrobeOf(props(asset.properties)));
 if(!direction)throw new Error("This outfit has no recorded design.");
 const text="Outfit: "+asset.name+"\n"+direction;
 if(text.length>8000)throw new Error("The outfit design is too long. Shorten the source outfit before generating.");
 return text;
}
