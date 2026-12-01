import type {Property} from "./api";
import {WARDROBE_SLOTS,wardrobeOf,saveWardrobe,type WardrobeSlot} from "./wardrobe";
import {detachRenderedOutfit,garmentSlot,garmentDirection,wardrobeAssetKind,garmentSourceKey,WARDROBE_SOURCE_KEY,type WardrobeAssetEntry} from "./smart-wardrobe";
import {loreFact} from "./visual-lore";
export const LAYER_PLAN_KEY="_wardrobe_layer_plan";
export type GarmentLayer={text:string;assetId?:string};
export type OutfitPlan=Partial<Record<WardrobeSlot,GarmentLayer[]>>;
export const MAX_LAYERS=5;
export function slotText(layers:GarmentLayer[]):string{
 return layers.length<2?layers[0]?.text??"":layers.map((l,i)=>"Layer "+(i+1)+" (inner to outer): "+l.text).join("; ");
}
export function readOutfitPlan(properties:Property[]):OutfitPlan{
 const design=wardrobeOf(properties);
 let raw:OutfitPlan={};try{const value=JSON.parse(properties.find(p=>p.key===LAYER_PLAN_KEY)?.value??"{}");if(value&&typeof value==="object"&&!Array.isArray(value))raw=value;}catch{}
 const out:OutfitPlan={};
 for(const {id} of WARDROBE_SLOTS){
  const text=design.slots[id]??"";
  const saved=raw[id];
  if(Array.isArray(saved)&&saved.length<=MAX_LAYERS&&saved.every(l=>l&&typeof l.text==="string"&&l.text.trim()&&l.text.length<=500&&(l.assetId===undefined||typeof l.assetId==="string"))&&slotText(saved)===text)out[id]=saved;
  else out[id]=text?[{text}]:[];
 }
 return out;
}
export function garmentLayer(asset:WardrobeAssetEntry,projectId:string,slot:WardrobeSlot):GarmentLayer{
 if(asset.project_id!==projectId||asset.type!=="artefact"||asset.is_secret||wardrobeAssetKind(asset.properties)!=="garment"||garmentSlot(asset.properties)!==slot)throw new Error("Choose a garment for this equipment slot from the current world.");
 return {assetId:asset.id,text:garmentDirection(asset)};
}
export function compatibilityNote(asset:WardrobeAssetEntry,species:string):string{
 const compatibility=loreFact(asset.properties,"Species compatibility").trim();
 if(!compatibility||/^(any|all|universal|all species)$/i.test(compatibility))return "";
 const matches=compatibility.split(/[,;\/]/).some(v=>v.trim().toLowerCase()===species.trim().toLowerCase());
 if(species.trim()&&matches)return "";
 return "Review fit: recorded compatibility is "+compatibility+(species.trim()?"; current species is "+species+".":". No species is recorded for this character.");
}
export function appendLayer(plan:OutfitPlan,slot:WardrobeSlot,layer:GarmentLayer):OutfitPlan{
 const existing=(plan[slot]??[]).filter(l=>l.text.trim().toLowerCase()!=="none");
 if(existing.length>=MAX_LAYERS)throw new Error("Use up to five layers in one slot.");
 if(layer.assetId&&existing.some(l=>l.assetId===layer.assetId))throw new Error("This garment is already in the slot.");
 const next=[...existing,layer];if(slotText(next).length>500)throw new Error("Combined slot exceeds 500 characters. Shorten the layer descriptions.");
 return {...plan,[slot]:next};
}
export function moveLayer(plan:OutfitPlan,slot:WardrobeSlot,index:number,delta:number):OutfitPlan{
 const next=[...(plan[slot]??[])],target=index+delta;
 if(index<0||index>=next.length||target<0||target>=next.length)return plan;
 [next[index],next[target]]=[next[target],next[index]];
 return {...plan,[slot]:next};
}
export function commitOutfitPlan(properties:Property[],plan:OutfitPlan):Property[]{
 const design=wardrobeOf(properties),slots={...design.slots};
 const snapshot:OutfitPlan={};let changed=false;
 for(const {id} of WARDROBE_SLOTS){
  const list=plan[id]??[];
  if(list.length>MAX_LAYERS||list.some(l=>!l.text.trim()||l.text!==l.text.trim()))throw new Error("Every layer needs a nonblank description.");
  if(list.length>1&&list.some(l=>l.text.toLowerCase()==="none"))throw new Error("None cannot be combined with other layers.");
  const text=slotText(list);
  if(text.length>500)throw new Error("Combined "+id+" slot exceeds 500 characters. Shorten its layers.");
  if(text!==(slots[id]??""))changed=true;
  if(text)slots[id]=text;else delete slots[id];
  if(list.length)snapshot[id]=list;
 }
 if(!changed)return properties;
 const next=detachRenderedOutfit(properties).filter(p=>p.key!==LAYER_PLAN_KEY&&p.key!==WARDROBE_SOURCE_KEY&&!WARDROBE_SLOTS.some(s=>p.key===garmentSourceKey(s.id)&&slots[s.id]!==design.slots[s.id]));
 return saveWardrobe([...next,{key:LAYER_PLAN_KEY,value:JSON.stringify(snapshot)}],{...design,slots});
}
