import { isVisualDNALocked, isVisualDNAKey, setVisualDNALock } from "./visual-dna";
import type {Property} from "./api";
import {readSpeciesRules,speciesRuleAppliesToIndividual} from "./species-questionnaire";
import {allowedSpeciesOptions,characterSpeciesRule,groupTraitValueAllowed,raceResolvedProperties,selectedRace,selectedRaceId,speciesTraitHidden} from "./species-races";
import {loreFact,loreProperties,isSpeciesTraitExcluded,setSpeciesTraitOverride,speciesRuleTarget,type VisualLoreEntry} from "./visual-lore";

export type IndividualProposal={key:string;value:string;previous:string};
const norm=(s:string)=>s.trim().toLowerCase();
const identityOnly=new Set(["species","race","name","gender","pronouns","age","apparent age","life stage","occupation","ancestry","alternative names","classification","origin","related species","subspecies","available sexes","sex system","sex changes","sexual dimorphism","typical offspring","reproduction","reproductive cycle","parental behaviour","gestation or incubation","age of maturity","life cycle","maximum lifespan","lifespan","associated cultures","native world or plane","population distribution","rarity","natural predators","natural prey","ecological role"].map(norm));
function fraction(random:()=>number){const n=random();return Number.isFinite(n)?Math.min(1-Number.EPSILON,Math.max(0,n)):0;}
function pick(options:string[],random:()=>number){return options[Math.floor(fraction(random)*options.length)]??"";}
function measurement(min:number,max:number,random:()=>number){
 if(Number.isSafeInteger(min)&&Number.isSafeInteger(max)&&Number.isSafeInteger(max-min))return min+Math.floor(fraction(random)*(max-min+1));
 const t=fraction(random);const raw=min*(1-t)+max*t;
 return Math.max(min,Math.min(max,raw));
}
export function proposeIndividual(properties:unknown,species:VisualLoreEntry,reroll=false,random:()=>number=Math.random,keep:ReadonlySet<string>=new Set()):IndividualProposal[]{
 const original=loreProperties(properties);
 if(selectedRaceId(original)&&!selectedRace(species.properties,original))throw new Error("Select an available race before generating an individual.");
 let working=[...original];
 const proposals:IndividualProposal[]=[];
 const rules=readSpeciesRules(raceResolvedProperties(species.properties,original));
 function add(key:string,value:string){
  const previous=loreFact(original,key);
  if(keep.has(norm(key))||isVisualDNALocked(original,key)||!value||value===previous||(!reroll&&previous)||isSpeciesTraitExcluded(original,key)||speciesTraitHidden(key,species.properties,working))return;
  if(proposals.some(p=>norm(p.key)===norm(key)))return;
  proposals.push({key,value,previous});working=setSpeciesTraitOverride(working,key,value);
 }
 // Biological sex is chosen first, but only from author-defined categories.
 const sexes=allowedSpeciesOptions("Sex",species.properties,working);
 if(sexes?.length&&(!loreFact(original,"Sex")||reroll))add("Sex",pick(sexes,random));
 // Resolve anatomy-controlling fields before dependent colour and shape choices.
 const controllers=["Body plan","Hair growth","Hair","Eye count","Covering","Wings","Wing count","Horns","Tail","Arm count","Leg count","Reproductive anatomy"];
 const order=([key]:[string,unknown])=>{const i=controllers.indexOf(key);return i<0?controllers.length:i;};
 for(const [key,rule] of Object.entries(rules).sort((a,b)=>order(a)-order(b))){
  const target=speciesRuleTarget(key);
  if(identityOnly.has(norm(target))||norm(target)==="sex"||rule.mode==="conditional")continue;
  if(loreFact(original,target)&&!reroll||isSpeciesTraitExcluded(original,target)||speciesTraitHidden(target,species.properties,working))continue;
  if(rule.mode==="choice"){add(target,pick(rule.options,random));continue;}
  // Adult measurements are not used for explicitly non-adult characters.
  if(!speciesRuleAppliesToIndividual(key,working))continue;
  const value=measurement(rule.min,rule.max,random);
  add(target,(String(value)+" "+rule.unit).trim());
 }
 // Keep existing exceptions, but never introduce newly hidden dependent fields.
 return proposals.filter(p=>!speciesTraitHidden(p.key,species.properties,working));
}
export function applyIndividual(properties:Property[],proposals:IndividualProposal[]):Property[]{
 return proposals.reduce((out,p)=>loreFact(out,p.key)===p.previous&&!isSpeciesTraitExcluded(out,p.key)&&!isVisualDNALocked(out,p.key)?setSpeciesTraitOverride(out,p.key,p.value):out,properties);
}


/** Apply exactly the author-selected preview; fail rather than silently dropping
 * stale, locked or anatomically incompatible selections. Locks are opt-in
 * snapshots for visual generation and are stored only after explicit approval. */
export function applyReviewedIndividual(properties:Property[],species:VisualLoreEntry,proposals:IndividualProposal[],lockKeys:readonly string[]=[]):Property[]{
 const seen=new Set<string>();
 for(const p of proposals){
  const key=norm(p.key);
  if(seen.has(key)||!p.value.trim()||loreFact(properties,p.key)!==p.previous||isVisualDNALocked(properties,p.key)||isSpeciesTraitExcluded(properties,p.key)){
   throw new Error("The proposed traits changed. Roll a fresh candidate before applying.");
  }
  seen.add(key);
 }
 for(const p of proposals){const allowed=allowedSpeciesOptions(p.key,species.properties,properties),rule=characterSpeciesRule(p.key,species.properties,properties);if(allowed?.length&&!allowed.some(v=>norm(v)===norm(p.value))||rule?.applies&&rule.rule.mode==="range"&&!groupTraitValueAllowed(raceResolvedProperties(species.properties,properties),rule.key,p.value))throw Error("The species or population choices changed. Roll a fresh candidate: "+p.key);}
 let next=applyIndividual(properties,proposals);
 const hidden=proposals.filter(p=>speciesTraitHidden(p.key,species.properties,next));
 if(hidden.length)throw new Error("These selected traits conflict with the resulting anatomy: "+hidden.map(p=>p.key).join(", ")+". Adjust your selection.");
 const locks=new Set(lockKeys.map(norm));
 for(const p of proposals)if(locks.has(norm(p.key))&&isVisualDNAKey(p.key))next=setVisualDNALock(next,p.key,p.value);
 return next;
}

/** Seed the reroll with explicitly retained preview values, then roll only the
 * remaining traits. Preserve original previous values for later stale checks. */
export function rerollIndividual(properties:Property[],species:VisualLoreEntry,previous:IndividualProposal[],keepKeys:readonly string[],rerollExisting=false,random:()=>number=Math.random):IndividualProposal[]{
 const keep=new Set(keepKeys.map(norm));
 const retained=previous.filter(p=>keep.has(norm(p.key)));
 const seeded=applyReviewedIndividual(properties,species,retained);
 const rolled=proposeIndividual(seeded,species,rerollExisting,random,keep);
 const combined=[...retained,...rolled];
 // A newly rolled controller (e.g. hair growth) may make a retained feature
 // inapplicable. Do not silently discard a trait the author asked to keep.
 applyReviewedIndividual(properties,species,combined);
 return combined;
}
