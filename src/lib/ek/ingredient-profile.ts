import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {ingredientCandidates,selectionKey,ingredientSelectionSchema,readPreparation,preparationSelections,type IngredientSelection} from "./natural-forge";
export const INGREDIENT_PROFILE_KEY="_fictional_ingredient_profile";
export const DEFAULT_ATTRIBUTES=["Healing","Magical energy","Sedation","Toxicity","Stability","Reactivity"] as const;
export const attributeKey=(label:string)=>label.normalize("NFKC").trim().replace(/\s+/gu," ").toLowerCase();
const label=z.string().trim().min(1).max(50).regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u);
const stat=z.object({label,value:z.number().int().min(0).max(100)}).strict();
const modifier=z.object({label,kind:z.enum(["enhance","inhibit"]),percent:z.number().int().min(0).max(100)}).strict();
const reaction=z.object({id:z.string().uuid(),name:label,requires:ingredientSelectionSchema,kind:z.enum(["synergy","suppress","convert"]),attribute:label,target:label.optional(),points:z.number().int().min(1).max(100)}).strict().refine(r=>r.kind!=="convert"||!!r.target&&attributeKey(r.target)!==attributeKey(r.attribute),"Conversion needs a different target attribute.");
export type IngredientReaction=z.infer<typeof reaction>;
export const materialProfileSchema=z.object({rarity:z.enum(["unspecified","abundant","common","uncommon","rare","exceptional","legendary"]),quality:z.enum(["unspecified","poor","ordinary","fine","exceptional"]),availability:z.string().max(160),value:z.number().finite().min(0).max(1e9).nullable(),currency:z.string().trim().max(60)}).strict().refine(m=>m.value===null||!!m.currency,"A fictional market value requires a named currency.");
export type MaterialProfile=z.infer<typeof materialProfileSchema>;
export const emptyMaterial=():MaterialProfile=>({rarity:"unspecified",quality:"unspecified",availability:"",value:null,currency:""});
export const ingredientProfileSchema=z.object({version:z.literal(1),material:materialProfileSchema.optional(),reactions:z.array(reaction).max(12).refine(rs=>new Set(rs.map(r=>r.id)).size===rs.length).optional(),attributes:z.array(stat).max(20).refine(a=>new Set(a.map(s=>attributeKey(s.label))).size===a.length,"Each attribute must be unique."),modifiers:z.array(modifier).max(8).refine(a=>new Set(a.map(s=>attributeKey(s.label))).size===a.length,"Each modifier target must be unique.")}).strict();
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
export function preparationDependencyIssue(entries:readonly Entry[],projectId:string,subjectId:string,ingredientIds:readonly string[]){
 const allowed=new Map(ingredientCandidates(entries,projectId,"").map(e=>[e.id,e]));
 const done=new Set<string>(),active=new Set([subjectId]);let visited=0;
 function walk(id:string,depth:number):string|null{if(active.has(id))return "Circular preparation dependency.";if(done.has(id))return null;if(depth>24||++visited>500)return "Preparation dependency exceeds the review limit.";const entry=allowed.get(id);if(!entry)return "A preparation dependency is unavailable.";active.add(id);for(const child of readPreparation(entry.properties)?.ingredientIds??[]){const issue=walk(child,depth+1);if(issue)return issue;}active.delete(id);done.add(id);return null;}
 for(const id of ingredientIds){const issue=walk(id,0);if(issue)return issue;}return null;
}
export const PRODUCT_SNAPSHOT_KEY="_fictional_product_snapshot";
const productSnapshotSchema=z.object({version:z.literal(1),preparation:z.string().max(50000),sources:z.array(z.object({key:z.string(),profile:z.string().max(50000)})).max(8),attributes:z.array(stat).max(160)}).strict();
/** A recorded approval owns the product attributes, even when stale. */
export function productScoresDerived(properties:unknown){return !!loreFact(properties,PRODUCT_SNAPSHOT_KEY);}
/** Profile and reaction editors have different responsibilities. Preserve the
 * latest reactions, and never replace an approved product’s calculated scores. */
