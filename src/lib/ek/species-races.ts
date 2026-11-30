import type {Property} from "./api";
import {readSpeciesRules,setSpeciesRule,SPECIES_QUESTIONNAIRE,resolveSpeciesRule} from "./species-questionnaire";
export type RaceProfile={id:string;name:string;description:string;properties:Property[]};
const RACES="_species_races",RACE_ID="_species_race_id",HIDDEN="_species_hidden_traits",LABEL="_species_race_label";
const norm=(s:string)=>s.trim().toLowerCase();
function props(v:unknown):Property[]{return Array.isArray(v)?v.filter(p=>p&&typeof p.key==="string"&&typeof p.value==="string"):[];}
function get(v:unknown,key:string):string{return props(v).find(p=>norm(p.key)===norm(key))?.value??"";}
function set(v:Property[],key:string,value:string):Property[]{return [...v.filter(p=>norm(p.key)!==norm(key)),...(value.trim()?[{key,value}]:[])];}
export function raceLabel(v:unknown):string{return get(v,LABEL)||"Lineage";}
export function setRaceLabel(v:Property[],label:string):Property[]{return set(v,LABEL,label.trim().slice(0,40));}
export function readRaces(v:unknown):RaceProfile[]{
 try{const data=JSON.parse(get(v,RACES)||"[]");if(!Array.isArray(data))return [];return data.filter(r=>r&&typeof r.id==="string"&&typeof r.name==="string"&&r.name.trim()).map(r=>({id:r.id,name:r.name,description:typeof r.description==="string"?r.description:"",properties:props(r.properties).filter(p=>![RACES,RACE_ID,LABEL].includes(p.key))}));}catch{return [];}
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
/** Race overrides only explicitly defined facts and rules; the parent stays unchanged. */
export function raceResolvedProperties(species:unknown,individual:unknown):Property[]{
 const base=props(species).filter(p=>![RACES,LABEL,RACE_ID].includes(p.key));
 const race=selectedRace(species,individual);if(!race)return base;
 let out=base;
 const raceRules=readSpeciesRules(race.properties);
 for(const p of race.properties){
  if(p.key.startsWith("_"))continue;
  out=set(out,p.key,p.value);
  // A race's fixed value replaces an inherited variable/range/conditional rule.
  if(!Object.prototype.hasOwnProperty.call(raceRules,p.key))out=setSpeciesRule(out,p.key,null);
 }
 for(const [key,rule] of Object.entries(raceRules))out=setSpeciesRule(out,key,rule);
 out=setHiddenTraits(out,[...hiddenTraits(species),...hiddenTraits(race.properties)]);
 return out;
}
const hairKeys=["Hair","Hair colour","Hair length","Hair texture","Hair style","Facial hair"];
const eyeKeys=["Eyes","Eye colour","Eye shape","Pupil shape","Eye features","Sclera colour","Vision"];
export function speciesTraitHidden(key:string,species:unknown,individual:unknown):boolean{
 if(!species)return false;
 const effective=raceResolvedProperties(species,individual);
 const rules=readSpeciesRules(effective);
 const read=(k:string)=>norm(get(individual,k)||(rules[k]?resolveSpeciesRule(rules[k],props(individual)):get(effective,k)));
 const k=norm(key);
 if(hiddenTraits(effective).some(x=>norm(x)===k))return true;
 if((read("Hair growth")==="none"||(k!=="hair"&&read("Hair")==="none"))&&hairKeys.some(x=>norm(x)===k))return true;
 if(read("Eye count")==="0"&&eyeKeys.some(x=>norm(x)===k))return true;
 if(read("Covering")==="none"&&["skin tone","skin texture","skin undertone","covering thickness","body covering pattern"].includes(k))return true;
 if(read("Sex system")==="sexless"&&["sexual dimorphism","sex changes"].includes(k))return true;
 if(["none","0","absent"].includes(read("Wings"))&&["wingspan","wing shape","wing colour","wing condition"].includes(k))return true;
 if(read("Arm count")==="0"&&["hands","fingers per hand","arm length","arm proportions"].includes(k))return true;
 if(read("Leg count")==="0"&&["feet","toes per foot","leg length","leg proportions"].includes(k))return true;
 if(["none","0","absent"].includes(read("Tail"))&&["tail length","tail colour","tail texture","tail mobility"].includes(k))return true;
 return false;
}
export function allowedSpeciesOptions(key:string,species:unknown,individual:unknown):string[]|undefined{
 if(!species)return undefined;
 const effective=raceResolvedProperties(species,individual);
 if(norm(key)==="sex"){
  if(norm(get(effective,"Sex system"))==="sexless")return ["Sexless"];
  const available=get(effective,"Available sexes").split(",").map(s=>s.trim()).filter(Boolean);
  if(available.length)return available;
 }
 const rule=readSpeciesRules(effective)[key];
 if(rule?.mode==="choice"&&rule.options.length)return rule.options;
 if(rule)return undefined;
 // Only discrete appearance/body traits use a recorded fixed value as a narrowed option set.
 // Do not turn narrative facts or culture into mandatory dropdowns.
 const discrete=SPECIES_QUESTIONNAIRE.flatMap(s=>s.questions).some(q=>q.key===key&&!!q.options)&&["anatomy","covering","face"].some(id=>SPECIES_QUESTIONNAIRE.find(s=>s.id===id)?.questions.some(q=>q.key===key));
 const physical=["Ears","Nose","Face shape","Eye shape","Eye features","Hair texture","Hair length","Facial hair","Stature","Shoulders","Waist","Hips","Limb proportions","Muscle definition","Distinctive features","Body fat distribution","Chest / bust","Markings","Marking placement"].includes(key);
 if(discrete||physical){const values=get(effective,key).split(",").map(s=>s.trim()).filter(Boolean);if(values.length)return values;}
 return undefined;
}

export function speciesChoiceIsSingle(key:string,species:unknown,individual:unknown):boolean{return readSpeciesRules(raceResolvedProperties(species,individual))[key]?.mode==="choice";}
