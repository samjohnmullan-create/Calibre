import type {Property} from "./api";
import {readSpeciesRules,setSpeciesRule,SPECIES_QUESTIONNAIRE,isPopulationTrait,resolveSpeciesRule,speciesRuleTarget,speciesRuleAppliesToIndividual,type TraitRule,type SpeciesQuestion} from "./species-questionnaire";
export const SPECIES_GROUP_KINDS = [
 {value:"race",label:"Race",plural:"Races"},
 {value:"subspecies",label:"Subspecies",plural:"Subspecies"},
 {value:"lineage",label:"Lineage",plural:"Lineages"},
] as const;
export type SpeciesGroupKind=(typeof SPECIES_GROUP_KINDS)[number]["value"];
export type RaceProfile={id:string;name:string;description:string;properties:Property[];kind?:SpeciesGroupKind};
export const TRAIT_SCOPES = [
 {value:"species",label:"Species only"},
 {value:"any",label:"Any group"},
 {value:"race",label:"Races only"},
 {value:"subspecies",label:"Subspecies only"},
] as const;
export type TraitScope=(typeof TRAIT_SCOPES)[number]["value"];
const RACES="_species_races",RACE_ID="_species_race_id",HIDDEN="_species_hidden_traits",LABEL="_species_race_label",SCOPE="_species_group_trait_scopes";
const norm=(s:string)=>s.trim().toLowerCase();
function props(v:unknown):Property[]{return Array.isArray(v)?v.filter(p=>p&&typeof p.key==="string"&&typeof p.value==="string"):[];}
function get(v:unknown,key:string):string{return props(v).find(p=>norm(p.key)===norm(key))?.value??"";}
function set(v:Property[],key:string,value:string):Property[]{return [...v.filter(p=>norm(p.key)!==norm(key)),...(value.trim()?[{key,value}]:[])];}
export function raceLabel(v:unknown):string{return get(v,LABEL)||"Lineage";}
export function speciesGroupLabel(v:unknown):string{return get(v,LABEL)||"Race or subspecies";}
export function setRaceLabel(v:Property[],label:string):Property[]{return set(v,LABEL,label.trim().slice(0,40));}
const validKind=(kind:unknown):kind is SpeciesGroupKind=>SPECIES_GROUP_KINDS.some(option=>option.value===kind);
export function readRaces(v:unknown):RaceProfile[]{
 try{const data=JSON.parse(get(v,RACES)||"[]");if(!Array.isArray(data))return [];return data.filter(r=>r&&typeof r.id==="string"&&typeof r.name==="string"&&r.name.trim()).map(r=>({id:r.id,name:r.name,description:typeof r.description==="string"?r.description:"",...(validKind(r.kind)?{kind:r.kind}:{}),properties:props(r.properties).filter(p=>![RACES,RACE_ID,LABEL].includes(p.key))}));}catch{return [];}
}
export function saveRace(v:Property[],race:RaceProfile):Property[]{
 const races=readRaces(v);const i=races.findIndex(r=>r.id===race.id);if(i<0)races.push(race);else races[i]=race;
 return set(v,RACES,JSON.stringify(races));
}
export function selectedRaceId(v:unknown):string{return get(v,RACE_ID);}
export function selectedRace(species:unknown,individual:unknown):RaceProfile|undefined{return readRaces(species).find(r=>r.id===selectedRaceId(individual));}
export function setRace(v:Property[],race:RaceProfile|undefined):Property[]{return set(set(v,RACE_ID,race?.id??""),"Race",race?.name??"");}
export function hiddenTraits(v:unknown):string[]{try{const data=JSON.parse(get(v,HIDDEN)||"[]");return Array.isArray(data)?data.filter((s):s is string=>typeof s==="string"&&!!s.trim()):[];}catch{return [];}}
export function setHiddenTraits(v:Property[],keys:string[]):Property[]{return set(v,HIDDEN,keys.length?JSON.stringify([...new Set(keys.map(s=>s.trim()).filter(Boolean))]):"");}
const baselineTraits=new Set([
 "body plan","body form","body symmetry","skeletal structure","head count","arm count","leg count",
 "fingers per hand","toes per foot","eye count","spine","joint structure","organ arrangement",
 "sex system","available sexes","sex changes","reproduction","reproductive anatomy","reproductive organs",
 "reproductive organ placement","brood structure","gestation or incubation","life cycle","metamorphosis",
]);
const namedTraits=new Set(SPECIES_QUESTIONNAIRE.flatMap(section=>section.questions.map(question=>norm(question.key))));
function scopeKey(key:string):string {
 const normalized=norm(key);
 return namedTraits.has(normalized)?normalized:normalized.replace(/ notes$/,"");
}
function readScopes(species:unknown):Map<string,TraitScope> {
 try {
  const raw:unknown=JSON.parse(get(species,SCOPE)||"{}");
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return new Map();
  const scopes=new Map<string,TraitScope>();
  for(const [key,value] of Object.entries(raw)){
   const scope=TRAIT_SCOPES.find(option=>option.value===value);
   if(scope)scopes.set(scopeKey(key),scope.value);
  }
  return scopes;
 } catch { return new Map(); }
}
export function setSpeciesTraitScope(species:Property[],key:string,scope:TraitScope|null):Property[] {
 const scopes=readScopes(species);
 if(scope)scopes.set(scopeKey(key),scope);
 else scopes.delete(scopeKey(key));
 return set(species,SCOPE,scopes.size?JSON.stringify(Object.fromEntries(scopes)):"");
}
export function groupTraitKeys(profile:RaceProfile):string[] {
 return [...new Set([
  ...profile.properties.filter(p=>!p.key.startsWith("_")).map(p=>p.key),
  ...Object.keys(readSpeciesRules(profile.properties)),
  ...hiddenTraits(profile.properties),
 ])];
}
/** Old profiles keep their differences until an author explicitly sets a narrower scope. */
export function speciesGroupAccess(species:unknown) {
 const scopes=readScopes(species);
 const defined=new Set([
  ...props(species).filter(property=>!property.key.startsWith("_")&&property.value.trim()).map(property=>norm(property.key)),
  ...Object.keys(readSpeciesRules(species)).map(norm),
 ]);
 const recorded=new Set(readRaces(species).flatMap(groupTraitKeys).map(scopeKey));
 const scope=(key:string):TraitScope=>{
  const id=scopeKey(key);
  return scopes.get(id)??(baselineTraits.has(id)&&!recorded.has(id)?"species":"any");
 };
 const allows=(key:string,kind:SpeciesGroupKind="lineage"):boolean=>{
  const allowed=scope(key);
  return allowed==="any"||allowed===kind;
 };
 return {
  scope,
  allows,
  canAddDifference(key:string,kind:SpeciesGroupKind="lineage"):boolean {
   return defined.has(norm(key))&&allows(key,kind)&&speciesChoiceEnvelope(species,key)?.length!==0;
  },
 };
}

