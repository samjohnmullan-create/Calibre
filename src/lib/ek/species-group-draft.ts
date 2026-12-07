import type {Property} from "./api";
import {SPECIES_QUESTIONNAIRE,isPopulationTrait,readSpeciesRules,setSpeciesRule,speciesRuleSummary,type TraitRule,type SpeciesQuestion} from "./species-questionnaire";
import {speciesGroupAccess,readRaces,saveRace,anatomyTraitIrrelevant,speciesChoiceEnvelope,speciesTraitBoundary,groupTraitValueAllowed,groupTraitRuleAllowed,type RaceProfile,type SpeciesGroupKind} from "./species-races";
import {loreFact,setLoreFact} from "./visual-lore";
import {isVisualDNALocked} from "./visual-dna";
import {z} from "zod";

const norm=(s:string)=>s.normalize("NFKC").trim().toLowerCase();
// These describe within-population appearance and measurements, not the shared
// body plan, number of organs, reproductive biology or a person's culture/morality.
export {POPULATION_KEYS,isPopulationTrait} from "./species-questionnaire";
const questions=SPECIES_QUESTIONNAIRE.flatMap(s=>s.questions);
const byKey=new Map(questions.map(q=>[norm(q.key),q]));
const distinct=(options:readonly string[],max=20)=>[...new Map(options.map(v=>v.trim()).filter(v=>v&&v.length<=160).map(v=>[norm(v),v])).values()].slice(0,max);
export function populationRuleText(rule:TraitRule|undefined){return !rule?"Fixed / recorded default":rule.mode==="choice"&&!rule.options.length?"Open variation · no fixed individual value":speciesRuleSummary(rule);}
export function populationCandidates(properties:Property[]){
 const rules=readSpeciesRules(properties);
 return questions.filter(q=>isPopulationTrait(q.key)&&q.rule!==false&&!isVisualDNALocked(properties,q.key)&&!anatomyTraitIrrelevant(q.key,k=>loreFact(properties,k))).flatMap(q=>{
  const value=loreFact(properties,q.key),r=rules[q.key];
  if(!value&&!r||r?.mode==="conditional"||r?.mode==="choice"&&!r.defaultValue||r?.mode==="range"&&r.typical===undefined)return [];
  const choices=speciesChoiceEnvelope(properties,q.key);
  const next:TraitRule=r?.mode==="range"?{mode:"range",min:r.min,max:r.max,unit:r.unit}:{mode:"choice",options:choices??[]};
  return [{key:q.key,value,before:populationRuleText(r),rule:next}];
 });
}
/** Explicitly convert only checked traits. Preserve the authored text, choices,
 * bounds and all other species and group records. Never touch individuals. */
