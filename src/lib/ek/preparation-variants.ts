import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {preparationSchema,type Preparation} from "./natural-forge";
import {attributeKey} from "./ingredient-profile";
export const PREPARATION_VARIANTS_KEY="_fictional_preparation_variants";
const variant=z.object({id:z.string().uuid(),name:z.string().trim().min(1).max(80),preparation:preparationSchema}).strict();
const variants=z.array(variant).max(12).refine(v=>new Set(v.map(x=>x.id)).size===v.length&&new Set(v.map(x=>attributeKey(x.name))).size===v.length,"Variant names must be unique.");
export type PreparationVariant=z.infer<typeof variant>;
export function readPreparationVariants(properties:unknown):PreparationVariant[]{try{const parsed=variants.safeParse(JSON.parse(loreFact(properties,PREPARATION_VARIANTS_KEY)||"[]"));return parsed.success?parsed.data:[];}catch{return [];}}
export function writePreparationVariants(properties:Property[],rows:PreparationVariant[]){return setLoreFact(properties,PREPARATION_VARIANTS_KEY,JSON.stringify(variants.parse(rows)));}
export function newPreparationVariant(id:string,name:string,preparation:Preparation){return variant.parse({id,name,preparation});}
export function comparePreparationScores(current:readonly {label:string;value:number}[],alternative:readonly {label:string;value:number}[]){const c=new Map(current.map(s=>[attributeKey(s.label),s])),v=new Map(alternative.map(s=>[attributeKey(s.label),s]));return [...new Set([...c.keys(),...v.keys()])].map(k=>{const a=c.get(k),b=v.get(k);return {label:a?.label??b!.label,current:a?.value??null,alternative:b?.value??null,delta:a&&b?b.value-a.value:null};}).sort((a,b)=>a.label.localeCompare(b.label));}