/** A selection is a list of discrete saved values, never the entire built-in catalogue. */
const traitAliases:Record<string,string>={"eye colour":"eyes","eye color":"eyes","iris colour":"eyes","iris color":"eyes","hair colour":"hair","hair color":"hair","skin colour":"skin tone","skin color":"skin tone"};
export const speciesQuestion=(key:string)=>SPECIES_QUESTIONNAIRE.flatMap(s=>s.questions).find(q=>norm(q.key)===(traitAliases[norm(key)]??norm(key)));
export function speciesChoiceValues(value:string):string[]{return [...new Map(value.split(",").map(v=>v.trim()).filter(Boolean).map(v=>[norm(v),v])).values()];}
function matchingChoices(values:readonly string[],allowed:readonly string[]):string[]|null{
 const matches=values.map(v=>allowed.find(x=>norm(x)===norm(v)));return matches.some(v=>!v)?null:[...new Set(matches as string[])];
}
export function speciesChoiceEnvelope(species:unknown,key:string):string[]|undefined{
 const q=speciesQuestion(key),rule=readSpeciesRules(species)[q?.key??key];
 if(rule?.mode==="range"||rule?.mode==="conditional")return undefined;
 if(rule?.mode==="choice"&&rule.options.length)return rule.options;
 if(!q?.options?.length)return undefined;
 const raw=get(species,q.key);
 // Legacy button selections are stored as comma-separated values. Explicit open
 // rules cannot bypass a recorded palette. No recorded values means no buttons.
 return q.multi||isPopulationTrait(q.key)?speciesChoiceValues(raw):raw.trim()?[raw.trim()]:[];
}
export function speciesTraitBoundary(species:unknown,key:string):TraitRule|undefined{
 const q=speciesQuestion(key),rule=readSpeciesRules(species)[q?.key??key],choices=speciesChoiceEnvelope(species,key);
 if(choices!==undefined&&choices.length)return {mode:"choice",options:choices,...(rule?.mode==="choice"&&rule.defaultValue&&choices.includes(rule.defaultValue)?{defaultValue:rule.defaultValue}:{})};
 return rule;
}
export function setSpeciesButtonChoices(properties:Property[],question:SpeciesQuestion,value:string):Property[]{
 const values=speciesChoiceValues(value),next=set(properties,question.key,values.join(", "));
 if(question.rule===false)return next;
 const prior=readSpeciesRules(properties)[question.key];
 // Choice buttons are the canonical envelope for population appearance. Keep
 // an explicitly selected default only while it remains permitted.
 if(isPopulationTrait(question.key)||prior?.mode==="choice"){
  return setSpeciesRule(next,question.key,values.length?{mode:"choice",options:values,...(prior?.mode==="choice"&&prior.defaultValue&&values.includes(prior.defaultValue)?{defaultValue:prior.defaultValue}:{})}:null);
 }
 return next;
}
export function groupTraitValueAllowed(species:unknown,key:string,value:string):boolean{
 if(!value.trim())return true;
 const q=speciesQuestion(key),boundary=speciesTraitBoundary(species,key),choices=speciesChoiceEnvelope(species,key);
 if(boundary?.mode==="conditional")return false;
 if(boundary?.mode==="range"){
  const unit=boundary.unit.trim();const raw=unit&&value.trim().toLowerCase().endsWith(unit.toLowerCase())?value.trim().slice(0,-unit.length).trim():unit?"":value.trim();
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw)&&Number(raw)>=boundary.min&&Number(raw)<=boundary.max;
 }
 if(choices!==undefined)return !!choices.length&&!!matchingChoices(speciesChoiceValues(value),choices)&&((q?.multi||isPopulationTrait(key)||readSpeciesRules(species)[q?.key??key]?.mode==="choice")||speciesChoiceValues(value).length===1);
 return true;
}
export function groupTraitRuleAllowed(species:unknown,key:string,rule:TraitRule):boolean{
 const boundary=speciesTraitBoundary(species,key),choices=speciesChoiceEnvelope(species,key);
 if(boundary?.mode==="conditional")return JSON.stringify(boundary)===JSON.stringify(rule);
 if(boundary?.mode==="range")return rule.mode==="range"&&rule.unit===boundary.unit&&rule.min>=boundary.min&&rule.max<=boundary.max&&rule.min<=rule.max&&(rule.typical===undefined||rule.typical>=rule.min&&rule.typical<=rule.max);
 if(choices!==undefined)return rule.mode==="choice"&&!!choices.length&&!!rule.options.length&&!!matchingChoices(rule.options,choices)&&(!rule.defaultValue||!!matchingChoices([rule.defaultValue],rule.options));
 return true;
}
/** One group-specific option subset. An empty selection removes the override
 * and inherits all parent choices; it does not invent an unrestricted palette. */