export function applyOpenPopulation(properties:Property[],keys:readonly string[]){
 let next=properties;const targets=new Map(populationCandidates(properties).map(t=>[t.key,t]));
 for(const key of new Set(keys)){const t=targets.get(key);if(!t)throw Error("Population trait is no longer eligible: "+key);next=setSpeciesRule(next,key,t.rule);}
 return next;
}
const modelList=["auto","deepseek/deepseek-v4.1-flash","minimax/minimax-m3.1-flash","z-ai/glm-5.3-flash","moonshotai/kimi-k3.1-pro"] as const;
export const groupDraftInput=z.object({projectId:z.string().uuid(),entryId:z.string().uuid(),count:z.number().int().min(1).max(8),kind:z.enum(["mixed","race","subspecies","lineage"]),brief:z.string().trim().max(8000),model:z.enum(modelList),basis:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
const variation=z.object({mode:z.enum(["open","choices","range","fixed"]),options:z.array(z.string().max(160)).max(20),min:z.number().finite().nullable(),max:z.number().finite().nullable(),unit:z.string().max(24)}).strict();
const trait=z.object({key:z.string().max(150),value:z.string().max(1200),variation,reason:z.string().max(400)}).strict();
export const groupDraftOutput=z.object({parentVariations:z.array(trait).max(32),groups:z.array(z.object({name:z.string().max(120),kind:z.enum(["race","subspecies","lineage"]),description:z.string().max(1800),traits:z.array(trait).max(32)}).strict()).max(8),assumptions:z.array(z.string().max(600)).max(12)}).strict();
export type GroupDraftOutput=z.infer<typeof groupDraftOutput>;
type DraftTrait=z.infer<typeof trait>;
export type ParentVariation={key:string;before:string;rule:TraitRule;reason:string};
export type GroupDraft={id:string;name:string;kind:SpeciesGroupKind;description:string;traits:{key:string;value:string;rule?:TraitRule;reason:string;requiresParent?:string}[]};
export type GroupPlan={parentVariations:ParentVariation[];groups:GroupDraft[];assumptions:string[];warnings:string[]};
function eligible(q:SpeciesQuestion){return !/^reproductive anatomy|^reproductive organs|^reproductive organ placement|^brood structure|^sex|^available sexes|^gestation|^typical offspring|^reproduction|^temperament|^emotional characteristics|^intelligence|^social behaviour/i.test(q.key);}
function requestedRule(t:DraftTrait,q:SpeciesQuestion):TraitRule|null{
 const v=t.variation;
 if(v.mode==="range"){
  if(!q.units?.includes(v.unit)||v.min===null||v.max===null||v.min<0||v.min>v.max||v.max>1e9)return null;
  return {mode:"range",min:v.min,max:v.max,unit:v.unit};
 }
 if(v.mode==="choices"){
  if(q.count||q.units)return null;
  const options=distinct(v.options);return {mode:"choice",options};
 }
 if(v.mode==="open"||isPopulationTrait(q.key))return {mode:"choice",options:[]};
 return null;
}
function parentRuleFor(t:DraftTrait,q:SpeciesQuestion,existing?:TraitRule):TraitRule|null{
 if(existing?.mode==="conditional")return null;
 // Existing explicit envelopes are not broadened by a new group suggestion.
 if(existing?.mode==="choice")return existing.defaultValue?{mode:"choice",options:existing.options}:null;
 if(existing?.mode==="range")return existing.typical!==undefined?{mode:"range",min:existing.min,max:existing.max,unit:existing.unit}:null;
 return requestedRule(t,q)??{mode:"choice",options:[]};
}
function boundedRule(rule:TraitRule|null,parent:TraitRule|undefined):TraitRule|null{
 if(parent?.mode==="conditional")return null;
 if(parent?.mode==="range"){
  if(rule?.mode!=="range")return {mode:"range",min:parent.min,max:parent.max,unit:parent.unit};
  return rule.unit===parent.unit&&rule.min>=parent.min&&rule.max<=parent.max?rule:null;
 }
 if(parent?.mode==="choice"&&parent.options.length){
  if(rule?.mode==="range")return null;
  const options=rule?.mode==="choice"&&rule.options.length?rule.options:parent.options;
  const matched=options.map(v=>parent.options.find(x=>norm(x)===norm(v)));
  if(matched.some(x=>!x))return null;
  return {mode:"choice",options:distinct(matched as string[])};
 }
 return rule;
}
function validValue(q:SpeciesQuestion,value:string){if(!value)return false;if(q.count)return /^\d+$/.test(value)&&Number.isSafeInteger(Number(value));return true;}
export function cleanGroupPlan(parent:Property[],speciesName:string,result:GroupDraftOutput,count:number,kind:"mixed"|SpeciesGroupKind):GroupPlan{
 const warnings:string[]=[],parentRules=readSpeciesRules(parent),access=speciesGroupAccess(parent);
 const warn=(s:string)=>{if(warnings.length<60)warnings.push(s);};
 const changes=new Map<string,ParentVariation>();
 const addParent=(t:DraftTrait,q:SpeciesQuestion)=>{
  if(!isPopulationTrait(q.key)||q.rule===false||isVisualDNALocked(parent,q.key)||changes.has(q.key)||anatomyTraitIrrelevant(q.key,k=>loreFact(parent,k)))return;
  const existing=speciesTraitBoundary(parent,q.key),allowed=speciesChoiceEnvelope(parent,q.key);
  let rule=parentRuleFor(t,q,parentRules[q.key]);if(!rule&&allowed?.length===0)rule=requestedRule(t,q);if(!rule)return;
  if(allowed?.length){if(rule.mode!=="choice")return;rule={mode:"choice",options:allowed};if(existing?.mode==="choice"&&!existing.defaultValue&&parentRules[q.key]?.mode==="choice")return;}
  if(allowed?.length===0){const proposed=requestedRule(t,q);if(proposed?.mode!=="choice"||!proposed.options.length)return;rule=proposed;}
  const before=loreFact(parent,q.key);
  // Do not force a narrower set from a previously descriptive population.
  if(rule.mode==="choice"&&rule.options.length&&before&&!parentRules[q.key]){
   const values=before.split(",").map(v=>v.trim()).filter(Boolean);
   if(q.options&&values.every(v=>q.options!.some(x=>norm(x)===norm(v))))rule.options=distinct([...values,...rule.options]);
  }
  changes.set(q.key,{key:q.key,before:[before,populationRuleText(parentRules[q.key])].filter(Boolean).join(" · "),rule,reason:t.reason.trim()||"Allow individuals to vary without inheriting a single appearance."});
 };
 for(const t of result.parentVariations){const q=byKey.get(norm(t.key));if(q)addParent(t,q);}
 const names=new Set([norm(speciesName),...readRaces(parent).map(r=>norm(r.name))]),groups:GroupDraft[]=[];
 for(const g of result.groups){
  if(groups.length>=count)break;
  const name=g.name.trim(),description=g.description.trim();
  if(!name||!description||names.has(norm(name))||kind!=="mixed"&&g.kind!==kind){warn("Skipped an empty, duplicate or incompatible group: "+(name||"unnamed"));continue;}
  names.add(norm(name));const traits:GroupDraft["traits"]=[],seen=new Set<string>();
  for(const t of g.traits){
   const q=byKey.get(norm(t.key)),value=t.value.trim();
   if(!q||seen.has(q.key)||!eligible(q)||!access.allows(q.key,g.kind)||isVisualDNALocked(parent,q.key)){warn(name+": skipped an unknown or protected trait ("+t.key+").");continue;}
   seen.add(q.key);
   const population=isPopulationTrait(q.key);
   if(!access.canAddDifference(q.key,g.kind)){
    if(population)addParent(q.options?.length||t.variation.mode==="choices"||t.variation.mode==="range"?t:{...t,variation:{...t.variation,mode:"open",options:[],min:null,max:null,unit:""}},q);
    if(!changes.has(q.key)){warn(name+": "+q.key+" needs an eligible species definition first.");continue;}
   }
   const controller=(key:string)=>{const other=g.traits.find(x=>norm(x.key)===norm(key));const field=byKey.get(norm(key));return other&&field&&!isPopulationTrait(field.key)&&access.canAddDifference(field.key,g.kind)?other.value:loreFact(parent,key);};
   if(anatomyTraitIrrelevant(q.key,controller)){warn(name+": "+q.key+" is not applicable to the recorded anatomy.");continue;}
   if(!value&&!population){continue;}
   if(!population&&!validValue(q,value)){warn(name+": invalid "+q.key+".");continue;}
   let rule:TraitRule|undefined;
   if(population){
    const candidate=requestedRule(t,q);if(!candidate){warn(name+": invalid variation for "+q.key+".");continue;}
    const bound=boundedRule(candidate,changes.get(q.key)?.rule??speciesTraitBoundary(parent,q.key));
    if(!bound){warn(name+": "+q.key+" conflicts with the species' existing choices or range.");continue;}
    if(speciesChoiceEnvelope(parent,q.key)?.length===0&&!changes.has(q.key)){warn(name+": define permitted species choices first for "+q.key);continue;}
    rule=bound;
   }else if(parentRules[q.key]){
    // Preserve explicitly authored conditional/choice/range behaviour for shared anatomy.
    warn(name+": "+q.key+" has a protected species rule; left unchanged.");continue;
   }else if(!groupTraitValueAllowed(parent,q.key,value)){warn(name+": "+q.key+" is outside the species options.");continue;}else if(norm(value)===norm(loreFact(parent,q.key)))continue;
   traits.push({key:q.key,value:rule?.mode==="choice"&&rule.options.length&&(speciesChoiceEnvelope(parent,q.key)!==undefined||changes.get(q.key)?.rule.mode==="choice")?rule.options.join(", "):value,rule,reason:t.reason.trim(),...(!access.canAddDifference(q.key,g.kind)?{requiresParent:q.key}:{})});
  }
  groups.push({id:"group:"+groups.length,name,kind:g.kind,description,traits});
 }
 return {parentVariations:[...changes.values()],groups,assumptions:result.assumptions.filter(x=>x.trim()),warnings:[...warnings,...(groups.length<count?["Spark supplied "+groups.length+" of "+count+" distinct groups."]:[])]};
}
/** Save only checked parent changes and groups. Refuse missing dependencies rather
 * than silently dropping group fields. Canonical existing group IDs stay intact. */
export function applyGroupPlan(properties:Property[],plan:GroupPlan,selectedParent:readonly string[],selectedGroups:readonly string[],id:()=>string):Property[]{
 const parentIds=new Set(selectedParent),groupIds=new Set(selectedGroups);
 if([...parentIds].some(k=>!plan.parentVariations.some(v=>v.key===k))||[...groupIds].some(k=>!plan.groups.some(g=>g.id===k)))throw Error("Unknown group selection.");
 let next=properties;
 for(const v of plan.parentVariations.filter(v=>parentIds.has(v.key))){
  if(!isPopulationTrait(v.key)||isVisualDNALocked(next,v.key))throw Error("Protected population trait: "+v.key);
  const boundary=speciesChoiceEnvelope(next,v.key);
  if(boundary?.length&&(!groupTraitRuleAllowed(next,v.key,v.rule)||v.rule.mode==="choice"&&v.rule.options.length!==boundary.length))throw Error("Parent variation cannot broaden or discard recorded choices: "+v.key);
  next=setSpeciesRule(next,v.key,v.rule);
 }
 const access=speciesGroupAccess(next),existing=new Set(readRaces(next).map(r=>norm(r.name)));
 for(const g of plan.groups.filter(g=>groupIds.has(g.id))){
  if(existing.has(norm(g.name)))throw Error("A group with this name already exists: "+g.name);
  let facts:Property[]=[];
  for(const t of g.traits){
   if(!access.canAddDifference(t.key,g.kind)||isVisualDNALocked(next,t.key))throw Error(g.name+" requires approval of parent variation: "+t.key);
   const parentRule=speciesTraitBoundary(next,t.key);
   if(t.rule){
    const checked=boundedRule(t.rule,parentRule);if(!checked||!groupTraitRuleAllowed(next,t.key,checked))throw Error(g.name+" conflicts with the species rule for "+t.key);
    if(checked.mode==="choice"&&checked.options.length&&speciesChoiceEnvelope(next,t.key)!==undefined)facts=setLoreFact(facts,t.key,checked.options.join(", "));else if(t.value)facts=setLoreFact(facts,t.key,t.value);
    facts=setSpeciesRule(facts,t.key,checked);
   }else if(t.value){if(!groupTraitValueAllowed(next,t.key,t.value))throw Error(g.name+" exceeds the species choices for "+t.key);facts=setLoreFact(facts,t.key,t.value);}
  }
  const row:RaceProfile={id:id(),name:g.name,kind:g.kind,description:g.description,properties:facts};
  next=saveRace(next,row);existing.add(norm(g.name));
 }
 return next;
}
export function groupDraftQuestions(properties:Property[]){
 const access=speciesGroupAccess(properties),rules=readSpeciesRules(properties);
 return questions.filter(eligible).map(q=>({key:q.key,hint:q.hint,options:speciesChoiceEnvelope(properties,q.key)??q.options,catalogOptions:q.options,units:q.units,count:q.count,population:isPopulationTrait(q.key),recorded:loreFact(properties,q.key),rule:rules[q.key]??null,scope:access.scope(q.key),eligibleKinds:(["race","subspecies","lineage"] as const).filter(k=>access.canAddDifference(q.key,k)),canProposePopulationRule:isPopulationTrait(q.key)&&q.rule!==false&&!isVisualDNALocked(properties,q.key)}));
}
export async function groupDraftBasis(properties:Property[]){
 const source=JSON.stringify(properties.map(p=>[p.key,p.value]));
 const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(source));
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
}