export function applyIngredientProfileEdit(properties:Property[],draft:IngredientProfile){
 const current=readIngredientProfile(properties);
 if(productScoresDerived(properties)&&!current)throw Error("The approved profile is unavailable. Reapprove the preparation first.");
 const {reactions:ignored,...editable}=draft;
 return writeIngredientProfile(properties,{...editable,attributes:productScoresDerived(properties)?current!.attributes:editable.attributes,...(current?.reactions!==undefined?{reactions:current.reactions}:{})});
}
export function readProductSnapshot(properties:unknown){try{const p=productSnapshotSchema.safeParse(JSON.parse(loreFact(properties,PRODUCT_SNAPSHOT_KEY)||"null"));return p.success?p.data:null;}catch{return null;}}
function productInputs(entries:readonly Entry[],projectId:string,subjectId:string,selections:readonly IngredientSelection[]){const candidates=ingredientCandidates(entries,projectId,subjectId);return selections.map(s=>{const e=candidates.find(e=>e.id===s.entryId);const p=e?ingredientSelectionProfile(e.properties,s.partId):null;return {key:selectionKey(s),profile:p?JSON.stringify(p):""};}).sort((a,b)=>a.key.localeCompare(b.key));}
export function productSnapshotStatus(properties:unknown,entries:readonly Entry[],projectId:string,subjectId:string):"none"|"stale"|"current"{
 const byId=new Map(ingredientCandidates(entries,projectId,"").map(e=>[e.id,e])),memo=new Map<string,"none"|"stale"|"current">(),active=new Set<string>();let visited=0;
 function check(props:unknown,id:string,depth:number):"none"|"stale"|"current"{
  if(active.has(id)||depth>24||++visited>500)return "stale";
  const known=memo.get(id);if(known)return known;
  const snap=readProductSnapshot(props);if(!snap)return loreFact(props,PRODUCT_SNAPSHOT_KEY)?"stale":"none";
  const prep=readPreparation(props),profile=readIngredientProfile(props);
  if(!prep||!profile||snap.preparation!==JSON.stringify(prep)||JSON.stringify(snap.attributes)!==JSON.stringify(profile.attributes)||preparationDependencyIssue(entries,projectId,id,prep.ingredientIds)||JSON.stringify(snap.sources)!==JSON.stringify(productInputs(entries,projectId,id,preparationSelections(prep))))return "stale";
  active.add(id);let state:"current"|"stale"="current";
  for(const s of preparationSelections(prep)){const e=byId.get(s.entryId);if(!e||!ingredientSelectionProfile(e.properties,s.partId)||s.partId===null&&check(e.properties,e.id,depth+1)==="stale"){state="stale";break;}}
  active.delete(id);memo.set(id,state);return state;
 }
 return check(properties,subjectId,0);
}
export function approveProductProfile(properties:Property[],entries:readonly Entry[],projectId:string,subjectId:string){const p=readPreparation(properties);if(!p||!p.ingredientIds.length)throw Error("Save a preparation with ingredients first.");const selections=preparationSelections(p),blend=fictionalBlend(entries,projectId,subjectId,p.ingredientIds,selections);if(!blend.complete||!blend.results.length)throw Error("Resolve incomplete ingredients and dependencies before approving the product.");const attributes=blend.results.map(r=>({label:r.label,value:r.value}));if(attributes.length>20)throw Error("A reusable product supports up to 20 attributes. Simplify the preparation.");const snapshot=productSnapshotSchema.parse({version:1,preparation:JSON.stringify(p),sources:productInputs(entries,projectId,subjectId,selections),attributes});const existing=readIngredientProfile(properties)??emptyIngredient();return setLoreFact(writeIngredientProfile(properties,{...existing,attributes}),PRODUCT_SNAPSHOT_KEY,JSON.stringify(snapshot));}
export function fictionalBlend(entries:readonly Entry[],projectId:string,subjectId:string,ingredientIds:readonly string[],selections?:readonly IngredientSelection[]){
 const allowed=ingredientCandidates(entries,projectId,subjectId),values=new Map<string,{label:string;base:number;adjustment:number;contributors:{name:string;value:number}[];modifiers:{name:string;percent:number}[]}>();
 const missing:string[]=[],unavailable:string[]=[],staleProducts:string[]=[];
 const requested=selections??[...new Set(ingredientIds)].map(entryId=>({entryId,partId:null}));const unique=[...new Map(requested.map(s=>[selectionKey(s),s])).values()];
 const selected=unique.slice(0,8).flatMap(s=>{const entry=allowed.find(e=>e.id===s.entryId);if(!entry||!ingredientIds.includes(s.entryId)){unavailable.push(s.partId?selectionKey(s):s.entryId);return [];}const part=s.partId?readHarvestParts(entry.properties).find(p=>p.id===s.partId):null;if(s.partId&&!part){unavailable.push(selectionKey(s));return [];}const profile=ingredientSelectionProfile(entry.properties,s.partId),name=entry.name+(part?" · "+part.name:"");if(!profile){missing.push(name);return [];}if(s.partId===null&&productSnapshotStatus(entry.properties,entries,projectId,entry.id)==="stale"){staleProducts.push(name);return [];}return [{entry:{...entry,name},profile,selection:s}];});
 for(const {entry,profile} of selected)for(const a of profile.attributes){const key=attributeKey(a.label),row=values.get(key)??{label:a.label,base:0,adjustment:0,contributors:[],modifiers:[]};row.base+=a.value;row.contributors.push({name:entry.name,value:a.value});values.set(key,row);}
 for(const {entry,profile} of selected)for(const m of profile.modifiers){const row=values.get(attributeKey(m.label));if(!row)continue;const percent=m.kind==="enhance"?m.percent:-m.percent;row.adjustment+=percent;row.modifiers.push({name:entry.name,percent});}
 const clamp=(n:number)=>Math.max(0,Math.min(100,Math.round(n)));
 const initial=new Map([...values].map(([key,row])=>[key,clamp(row.base*Math.max(0,1+row.adjustment/100))]));
 const delta=new Map<string,number>(),suppressed=new Map<string,number>(),reactionTrace:{name:string;source:string;description:string}[]=[];
 const matched=new Set(selected.map(s=>selectionKey(s.selection)));
 const conversions=new Map<string,{key:string;target:string;label:string;points:number;name:string;source:string}[]>();
 const addDelta=(key:string,label:string,points:number)=>{if(!values.has(key))values.set(key,{label,base:0,adjustment:0,contributors:[],modifiers:[]});delta.set(key,(delta.get(key)??0)+points);};
 for(const {entry,profile,selection} of selected)for(const r of profile.reactions??[]){if(selectionKey(r.requires)===selectionKey(selection)||!matched.has(selectionKey(r.requires)))continue;const key=attributeKey(r.attribute);if(r.kind==="convert"&&r.target){const list=conversions.get(key)??[];list.push({key,target:attributeKey(r.target),label:r.target,points:r.points,name:r.name,source:entry.name});conversions.set(key,list);}else if(r.kind==="synergy"){addDelta(key,r.attribute,r.points);reactionTrace.push({name:r.name,source:entry.name,description:r.attribute+" +"+r.points});}else if(initial.has(key)){const amount=Math.min(r.points,Math.max(0,(initial.get(key)??0)-(suppressed.get(key)??0)));if(amount){suppressed.set(key,(suppressed.get(key)??0)+amount);addDelta(key,r.attribute,-amount);reactionTrace.push({name:r.name,source:entry.name,description:r.attribute+" −"+amount});}}}
 // Conversions draw only on the pre-reaction pool. Competing conversions use stable order, never create points through cycles.
 for(const [key,rules] of conversions){let remaining=Math.max(0,(initial.get(key)??0)-(suppressed.get(key)??0));for(const r of rules.sort((a,b)=>a.target.localeCompare(b.target)||a.name.localeCompare(b.name)||a.source.localeCompare(b.source))){const amount=Math.min(remaining,r.points);if(!amount)continue;remaining-=amount;addDelta(key,values.get(key)!.label,-amount);addDelta(r.target,r.label,amount);reactionTrace.push({name:r.name,source:r.source,description:values.get(key)!.label+" → "+r.label+" ("+amount+" points)"});}}
 const results=[...values].map(([key,row])=>({...row,reactionDelta:delta.get(key)??0,value:clamp((initial.get(key)??0)+(delta.get(key)??0))})).sort((a,b)=>a.label.localeCompare(b.label));
 const dependencyIssue=preparationDependencyIssue(entries,projectId,subjectId,ingredientIds);
 return {results,missing,unavailable,staleProducts,reactionTrace,dependencyIssue,complete:!dependencyIssue&&!missing.length&&!unavailable.length&&!staleProducts.length&&requested.length<=8&&unique.length===requested.length};
}
