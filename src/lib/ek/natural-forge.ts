import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {isCanonical} from "./canon-status";
export const PREPARATION_KEY="_fictional_preparation";
const text=z.string().trim().max(1200);
export const preparationSchema=z.object({kind:z.enum(["Potion","Elixir","Salve","Incense","Enchantment","Other"]),ingredientIds:z.array(z.string().uuid()).max(8).refine(ids=>new Set(ids).size===ids.length),effect:text,limitations:text,consequences:text,tradition:text}).strict();
export type Preparation=z.infer<typeof preparationSchema>;
export const emptyPreparation=():Preparation=>({kind:"Potion",ingredientIds:[],effect:"",limitations:"",consequences:"",tradition:""});
export function readPreparation(properties:unknown):Preparation|null{try{const r=preparationSchema.safeParse(JSON.parse(loreFact(properties,PREPARATION_KEY)||"null"));return r.success?r.data:null;}catch{return null;}}
type Entry={id:string;project_id:string;name:string;type:string;is_secret:boolean;properties:unknown;summary?:string|null};
export function ingredientCandidates<T extends Entry>(entries:readonly T[],projectId:string,subjectId:string){return entries.filter(e=>e.project_id===projectId&&e.id!==subjectId&&!e.is_secret&&isCanonical(e.properties)&&["flora","fauna","artefact"].includes(e.type)).sort((a,b)=>a.name.localeCompare(b.name));}
export function writePreparation(properties:Property[],value:Preparation,allowedIds:readonly string[]):Property[]{const parsed=preparationSchema.parse(value);if(parsed.ingredientIds.some(id=>!allowedIds.includes(id)))throw new Error("An ingredient is unavailable or outside the world.");return setLoreFact(properties,PREPARATION_KEY,JSON.stringify(parsed));}
export function preparationsUsing<T extends Entry>(entries:readonly T[],projectId:string,ingredientId:string){return entries.filter(e=>e.project_id===projectId&&!e.is_secret&&e.type==="artefact"&&isCanonical(e.properties)&&readPreparation(e.properties)?.ingredientIds.includes(ingredientId));}
export function botanicalFacts(properties:unknown){return ["Appearance","Habitat","Uses","Harvest & preparation","Dangers","Folklore"].flatMap(label=>{const value=loreFact(properties,label);return value.trim()?[{label,value}]:[];});}
