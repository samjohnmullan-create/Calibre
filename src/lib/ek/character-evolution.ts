import type {Property} from "./api";
import {loreProperties,setLoreFact} from "./visual-lore";
import {setVisualDNALock} from "./visual-dna";
import {anatomyAtAge,writeMarkings} from "./anatomical-markings";

export const EVOLUTION_KEY="_character_evolution";
export const EVOLUTION_FIELDS=["Life stage","Apparent age","Height","Build","Weight","Hair colour","Hair length","Hair style","Facial hair","Skin texture","Skin tone","Arm count","Leg count","Hands","Feet","Additional appendages","Distinctive features"] as const;
export type EvolutionField=typeof EVOLUTION_FIELDS[number];
export type LifeStage={id:string;name:string;age:number;year?:number;eventId?:string;notes:string;changes:Partial<Record<EvolutionField,string>>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function cleanLifeStage(value:unknown):LifeStage|null {
 if(!value||typeof value!=="object")return null;
 const v=value as Partial<LifeStage>;
 if(typeof v.id!=="string"||!uuid.test(v.id)||typeof v.name!=="string"||!v.name.trim()||v.name.trim().length>80||typeof v.age!=="number"||!Number.isFinite(v.age)||v.age<0||v.age>1000000)return null;
 if(v.year!==undefined&&(!Number.isSafeInteger(v.year)||Math.abs(v.year)>1000000000))return null;
 const changes:LifeStage["changes"]={};
 for(const key of EVOLUTION_FIELDS){const text=v.changes?.[key];if(typeof text==="string"&&text.trim())changes[key]=text.trim().slice(0,300);}
 return {id:v.id,name:v.name.trim(),age:v.age,...(v.year===undefined?{}:{year:v.year}),...(typeof v.eventId==="string"&&uuid.test(v.eventId)?{eventId:v.eventId}:{}),notes:typeof v.notes==="string"?v.notes.trim().slice(0,1200):"",changes};
}
export function lifeStages(properties:unknown):LifeStage[]{
 try{const raw=JSON.parse(loreProperties(properties).find(p=>p.key===EVOLUTION_KEY)?.value??"[]");if(!Array.isArray(raw))return [];
 const seen=new Set<string>();return raw.flatMap(v=>{const stage=cleanLifeStage(v);if(!stage||seen.has(stage.id))return [];seen.add(stage.id);return [stage];}).slice(0,40).sort((a,b)=>a.age-b.age||(a.year??0)-(b.year??0)||a.name.localeCompare(b.name));}catch{return [];}
}
export function saveLifeStage(properties:Property[],value:LifeStage):Property[]{
 const stage=cleanLifeStage(value);if(!stage)throw new Error("Enter a stage name, valid nonnegative age and optional whole-number year.");
 const items=lifeStages(properties).filter(s=>s.id!==stage.id);
 if(items.length>=40)throw new Error("Use up to 40 life stages per character.");
 return [...properties.filter(p=>p.key!==EVOLUTION_KEY),{key:EVOLUTION_KEY,value:JSON.stringify([...items,stage])}];
}
export function removeLifeStage(properties:Property[],id:string):Property[]{
 return [...properties.filter(p=>p.key!==EVOLUTION_KEY),{key:EVOLUTION_KEY,value:JSON.stringify(lifeStages(properties).filter(s=>s.id!==id))}];
}
/** Temporary generation-only facts. Stage-specific explicit changes supersede only matching locks;
 * all other locked anatomy, markings, identity and species data remain intact. */
export function stageProperties(properties:unknown,stage:LifeStage):Property[]{
 let result=loreProperties(properties).map(p=>({...p}));
 const overrides=[{key:"Age",value:String(stage.age)+" years"},...EVOLUTION_FIELDS.flatMap(key=>stage.changes[key]?[{key,value:stage.changes[key]!}]:[])];
 // A historical portrait must not inherit the current apparent age or life-stage text by default.
 for(const key of ["Age","Apparent age","Life stage"]){
  result=result.filter(p=>p.key.trim().toLowerCase()!==key.toLowerCase());
  result=setVisualDNALock(result,key,null);
 }
 for(const {key,value} of overrides){result=setLoreFact(result,key,value);result=setVisualDNALock(result,key,value);}
 return writeMarkings(result,anatomyAtAge(properties,stage.age).active);
}
export function stageDirection(stage:LifeStage,eventName?:string):string{
 return ["CHARACTER EVOLUTION · HISTORICAL APPEARANCE",
  "Depict the SAME fictional character at this saved life stage, not a different person or a family member. Preserve recognizable stable facial geometry, species, distinctive identity and all unrelated locked traits. Reference images may show a different age; never copy that age or the reference outfit automatically.",
  "Stage facts: "+JSON.stringify({name:stage.name,ageYears:stage.age,year:stage.year,event:eventName,changes:stage.changes,notes:stage.notes}),
  "The stage's age and specifically listed physical changes supersede the present-day appearance and conflicting narrative descriptions for this image only. Only anatomical marking locks active at this age remain in force. Adapt apparent development to the recorded fictional species lifespan, without imposing human age categories. Do not portray later injuries unless recorded for this stage. Produce one fully clothed, non-sexual portrait appropriate to the specified age, with no nudity or sexualized styling. No chronological montage, captions or text."
 ].join("\n");
}
export function evolutionCaption(stage:Pick<LifeStage,"id"|"name"|"age">):string{return "Life stage · "+stage.name+" · age "+stage.age+" · "+stage.id;}

/** A recorded historical appearance, not an inferred exact age. */
export function recordedStageAtYear(properties:unknown,year:number|undefined):LifeStage|undefined{
 if(year===undefined||!Number.isSafeInteger(year))return undefined;
 return lifeStages(properties).filter(s=>s.year!==undefined&&s.year<=year).sort((a,b)=>b.year!-a.year!||b.age-a.age||a.id.localeCompare(b.id))[0];
}
