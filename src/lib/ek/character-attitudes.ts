import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {automaticContextAllowed,budgetContext} from "./world-context";
export const ATTITUDE_KEY="_character_attitudes";
export const ATTITUDE_LABELS=["Trust","Affection","Respect","Fear","Resentment","Loyalty"] as const;
export const attitudeSchema=z.object({id:z.string().uuid(),targetId:z.string().uuid(),year:z.number().int().min(-1000000000).max(1000000000).optional(),trust:z.number().int().min(0).max(100),affection:z.number().int().min(0).max(100),respect:z.number().int().min(0).max(100),fear:z.number().int().min(0).max(100),resentment:z.number().int().min(0).max(100),loyalty:z.number().int().min(0).max(100),reason:z.string().trim().max(500),excludeFromSpark:z.boolean().default(false)}).strict();
export type Attitude=z.infer<typeof attitudeSchema>;
export function readAttitudes(properties:unknown):Attitude[]{
 try{const raw=JSON.parse(loreFact(properties,ATTITUDE_KEY)||"[]");if(!Array.isArray(raw))return [];const seen=new Set<string>();return raw.flatMap(v=>{const p=attitudeSchema.safeParse(v);if(!p.success||seen.has(p.data.id))return [];seen.add(p.data.id);return [p.data];}).slice(0,80);}catch{return [];}
}
export function writeAttitudes(properties:Property[],records:Attitude[]):Property[]{
 if(records.length>80||new Set(records.map(r=>r.id)).size!==records.length||new Set(records.map(r=>r.targetId+":"+(r.year??"current"))).size!==records.length)throw new Error("Use one attitude per character per year (or current), up to 80 records.");
 return setLoreFact(properties,ATTITUDE_KEY,records.length?JSON.stringify(records.map(r=>attitudeSchema.parse(r))):"");
}
export function attitudesAtYear(records:readonly Attitude[],year?:number):Attitude[]{
 if(year!==undefined&&!Number.isInteger(year))return [];
 const chosen=new Map<string,Attitude>();
 for(const r of records){
  if(year!==undefined&&(r.year===undefined||r.year>year))continue;
  const previous=chosen.get(r.targetId);
  if(!previous||(r.year??Infinity)>(previous.year??Infinity))chosen.set(r.targetId,r);
 }
 return [...chosen.values()];
}
type Target={id:string;name:string;type:string;project_id:string;is_secret:boolean;properties?:unknown;start_year?:number|null;end_year?:number|null};
export function attitudeContext(properties:unknown,targets:readonly Target[],options:{projectId:string;subjectId:string;year?:number;excludedIds?:readonly string[];allowedIds?:readonly string[];maxBytes?:number}){
 const excluded=new Set(options.excludedIds??[]),allowed=options.allowedIds?new Set(options.allowedIds):null;
 const records=attitudesAtYear(readAttitudes(properties),options.year).flatMap(r=>{
  if(r.excludeFromSpark||r.targetId===options.subjectId||excluded.has(r.targetId)||(allowed&&!allowed.has(r.targetId)))return [];
  const target=targets.find(t=>t.id===r.targetId);
  if(!target||!["character","ruler"].includes(target.type)||!automaticContextAllowed(target,options.projectId,options.year))return [];
  return [{target:target.name,year:r.year,trust:r.trust,affection:r.affection,respect:r.respect,fear:r.fear,resentment:r.resentment,loyalty:r.loyalty,personalReason:r.reason.slice(0,200)}];
 });
 return budgetContext(records,options.maxBytes??1000);
}
