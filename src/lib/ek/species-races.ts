import type {Property} from "./api";
import {readSpeciesRules,setSpeciesRule,SPECIES_QUESTIONNAIRE,resolveSpeciesRule,speciesRuleTarget,speciesRuleAppliesToIndividual} from "./species-questionnaire";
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
   return defined.has(norm(key))&&allows(key,kind);
  },
 };
}

/** Apply eligible group facts, variation rules and visibility to the species baseline. */
export function raceResolvedProperties(species:unknown,individual:unknown):Property[]{
 const base=props(species).filter(p=>![RACES,LABEL,RACE_ID,SCOPE].includes(p.key));
 const race=selectedRace(species,individual);if(!race)return base;
 const access=speciesGroupAccess(species);
 let out=base;
 const raceRules=readSpeciesRules(race.properties);
 const inheritedRules=new Map(Object.keys(readSpeciesRules(base)).map(key=>[norm(key),key]));
 for(const p of race.properties){
  if(p.key.startsWith("_")||!access.allows(p.key,race.kind))continue;
  out=set(out,p.key,p.value);
  const inheritedKey=inheritedRules.get(norm(p.key));
  if(inheritedKey)out=setSpeciesRule(out,inheritedKey,null);
 }
 for(const [key,rule] of Object.entries(raceRules)){
  if(!access.allows(key,race.kind))continue;
  const inheritedKey=inheritedRules.get(norm(key));
  if(inheritedKey&&inheritedKey!==key)out=setSpeciesRule(out,inheritedKey,null);
  out=setSpeciesRule(out,key,rule);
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
 const match=Object.entries(rules).find(([source])=>norm(source)===norm(key))??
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
 // Only discrete appearance/body traits use a recorded fixed value as a narrowed option set.
 // Do not turn narrative facts or culture into mandatory dropdowns.
 const discrete=SPECIES_QUESTIONNAIRE.flatMap(s=>s.questions).some(q=>q.key===key&&!!q.options)&&["anatomy","covering","face"].some(id=>SPECIES_QUESTIONNAIRE.find(s=>s.id===id)?.questions.some(q=>q.key===key));
 const physical=["Ears","Nose","Face shape","Eye shape","Eye features","Hair texture","Hair length","Facial hair","Stature","Shoulders","Waist","Hips","Limb proportions","Muscle definition","Distinctive features","Body fat distribution","Chest / bust","Markings","Marking placement"].includes(key);
 if(discrete||physical){const values=get(effective,key).split(",").map(s=>s.trim()).filter(Boolean);if(values.length)return values;}
 return undefined;
}

export function speciesChoiceIsSingle(key:string,species:unknown,individual:unknown):boolean{const match=characterSpeciesRule(key,species,individual);return !!match?.applies&&match.rule.mode==="choice"&&match.rule.options.length>0;}