export function setGroupButtonChoices(species:unknown,properties:Property[],question:SpeciesQuestion,value:string):Property[]{
 const choices=speciesChoiceEnvelope(species,question.key),values=speciesChoiceValues(value);
 if(choices===undefined)throw Error("Define the species choices first.");
 const matched=matchingChoices(values,choices);
 if(!matched||!groupTraitValueAllowed(species,question.key,value))throw Error("Select only options permitted by the species.");
 let next=set(properties,question.key,matched.join(", "));
 if(question.rule!==false){
  const prior=readSpeciesRules(properties)[question.key],boundary=speciesTraitBoundary(species,question.key);
  next=setSpeciesRule(next,question.key,matched.length&&(isPopulationTrait(question.key)||boundary?.mode==="choice"&&readSpeciesRules(species)[question.key]?.mode==="choice")?{mode:"choice",options:matched,...(prior?.mode==="choice"&&prior.defaultValue&&matched.includes(prior.defaultValue)?{defaultValue:prior.defaultValue}:{})}:null);
 }
 return next;
}
/** Earlier editors wrote open variation alongside selected buttons. Interpret
 * those selections as the actual subset, without modifying stored data. */
export function effectiveGroupRule(species:unknown,properties:unknown,key:string):TraitRule|undefined{
 const rule=readSpeciesRules(properties)[key],allowed=speciesChoiceEnvelope(species,key);
 if(rule?.mode==="choice"&&!rule.options.length&&allowed?.length){
  const values=speciesChoiceValues(get(properties,key)),matched=matchingChoices(values,allowed);
  if(matched?.length)return {mode:"choice",options:matched};
 }
 return rule;
}
export function groupTraitIssue(species:unknown,group:RaceProfile,key:string):string|undefined{
 const access=speciesGroupAccess(species),q=speciesQuestion(key),rule=effectiveGroupRule(species,group.properties,q?.key??key),value=get(group.properties,key);
 if(!access.allows(key,group.kind))return "Species-only or restricted trait";
 if(q&&speciesChoiceEnvelope(species,key)?.length===0&&(rule||value))return "No permitted choices are defined on the species";
 if(rule&&!groupTraitRuleAllowed(species,key,rule))return "Saved variation exceeds the species definition";
 if(!rule&&value&&!groupTraitValueAllowed(species,key,value))return "Saved value is outside the species choices or range";
 return undefined;
}
/** Interpret legacy multiple selected appearance buttons as a choice rule
 * at read time, without changing existing stored species or character rows. */
