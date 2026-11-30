import type {Property} from "./api";
const KEY="_visual_dna_locks";
const norm=(s:string)=>s.trim().toLowerCase();
export const isVisualDNAKey=(key:string)=>/^(sex|gender|visual presentation|life stage|age|apparent age|body form|anatomy|stature|build|height|weight|head count|arm count|leg count|fingers per hand|toes per foot|covering|wings|tail|horns|hands|feet|jaw|cheekbones|nose|mouth|teeth|ears|eye count|eye placement|eyes|eye colour|eye shape|pupil shape|eye features|sclera colour|hair|hair colour|hair growth|hair length|hair texture|hair style|facial hair|skin tone|skin texture|skin undertone|surface finish|body covering pattern|natural markings|markings|marking placement|facial markings|distinctive features|limb proportions|shoulders|chest \/ bust|waist|hips|muscle definition|body fat distribution|additional appendages|face shape|face, eyes & hair|height, build & anatomy|skin, fur, scales & colouring|scars, markings & distinctive features|_identity_features|_identity_build|_identity_surface|_identity_marks)$/i.test(key.trim());
export function readVisualDNALocks(properties:unknown):Property[]{
 try{
  const p=Array.isArray(properties)?properties.find(p=>p?.key===KEY):null;
  const parsed=JSON.parse(p?.value??"[]");if(!Array.isArray(parsed))return [];
  const seen=new Set<string>();return parsed.filter((f):f is Property=>{
   if(!f||typeof f.key!=="string"||typeof f.value!=="string"||!isVisualDNAKey(f.key)||!f.value.trim()||seen.has(norm(f.key)))return false;
   seen.add(norm(f.key));return true;
  });
 }catch{return [];}
}
export function isVisualDNALocked(properties:unknown,key:string):boolean{return readVisualDNALocks(properties).some(f=>norm(f.key)===norm(key));}
export function setVisualDNALock(properties:Property[],key:string,value:string|null):Property[]{
 const locks=readVisualDNALocks(properties).filter(f=>norm(f.key)!==norm(key));
 if(value?.trim()&&isVisualDNAKey(key))locks.push({key,value:value.trim()});
 return [...properties.filter(p=>p.key!==KEY),...(locks.length?[{key:KEY,value:JSON.stringify(locks)}]:[])];
}
/** Locks are snapshots for generation, not replacements for the author's stored lore. */
export function visualDNALocksForPrompt(properties:unknown):Property[]{
 return readVisualDNALocks(properties).map(f=>({...f}));
}
