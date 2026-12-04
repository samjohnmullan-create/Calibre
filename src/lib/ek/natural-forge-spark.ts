import {z} from "zod";
import type {Property} from "./api";
import {attributeKey,emptyIngredient,readIngredientProfile,writeIngredientProfile,ingredientProfileSchema,readHarvestParts,productSnapshotStatus,type IngredientProfile} from "./ingredient-profile";
import {readPreparation,preparationSelections,ingredientCandidates,type IngredientSelection} from "./natural-forge";
import {automaticContextAllowed} from "./world-context";
import {readSpeciesResponses} from "./natural-forge-context";
import {loreFact} from "./visual-lore";
const label=z.string().trim().min(1).max(50).regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u);
export const forgeSuggestionInput=z.object({projectId:z.string().uuid(),entryId:z.string().uuid(),partnerId:z.string().uuid().nullable(),direction:z.string().trim().max(1200)}).strict();
export const forgeSuggestionOutput=z.object({summary:z.string().max(800),attributes:z.array(z.object({label,value:z.number().int().min(0).max(100)}).strict()).max(8),modifiers:z.array(z.object({label,kind:z.enum(["enhance","inhibit"]),percent:z.number().int().min(0).max(100)}).strict()).max(4),reactions:z.array(z.object({name:label,kind:z.enum(["synergy","suppress","convert"]),attribute:label,target:label.nullable(),points:z.number().int().min(1).max(100)}).strict()).max(4)}).strict();
export type ForgeSuggestion=z.infer<typeof forgeSuggestionOutput>;
type Entry={id:string;project_id:string;name:string;type:string;is_secret:boolean;properties:unknown;start_year?:number|null;end_year?:number|null};
export function forgeContext<T extends Entry>(entry:T,entries:readonly T[],projectId:string,year:number|null){
 const allowed=entries.filter(e=>automaticContextAllowed(e,projectId,year)&&(year===null||e.end_year==null||e.end_year>=year));
 if(!allowed.some(e=>e.id===entry.id))return null;
 const eligible=ingredientCandidates(allowed,projectId,"");
 if(!eligible.some(e=>e.id===entry.id))return null;
 const profile=readIngredientProfile(entry.properties),prep=readPreparation(entry.properties);
 const status=productSnapshotStatus(entry.properties,eligible,projectId,entry.id);
 const named=(s:IngredientSelection)=>{const e=eligible.find(e=>e.id===s.entryId);if(!e)return null;const part=s.partId?readHarvestParts(e.properties).find(p=>p.id===s.partId):null;return s.partId&&!part?null:{name:e.name.slice(0,100),part:part?.name??null};};
 const summary=(p:IngredientProfile)=>({attributes:p.attributes.slice(0,12),modifiers:p.modifiers.slice(0,4),reactions:(p.reactions??[]).flatMap(r=>{const partner=named(r.requires);return partner?[{name:r.name,partner,kind:r.kind,attribute:r.attribute,target:r.target,points:r.points}]:[];}).slice(0,4)});
 const parts=readHarvestParts(entry.properties).slice(0,6).map(p=>({name:p.name,season:p.season,profile:summary(p.profile)}));
 const selected=prep?preparationSelections(prep).map(named):[];
 const response=readSpeciesResponses(entry.properties).flatMap(r=>{const e=allowed.find(e=>e.id===r.speciesId&&e.type==="species");return e?[{species:e.name.slice(0,100),attribute:r.attribute,percent:r.percent,note:r.note.slice(0,120)}]:[];}).slice(0,6);
 if(!profile&&!prep&&!parts.length)return null;
 return {status,profile:profile&&status!=="stale"?summary(profile):null,parts,preparation:prep?{kind:prep.kind,ingredients:selected.filter(x=>x!==null),incomplete:selected.some(x=>x===null)||status==="stale",effect:prep.effect.slice(0,300),limitations:prep.limitations.slice(0,200),consequences:prep.consequences.slice(0,200),speciesResponses:response}:null};
}
export function applyForgeSuggestion(properties:Property[],raw:ForgeSuggestion,partner:IngredientSelection|null,makeId:()=>string){
 const proposal=forgeSuggestionOutput.parse(raw),old=readIngredientProfile(properties)??emptyIngredient();
 const attributes=[...old.attributes],modifiers=[...old.modifiers],reactions=[...(old.reactions??[])];
 let added=0;
 for(const a of proposal.attributes){if(attributes.length>=20||attributes.some(x=>attributeKey(x.label)===attributeKey(a.label)))continue;attributes.push(a);added++;}
 for(const m of proposal.modifiers){if(modifiers.length>=8||modifiers.some(x=>attributeKey(x.label)===attributeKey(m.label)))continue;modifiers.push(m);added++;}
 if(partner)for(const r of proposal.reactions){if(reactions.length>=12||reactions.some(x=>attributeKey(x.name)===attributeKey(r.name)))continue;const parsed=ingredientProfileSchema.safeParse({...old,attributes,modifiers,reactions:[...reactions,{...r,id:makeId(),requires:partner,...(r.target===null?{target:undefined}:{target:r.target})}]});if(!parsed.success)continue;reactions.push(parsed.data.reactions!.at(-1)!);added++;}
 if(!added)return {properties,added};
 return {properties:writeIngredientProfile(properties,{...old,attributes,modifiers,reactions}),added};
}