function effectiveParentProperties(species:unknown):Property[]{
 let base=props(species).filter(p=>![RACES,LABEL,RACE_ID,SCOPE].includes(p.key));
 const rules=readSpeciesRules(base);
 for(const q of SPECIES_QUESTIONNAIRE.flatMap(s=>s.questions)){
  const rule=rules[q.key],choices=speciesChoiceEnvelope(species,q.key);
  if(choices?.length&&q.rule!==false&&isPopulationTrait(q.key)&&(!rule&&choices.length>1||rule?.mode==="choice"&&!rule.options.length)){
   base=setSpeciesRule(base,q.key,{mode:"choice",options:choices});
  }
 }
 return base;
}
/** Apply eligible group facts, variation rules and visibility to the species baseline. */
export function raceResolvedProperties(species:unknown,individual:unknown):Property[]{
 const base=effectiveParentProperties(species);
 const race=selectedRace(species,individual);if(!race)return base;
 const access=speciesGroupAccess(species);
 let out=base;
 const raceRules=Object.fromEntries(Object.keys(readSpeciesRules(race.properties)).map(key=>[key,effectiveGroupRule(species,race.properties,key)!]));
 const inheritedRules=new Map(Object.keys(readSpeciesRules(base)).map(key=>[norm(key),key]));
 for(const p of race.properties){
  if(p.key.startsWith("_")||!access.allows(p.key,race.kind))continue;
  const q=speciesQuestion(p.key),rule=raceRules[q?.key??p.key];
  const notesQuestion=p.key.toLowerCase().endsWith(" notes")?speciesQuestion(p.key.slice(0,-6)):undefined;
  if(groupTraitIssue(species,race,p.key)||notesQuestion&&groupTraitIssue(species,race,notesQuestion.key))continue;
  const choices=speciesChoiceEnvelope(species,p.key);
  const selected=choices!==undefined&&rule?.mode==="choice"&&rule.options.length?rule.options.join(", "):p.value;
  const target=q?.key??p.key;
  out=set(out,target,selected);
  const inheritedKey=inheritedRules.get(norm(target));
  if(inheritedKey)out=setSpeciesRule(out,inheritedKey,null);
  if(!rule&&q&&isPopulationTrait(q.key)&&choices!==undefined&&speciesChoiceValues(selected).length>1)out=setSpeciesRule(out,q.key,{mode:"choice",options:speciesChoiceValues(selected)});
 }
 for(const [key,rule] of Object.entries(raceRules)){
  if(!access.allows(key,race.kind)||!groupTraitRuleAllowed(species,key,rule))continue;
  const inheritedKey=inheritedRules.get(norm(key));
  if(inheritedKey&&inheritedKey!==key)out=setSpeciesRule(out,inheritedKey,null);
  out=setSpeciesRule(out,key,rule);
  if(rule.mode==="choice"&&rule.options.length&&speciesChoiceEnvelope(species,key)!==undefined)out=set(out,key,rule.options.join(", "));
 }
 return setHiddenTraits(out,[...hiddenTraits(species),...hiddenTraits(race.properties).filter(key=>access.allows(key,race.kind))]);
}
const hairKeys=["hair","hair colour","hair length","hair texture","hair style","facial hair"];
const eyeKeys=["eyes","eye colour","eye shape","eye features","eye placement","pupil shape","sclera colour","vision"];
const absent=(value:string)=>["none","0","absent"].includes(value);
export function anatomyTraitIrrelevant(key:string,fact:(name:string)=>string):boolean {
 const read=(name:string)=>norm(fact(name));
 const k=norm(key);
 if((read("Hair growth")==="none"||(k!=="hair"&&read("Hair")==="none"))&&hairKeys.includes(k))return true;
 if(read("Eye count")==="0"&&eyeKeys.includes(k))return true;
 if(read("Covering")==="none"&&["skin tone","skin texture","skin undertone","covering thickness","body covering pattern"].includes(k))return true;
 if(read("Sex system")==="sexless"&&["sexual dimorphism","sex changes","sex trait development","available sexes"].includes(k))return true;
 if((absent(read("Wings"))||read("Wing count")==="0")&&["wing count","wing placement","wingspan","wing shape","wing colour","wing condition"].includes(k))return true;
 if(absent(read("Horns"))&&["horn count","horn placement"].includes(k))return true;
 if(read("Arm count")==="0"&&["hands","fingers per hand","arm length","arm proportions"].includes(k))return true;
 const legs=read("Leg count");
 if(legs==="0"&&["feet","toes per foot","leg length","leg proportions"].includes(k))return true;
 if(read("Body plan")==="serpentine"&&!legs&&["leg count","feet","toes per foot","leg length","leg proportions"].includes(k))return true;
 if(absent(read("Tail"))&&["tail length","tail colour","tail texture","tail mobility"].includes(k))return true;
 if(read("Reproductive anatomy")==="absent"&&["reproductive organs","reproductive organ placement","brood structure"].includes(k))return true;
 return false;
}
export function speciesTraitHidden(key:string,species:unknown,individual:unknown):boolean{
 if(!species)return false;
 const effective=raceResolvedProperties(species,individual);
 const rules=readSpeciesRules(effective);
 const read=(k:string)=>get(individual,k)||(rules[k]?resolveSpeciesRule(rules[k],props(individual)):get(effective,k));
 return hiddenTraits(effective).some(value=>norm(value)===norm(key))||anatomyTraitIrrelevant(key,read);
}
/** Resolve the same effective species/group rule for a character field and its UI. */
export function characterSpeciesRule(key:string,species:unknown,individual:unknown) {
 const rules=readSpeciesRules(raceResolvedProperties(species,individual));
 const canonical=speciesQuestion(key)?.key??key;
 const match=Object.entries(rules).find(([source])=>norm(source)===norm(canonical))??
  Object.entries(rules).find(([source])=>norm(speciesRuleTarget(source))===norm(key));
 return match?{key:match[0],rule:match[1],applies:speciesRuleAppliesToIndividual(match[0],individual)}:undefined;
}
export function allowedSpeciesOptions(key:string,species:unknown,individual:unknown):string[]|undefined{
 if(!species)return undefined;
 const effective=raceResolvedProperties(species,individual);
 if(norm(key)==="sex"){
  if(norm(get(effective,"Sex system"))==="sexless")return ["Sexless"];
  const available=get(effective,"Available sexes").split(",").map(s=>s.trim()).filter(Boolean);
  if(available.length)return available;
 }
 const match=characterSpeciesRule(key,species,individual);
 if(match){const {rule,applies}=match;if(applies&&rule.mode==="choice"&&rule.options.length)return rule.options;return undefined;}
 const palette=speciesChoiceEnvelope(effective,key);if(palette?.length)return palette;
 // Only discrete appearance/body traits use a recorded fixed value as a narrowed option set.
 // Do not turn narrative facts or culture into mandatory dropdowns.
 const discrete=SPECIES_QUESTIONNAIRE.flatMap(s=>s.questions).some(q=>q.key===key&&!!q.options)&&["anatomy","covering","face"].some(id=>SPECIES_QUESTIONNAIRE.find(s=>s.id===id)?.questions.some(q=>q.key===key));
 const physical=["Ears","Nose","Face shape","Eye shape","Eye features","Hair texture","Hair length","Facial hair","Stature","Shoulders","Waist","Hips","Limb proportions","Muscle definition","Distinctive features","Body fat distribution","Chest / bust","Markings","Marking placement"].includes(key);
 if(discrete||physical){const values=speciesChoiceEnvelope(effective,key)??get(effective,key).split(",").map(s=>s.trim()).filter(Boolean);if(values.length)return values;}
 return undefined;
}

export function speciesChoiceIsSingle(key:string,species:unknown,individual:unknown):boolean{const match=characterSpeciesRule(key,species,individual);return !!match?.applies&&match.rule.mode==="choice"&&match.rule.options.length>0;}
