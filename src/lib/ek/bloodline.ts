import type {Property} from "./api";
import {loreFact,loreProperties,setLoreFact} from "./visual-lore";
export const BLOODLINE_KEY="_fictional_bloodline_genotypes";
export const BLOODLINE_TRAITS=["Eye colour","Hair colour","Skin tone","Horns","Wings","Natural markings","Magical abilities","Inherited weaknesses","Ancestral curse","Ancestral blessing","Bloodline trait"] as const;
export type BloodlineTrait=typeof BLOODLINE_TRAITS[number];
export type InheritanceMode="dominant"|"recessive"|"codominant";
export type AllelePair="AA"|"Aa"|"aa";
export type BloodlineRule={key:BloodlineTrait;variant:string;baseline:string;mode:InheritanceMode;mutationRate:number;genotype:AllelePair};
export type BloodlineOutcome={genotype:AllelePair;phenotype:string;probability:number};
const norm=(s:string)=>s.trim().toLowerCase();
const validPairs:AllelePair[]=["AA","Aa","aa"];
export function cleanBloodlineRule(value:unknown):BloodlineRule|null{
 if(!value||typeof value!=="object")return null;
 const v=value as Partial<BloodlineRule>;
 if(!BLOODLINE_TRAITS.includes(v.key as BloodlineTrait)||typeof v.variant!=="string"||typeof v.baseline!=="string"||!v.variant.trim()||!v.baseline.trim()||v.variant.length>160||v.baseline.length>160||norm(v.variant)===norm(v.baseline)||!["dominant","recessive","codominant"].includes(v.mode??"")||!validPairs.includes(v.genotype as AllelePair)||typeof v.mutationRate!=="number"||!Number.isFinite(v.mutationRate)||v.mutationRate<0||v.mutationRate>100)return null;
 return {key:v.key!,variant:v.variant.trim(),baseline:v.baseline.trim(),mode:v.mode!,mutationRate:v.mutationRate,genotype:v.genotype!};
}
export function bloodlineRules(properties:unknown):BloodlineRule[]{
 try{const raw=JSON.parse(loreFact(properties,BLOODLINE_KEY)||"[]");if(!Array.isArray(raw))return [];const seen=new Set<string>();return raw.flatMap(v=>{const r=cleanBloodlineRule(v);if(!r||seen.has(r.key))return [];seen.add(r.key);return [r];});}catch{return [];}
}
export function writeBloodlineRules(properties:Property[],rules:BloodlineRule[]):Property[]{
 const clean=rules.map(cleanBloodlineRule);
 if(clean.some(r=>!r)||new Set(clean.map(r=>r?.key)).size!==clean.length)throw new Error("Each bloodline trait needs one valid, distinct inheritance rule.");
 return setLoreFact(properties,BLOODLINE_KEY,clean.length?JSON.stringify(clean):"");
}
export function phenotype(rule:BloodlineRule,genotype:AllelePair):string{
 if(genotype==="AA")return rule.variant;
 if(genotype==="aa")return rule.baseline;
 return rule.mode==="dominant"?rule.variant:rule.mode==="recessive"?rule.baseline:rule.variant+" + "+rule.baseline;
}
export function matchingRules(a:BloodlineRule,b:BloodlineRule):boolean{
 return a.key===b.key&&norm(a.variant)===norm(b.variant)&&norm(a.baseline)===norm(b.baseline)&&a.mode===b.mode&&a.mutationRate===b.mutationRate;
}
/** Fictional two-allele model. Mutation means a per-transmitted-allele flip, not a novel trait. */
export function inheritanceOutcomes(a:BloodlineRule,b:BloodlineRule):BloodlineOutcome[]{
 if(!matchingRules(a,b))throw new Error("Both parents must define the same fictional inheritance rule.");
 const probability=(g:AllelePair)=>g==="AA"?1:g==="Aa"?.5:0;
 const m=a.mutationRate/100,pa=probability(a.genotype)*(1-m)+(1-probability(a.genotype))*m,pb=probability(b.genotype)*(1-m)+(1-probability(b.genotype))*m;
 const p=[pa*pb,pa*(1-pb)+(1-pa)*pb,(1-pa)*(1-pb)];
 return validPairs.map((genotype,i)=>({genotype,phenotype:phenotype(a,genotype),probability:p[i]})).filter(o=>o.probability>0);
}
export function compareBloodlines(a:unknown,b:unknown){
 const aa=bloodlineRules(a),bb=bloodlineRules(b);
 const keys=[...new Set([...aa,...bb].map(r=>r.key))];
 return keys.map(key=>{const left=aa.find(r=>r.key===key),right=bb.find(r=>r.key===key);return {key,left,right,outcomes:left&&right&&matchingRules(left,right)?inheritanceOutcomes(left,right):[]};});
}
export type BloodlineSelection=Partial<Record<BloodlineTrait,AllelePair>>;
export function chooseBloodlineOutcomes(a:unknown,b:unknown,random:()=>number=Math.random):BloodlineSelection{
 const result:BloodlineSelection={};
 for(const item of compareBloodlines(a,b)){
  if(!item.outcomes.length)continue;
  let n=Math.min(1-Number.EPSILON,Math.max(0,random()));
  for(const o of item.outcomes){n-=o.probability;if(n<0){result[item.key]=o.genotype;break;}}
  if(!result[item.key])result[item.key]=item.outcomes[item.outcomes.length-1].genotype;
 }
 return result;
}
export function applyBloodlineSelection(base:Property[],a:unknown,b:unknown,selection:BloodlineSelection):Property[]{
 let next=base;const inherited:BloodlineRule[]=[];
 for(const item of compareBloodlines(a,b)){
  const genotype=selection[item.key],outcome=item.outcomes.find(o=>o.genotype===genotype);
  if(!genotype||!outcome||!item.left)continue;
  // Explicit manually selected phenotype wins. Do not store a contradictory genotype.
  const existing=loreFact(next,item.key).trim();
  if(existing&&norm(existing)!==norm(outcome.phenotype))continue;
  next=setLoreFact(next,item.key,outcome.phenotype);
  inherited.push({...item.left,genotype});
 }
 return inherited.length?writeBloodlineRules(next,inherited):next;
}

