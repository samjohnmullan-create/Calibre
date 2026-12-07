import {z} from "zod";
import type {Property} from "./api";
import {BLUEPRINTS} from "./blueprints";
import {SPECIES_QUESTION_KEYS,SPECIES_QUESTIONNAIRE,readSpeciesRules} from "./species-questionnaire";
import {CULTURE_SECTIONS} from "./culture";
import {CHARACTER_FIELDS,loreFact,setLoreFact,inheritedSpeciesFacts} from "./visual-lore";
import {PERSONALITY_FIELDS} from "./character-personality";
import {DEEP_PACKS} from "./deep-dive";
import {linkedFieldDefinitions} from "./linked-lore-fields";
import {isVisualDNALocked} from "./visual-dna";
import {traitGroupsFor} from "./traits";
import {BLOODLINE_TRAITS,BLOODLINE_TEMPLATE_KEY,cleanBloodlineRule,speciesBloodlineTemplates,writeSpeciesBloodlineTemplates,type BloodlineTemplate} from "./bloodline";
import {addTag,normaliseTag,hasTag,presetTags,derivedTags} from "./tags";
import {reservedSpecialistText,describeReviewTargets,type ReviewChange,type SpecialistContext,type SpecialistSubject} from "./specialist-review";

export const SPECIES_SECTION_REVIEW_AREAS=["species-body-plan","species-classification","species-reproduction","species-reproductive-anatomy","species-anatomy","species-covering","species-face","species-lifecycle","species-physiology","species-abilities","species-ecology","species-psychology","species-culture"] as const;
export const REVIEW_AREAS=["all","details","tags","custom","inheritance","species-biology","species-deep-dive","species-lineages",...SPECIES_SECTION_REVIEW_AREAS] as const;
export type ReviewArea=typeof REVIEW_AREAS[number];
export function speciesSectionReviewArea(id:string):ReviewArea {
 const area=SPECIES_SECTION_REVIEW_AREAS.find(a=>a==="species-"+id);
 if(!area)throw Error("Unknown species review section");
 return area;
}
/** Server-side allowlist: a focused review cannot propose unrelated fields. */
export function reviewAreaAllowsTarget(area:ReviewArea,type:string,target:{id:string;area:string}):boolean{
 if(area==="all")return true;
 if(area==="details")return target.area==="Details / Blueprint";
 if(area==="custom")return target.area==="Your own fields";
 if(type!=="species")return false;
 if(area==="species-deep-dive")return target.area.startsWith("Deep Dive · ");
 if(area==="species-lineages")return target.id.startsWith("race:")||target.id.startsWith("race-rule:");
 if(area==="species-body-plan")return target.id==="field:Body plan"||target.id==="body-form";
 const section=SPECIES_QUESTIONNAIRE.find(s=>"species-"+s.id===area);
 if(section)return section.questions.some(q=>target.id==="field:"+q.key);
 if(area==="species-biology")return target.id==="body-form"||SPECIES_QUESTION_KEYS.some(key=>target.id==="field:"+key);
 return false;
}
export const tagProposalSchema=z.object({tag:z.string().max(80),evidence:z.string().max(500)}).strict();
export const customProposalSchema=z.object({key:z.string().max(100),value:z.string().max(2000),evidence:z.string().max(500)}).strict();
export const templateProposalSchema=z.object({key:z.enum(BLOODLINE_TRAITS),variant:z.string().max(160),baseline:z.string().max(160),mode:z.enum(["dominant","recessive","codominant"]),mutationRate:z.number().min(0).max(100),evidence:z.string().max(500)}).strict();
export type ReviewExtrasOutput={tags:z.infer<typeof tagProposalSchema>[];customFields:z.infer<typeof customProposalSchema>[];inheritance:z.infer<typeof templateProposalSchema>[]};
const norm=(s:string)=>s.normalize("NFKC").trim().toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
const aliases=[["origin","origins","origin story","creation myth"],["homeland","native world or plane","native world","place of origin"],["population range","population distribution","population"],["eye colour","eye color","eyes","iris colour","iris color"],["hair colour","hair color","hair"],["skin colour","skin color","skin tone"],["notable members","famous members","notable individuals"],["relations with other peoples","relations with other races","relations with other species"],["abilities","natural abilities"],["lifespan","life expectancy"],["height","typical adult height"],["weight","typical adult weight"]];
function expandKeys(keys:string[]){const known=new Set(keys.map(norm));for(const group of aliases)if(group.some(k=>known.has(norm(k))))for(const k of group)known.add(norm(k));return known;}
export function reviewCustomKeys(subject:SpecialistSubject,ctx:SpecialistContext){
 return [...expandKeys([
 "Name","Type","Summary","Story","Tags","Tag","Species","Race","Subspecies","Body form","Canon status","Inheritance","Species inheritance","DNA","Bloodline","Token","Artwork","References","Deep dive","Secrets","Hidden truth","Exports",
 ...Object.values(BLUEPRINTS).flatMap(b=>b.fields.map(f=>f.key)),...SPECIES_QUESTION_KEYS,...CHARACTER_FIELDS.map(f=>f.key),...CULTURE_SECTIONS.flatMap(s=>s.fields.map(f=>f.key)),...PERSONALITY_FIELDS.flatMap(f=>[f.key,f.label]),...DEEP_PACKS.flatMap(p=>p.fields.map(f=>f.label)),...linkedFieldDefinitions(subject.type).map(f=>f.key),...traitGroupsFor(subject).map(f=>f.key),...(ctx.template??[]),...subject.properties.map(p=>p.key),...inheritedSpeciesFacts(subject.properties,ctx.species).map(p=>p.key),
 ...describeReviewTargets(subject,ctx).map(t=>t.label),
 ])];
}
function allowedCustom(key:string,known:Set<string>){
 const k=key.trim();
 return k.length>=3&&k.length<=100&&/^[\p{L}\p{N}][\p{L}\p{N} &(),'’/.-]*$/u.test(k)&&!reservedSpecialistText(k)&&!known.has(norm(k))&&!/^(?:tags?|metadata|internal|private|secret|image|asset|token|inheritance|genotype|bloodline|species|race|canon|password|api key|storage)(?:\b|$)/i.test(k);
}
const alleleKeys:Partial<Record<BloodlineTemplate["key"],string>>={"Eye colour":"Eyes","Hair colour":"Hair","Skin tone":"Skin tone","Horns":"Horns","Wings":"Wings","Natural markings":"Natural markings"};
const ruleText=(t:BloodlineTemplate)=>JSON.stringify({key:t.key,variant:t.variant,baseline:t.baseline,mode:t.mode,mutationRate:t.mutationRate});
export function readableReviewValue(change:ReviewChange,value:string){
 if(!change.id.startsWith("inheritance:")||!value)return value;
 try{const t=JSON.parse(value) as BloodlineTemplate;return "Variant A: "+t.variant+"\nBaseline a: "+t.baseline+"\nExpression: "+t.mode+"\nMutation chance: "+t.mutationRate+"% per transmitted allele";}catch{return value;}
}
function templatesSafe(p:Property[]){
 const raw=loreFact(p,BLOODLINE_TEMPLATE_KEY);
 if(!raw.trim())return true;
 try{const rows:unknown=JSON.parse(raw);if(!Array.isArray(rows))return false;const valid=speciesBloodlineTemplates(p);return rows.length===valid.length&&rows.every((r,i)=>r&&typeof r==="object"&&Object.keys(r).length===5&&ruleText(r)===ruleText(valid[i]!));}catch{return false;}
}
function validTemplate(subject:SpecialistSubject,p:Property[],t:BloodlineTemplate){
 if(subject.type!=="species"||!templatesSafe(p))return false;
 const physical=alleleKeys[t.key];
 if(isVisualDNALocked(p,t.key)||physical&&isVisualDNALocked(p,physical))return false;
 const r=physical?readSpeciesRules(p)[physical]:undefined;
 if(r?.mode==="conditional"||r?.mode==="range")return false;
 if(physical&&!r&&loreFact(p,physical).trim())return false;
 if(r?.mode==="choice"&&r.options.length){
  if(![t.variant,t.baseline].every(v=>r.options.some(x=>norm(x)===norm(v))))return false;
 }
 // Ordinary human appearance is polygenic; do not invent simplified racial genetics.
 if(/^(human(?:s|ity|kind)?|homo sapiens)$/i.test(subject.name.trim())&&physical)return false;
 return true;
}
export function extraReviewContext(subject:SpecialistSubject,ctx:SpecialistContext,tags:string[],worldTags:string[]){
 const known=reviewCustomKeys(subject,ctx);
 const templates=subject.type==="species"&&templatesSafe(subject.properties)?speciesBloodlineTemplates(subject.properties):[];
 return {currentTags:tags,tagCandidates:[...new Set([...derivedTags(subject),...presetTags(subject),...worldTags])].filter(t=>!hasTag(tags,t)).slice(0,150),reservedCustomNames:known,existingCustomFields:describeReviewTargets(subject,ctx).filter(t=>t.area==="Your own fields").map(t=>({key:t.label,value:t.before})),inheritance:subject.type==="species"?{templates,allowedTraits:templatesSafe(subject.properties)?BLOODLINE_TRAITS:[],model:"Fictional two-allele simulation; not real human genetics. Do not assign individual genotypes or racial traits."}:null};
}
export function cleanReviewExtras(subject:SpecialistSubject,ctx:SpecialistContext,tags:string[],proposals:ReviewExtrasOutput,area:ReviewArea,revise:boolean,suggestMissing:boolean,evidenceOK:(evidence:string,creative:boolean)=>boolean):ReviewChange[]{
 const out:ReviewChange[]=[],seenTags=[...tags],known=new Set(reviewCustomKeys(subject,ctx)),existing=speciesBloodlineTemplates(subject.properties),seenRules=new Set<string>();
 if(area==="all"||area==="tags")for(const p of proposals.tags.slice(0,24)){
  const value=normaliseTag(p.tag),evidence=p.evidence.trim();if(!value||hasTag(seenTags,value)||!evidenceOK(evidence,false))continue;
  seenTags.push(value);out.push({id:"tag:"+value,area:"Tags",label:"#"+value,before:"",value,evidence});
 }
 if(area==="all"||area==="custom")for(const p of proposals.customFields.slice(0,8)){
  const key=p.key.trim(),value=p.value.trim(),evidence=p.evidence.trim();
  if(!value||!allowedCustom(key,known)||!evidenceOK(evidence,suggestMissing))continue;
  known.add(norm(key));out.push({id:"custom:"+norm(key),area:"Your own fields",label:key,before:"",value,evidence});
 }
 if((area==="all"||area==="inheritance")&&subject.type==="species")for(const p of proposals.inheritance.slice(0,BLOODLINE_TRAITS.length)){
  const {evidence:rawEvidence,...raw}=p,evidence=rawEvidence.trim(),parsed=cleanBloodlineRule({...raw,genotype:"aa"});
  if(!parsed||seenRules.has(parsed.key))continue;
  const {genotype,...t}=parsed,old=existing.find(r=>r.key===t.key);
  const creative=suggestMissing&&!old&&!alleleKeys[t.key];
  if(old&&!revise||!validTemplate(subject,subject.properties,t)||!evidenceOK(evidence,creative)||old&&ruleText(old)===ruleText(t))continue;
  seenRules.add(t.key);out.push({id:"inheritance:"+t.key,area:"Species inheritance",label:t.key+" · fictional inheritance rule",before:old?ruleText(old):"",value:ruleText(t),evidence});
 }
 return out;
}
export const isExtraReviewChange=(c:ReviewChange)=>/^(tag|custom|inheritance):/.test(c.id);
/** All selected supplemental operations are rebuilt from the original ready job.
 * No user-supplied values, tag removals, raw metadata, or project template writes. */
export function applyReviewExtras(subject:SpecialistSubject,ctx:SpecialistContext,properties:Property[],tags:string[],changes:readonly ReviewChange[]){
 let next=properties,nextTags=[...tags];const seen=new Set<string>();
 for(const c of changes){
  if(seen.has(c.id))throw Error("Duplicate review change.");seen.add(c.id);
  if(c.id.startsWith("tag:")){
   const v=normaliseTag(c.value);if(!v||c.id!=="tag:"+v||c.before||hasTag(nextTags,v))throw Error("This tag changed after review.");
   nextTags=addTag(nextTags,v);
  }else if(c.id.startsWith("custom:")){
   const known=new Set(reviewCustomKeys({...subject,properties:next},ctx));
   if(c.before||c.id!=="custom:"+norm(c.label)||!allowedCustom(c.label,known)||!c.value.trim()||c.value.length>2000)throw Error("Custom field is already recorded or belongs to a specialist: "+c.label);
   next=setLoreFact(next,c.label,c.value);
  }else if(c.id.startsWith("inheritance:")){
   let raw:unknown;try{raw=JSON.parse(c.value);}catch{throw Error("Invalid inheritance proposal.");}
   const schema=templateProposalSchema.omit({evidence:true}),parsed=schema.safeParse(raw);
   if(!parsed.success)throw Error("Invalid inheritance proposal.");
   const rule=cleanBloodlineRule({...parsed.data,genotype:"aa"});if(!rule)throw Error("Invalid inheritance rule.");
   const {genotype,...t}=rule,templates=speciesBloodlineTemplates(next),old=templates.find(r=>r.key===t.key);
   if(c.id!=="inheritance:"+t.key||c.before!==(old?ruleText(old):"")||!validTemplate(subject,next,t))throw Error("Inheritance rule changed or conflicts with current species traits: "+t.key);
   next=writeSpeciesBloodlineTemplates(next,[...templates.filter(r=>r.key!==t.key),t]);
  }else throw Error("Unknown supplemental review destination.");
 }
 return {properties:next,tags:nextTags};
}
