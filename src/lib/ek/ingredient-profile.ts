import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {ingredientCandidates,selectionKey,type IngredientSelection} from "./natural-forge";
export const INGREDIENT_PROFILE_KEY="_fictional_ingredient_profile";
export const DEFAULT_ATTRIBUTES=["Healing","Magical energy","Sedation","Toxicity","Stability","Reactivity"] as const;
export const attributeKey=(label:string)=>label.normalize("NFKC").trim().replace(/\s+/gu," ").toLowerCase();
const label=z.string().trim().min(1).max(50).regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u);
const stat=z.object({label,value:z.number().int().min(0).max(100)}).strict();
const modifier=z.object({label,kind:z.enum(["enhance","inhibit"]),percent:z.number().int().min(0).max(100)}).strict();
export const ingredientProfileSchema=z.object({version:z.literal(1),attributes:z.array(stat).max(20).refine(a=>new Set(a.map(s=>attributeKey(s.label))).size===a.length,"Each attribute must be unique."),modifiers:z.array(modifier).max(8).refine(a=>new Set(a.map(s=>attributeKey(s.label))).size===a.length,"Each modifier target must be unique.")}).strict();
export type IngredientProfile=z.infer<typeof ingredientProfileSchema>;
export const emptyIngredient=():IngredientProfile=>({version:1,attributes:[],modifiers:[]});
export function readIngredientProfile(properties:unknown){try{const p=ingredientProfileSchema.safeParse(JSON.parse(loreFact(properties,INGREDIENT_PROFILE_KEY)||"null"));return p.success?p.data:null;}catch{return null;}}
export function writeIngredientProfile(properties:Property[],profile:IngredientProfile){return setLoreFact(properties,INGREDIENT_PROFILE_KEY,JSON.stringify(ingredientProfileSchema.parse(profile)));}
export const HARVEST_PARTS_KEY="_fictional_harvest_parts";
const harvestPartSchema=z.object({id:z.string().uuid(),name:z.string().trim().min(1).max(80),description:z.string().max(1200),season:z.string().max(100),profile:ingredientProfileSchema}).strict();
const harvestPartsSchema=z.array(harvestPartSchema).max(16).refine(parts=>new Set(parts.map(p=>p.id)).size===parts.length&&new Set(parts.map(p=>attributeKey(p.name))).size===parts.length,"Component identities and names must be unique.");
export type HarvestPart=z.infer<typeof harvestPartSchema>;
export function readHarvestParts(properties:unknown):HarvestPart[]{try{const p=harvestPartsSchema.safeParse(JSON.parse(loreFact(properties,HARVEST_PARTS_KEY)||"[]"));return p.success?p.data:[];}catch{return [];}}
export function writeHarvestParts(properties:Property[],parts:HarvestPart[]){return setLoreFact(properties,HARVEST_PARTS_KEY,JSON.stringify(harvestPartsSchema.parse(parts)));}
export function ingredientSelectionProfile(properties:unknown,partId:string|null){return partId===null?readIngredientProfile(properties):readHarvestParts(properties).find(p=>p.id===partId)?.profile??null;}
type Entry={id:string;project_id:string;name:string;type:string;is_secret:boolean;properties:unknown};
export function fictionalBlend(entries:readonly Entry[],projectId:string,subjectId:string,ingredientIds:readonly string[],selections?:readonly IngredientSelection[]){
 const allowed=ingredientCandidates(entries,projectId,subjectId),values=new Map<string,{label:string;base:number;adjustment:number;contributors:{name:string;value:number}[];modifiers:{name:string;percent:number}[]}>();
 const missing:string[]=[],unavailable:string[]=[];
 const requested=selections??[...new Set(ingredientIds)].map(entryId=>({entryId,partId:null}));const unique=[...new Map(requested.map(s=>[selectionKey(s),s])).values()];
 const selected=unique.slice(0,8).flatMap(s=>{const entry=allowed.find(e=>e.id===s.entryId);if(!entry||!ingredientIds.includes(s.entryId)){unavailable.push(s.partId?selectionKey(s):s.entryId);return [];}const part=s.partId?readHarvestParts(entry.properties).find(p=>p.id===s.partId):null;if(s.partId&&!part){unavailable.push(selectionKey(s));return [];}const profile=ingredientSelectionProfile(entry.properties,s.partId),name=entry.name+(part?" · "+part.name:"");if(!profile){missing.push(name);return [];}return [{entry:{...entry,name},profile}];});
 for(const {entry,profile} of selected)for(const a of profile.attributes){const key=attributeKey(a.label),row=values.get(key)??{label:a.label,base:0,adjustment:0,contributors:[],modifiers:[]};row.base+=a.value;row.contributors.push({name:entry.name,value:a.value});values.set(key,row);}
 for(const {entry,profile} of selected)for(const m of profile.modifiers){const row=values.get(attributeKey(m.label));if(!row)continue;const percent=m.kind==="enhance"?m.percent:-m.percent;row.adjustment+=percent;row.modifiers.push({name:entry.name,percent});}
 const results=[...values.values()].map(row=>({...row,value:Math.max(0,Math.min(100,Math.round(row.base*Math.max(0,1+row.adjustment/100))))})).sort((a,b)=>a.label.localeCompare(b.label));
 return {results,missing,unavailable,complete:!missing.length&&!unavailable.length&&requested.length<=8&&unique.length===requested.length};
}