export const BLOODLINE_TEMPLATE_KEY="_fictional_species_inheritance";
export type BloodlineTemplate=Omit<BloodlineRule,"genotype">;
export function speciesBloodlineTemplates(properties:unknown):BloodlineTemplate[]{
 try{const raw=JSON.parse(loreFact(properties,BLOODLINE_TEMPLATE_KEY)||"[]");if(!Array.isArray(raw))return [];
 const seen=new Set<string>();return raw.flatMap(v=>{const rule=cleanBloodlineRule({...v,genotype:"aa"});if(!rule||seen.has(rule.key))return [];seen.add(rule.key);const {genotype,...template}=rule;return [template];});}catch{return [];}
}
export function writeSpeciesBloodlineTemplates(properties:Property[],templates:BloodlineTemplate[]):Property[]{
 const rules=templates.map(t=>cleanBloodlineRule({...t,genotype:"aa"}));
 if(rules.some(r=>!r)||new Set(rules.map(r=>r?.key)).size!==rules.length)throw new Error("Use distinct valid species rules.");
 return setLoreFact(properties,BLOODLINE_TEMPLATE_KEY,rules.length?JSON.stringify(rules.map(r=>{const {genotype,...t}=r!;return t;})):"");
}
export function bloodlineStatus(properties:unknown,key:BloodlineTrait):{label:string;status:"expressed"|"carrier"|"baseline"|"unknown"}{
 const rule=bloodlineRules(properties).find(r=>r.key===key);
 if(!rule)return {label:"Unknown",status:"unknown"};
 if(rule.genotype==="aa")return {label:"aa · Baseline",status:"baseline"};
 if(rule.genotype==="Aa"&&rule.mode==="recessive")return {label:"Aa · Carrier",status:"carrier"};
 return {label:rule.genotype+" · Expressed",status:"expressed"};
}
