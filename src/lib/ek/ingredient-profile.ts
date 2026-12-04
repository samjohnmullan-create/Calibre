import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {ingredientCandidates} from "./natural-forge";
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
type Entry={id:string;project_id:string;name:string;type:string;is_secret:boolean;properties:unknown};
export function fictionalBlend(entries:readonly Entry[],projectId:string,subjectId:string,ingredientIds:readonly string[]){
 const allowed=ingredientCandidates(entries,projectId,subjectId),values=new Map<string,{label:string;base:number;adjustment:number;contributors:{name:string;value:number}[];modifiers:{name:string;percent:number}[]}>();
 const missing:string[]=[],unavailable:string[]=[];
 const selected=[...new Set(ingredientIds)].slice(0,8).flatMap(id=>{const entry=allowed.find(e=>e.id===id);if(!entry){unavailable.push(id);return [];}const profile=readIngredientProfile(entry.properties);if(!profile){missing.push(entry.name);return [];}return [{entry,profile}];});
 for(const {entry,profile} of selected)for(const a of profile.attributes){const key=attributeKey(a.label),row=values.get(key)??{label:a.label,base:0,adjustment:0,contributors:[],modifiers:[]};row.base+=a.value;row.contributors.push({name:entry.name,value:a.value});values.set(key,row);}
 for(const {entry,profile} of selected)for(const m of profile.modifiers){const row=values.get(attributeKey(m.label));if(!row)continue;const percent=m.kind==="enhance"?m.percent:-m.percent;row.adjustment+=percent;row.modifiers.push({name:entry.name,percent});}
 const results=[...values.values()].map(row=>({...row,value:Math.max(0,Math.min(100,Math.round(row.base*Math.max(0,1+row.adjustment/100))))})).sort((a,b)=>a.label.localeCompare(b.label));
 return {results,missing,unavailable,complete:!missing.length&&!unavailable.length&&ingredientIds.length<=8};
}
