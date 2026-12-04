import type {Property} from "./api";
import type {EntryShape} from "./archetypes";
import {BLUEPRINTS} from "./blueprints";
import {CULTURE_SECTIONS} from "./culture";
import {cultureSectionIds,traitGroupsFor} from "./traits";
import {SPECIES_QUESTIONNAIRE} from "./species-questionnaire";
import {allowedSpeciesOptions,speciesChoiceIsSingle,speciesTraitHidden,anatomyTraitIrrelevant,characterSpeciesRule} from "./species-races";
import {CHARACTER_FIELDS,inheritedSpeciesFacts,isSpeciesTraitExcluded,loreFact,loreProperties,withSpeciesDefaults,type VisualLoreEntry} from "./visual-lore";
import {isVisualDNALocked} from "./visual-dna";

export type ReviewField={key:string;hint:string;section?:string;options?:readonly string[];multi?:boolean;restricted?:boolean;count?:boolean;units?:readonly string[];range?:{min:number;max:number;unit:string}};
const norm=(value:string)=>value.trim().toLowerCase();
/** Use the same property names and available questions as the actual lore editors. */
export function blankReviewFields(entry:EntryShape,species?:VisualLoreEntry|null,linkedKeys:readonly string[]=[]):ReviewField[]{
 const linked=new Set(linkedKeys.map(norm));
 return reviewFields(entry,species).filter(field=>!linked.has(norm(field.key)));
}
export function reviewFields(entry:EntryShape,species?:VisualLoreEntry|null,includeAuthored=false,extra:readonly ReviewField[]=[]):ReviewField[]{
 const props=loreProperties(entry.properties),inherited=inheritedSpeciesFacts(props,species),effective=withSpeciesDefaults(entry,species);
 const fields=new Map<string,ReviewField>();
 const add=(f:ReviewField)=>{if(!fields.has(norm(f.key)))fields.set(norm(f.key),f);};
 if(entry.type==="species")for(const section of SPECIES_QUESTIONNAIRE)for(const q of section.questions)add({key:q.key,hint:q.hint,options:q.options,multi:q.multi,count:q.count,units:q.units});
 if(["character","ruler"].includes(entry.type))for(const f of CHARACTER_FIELDS)add({key:f.key,hint:f.key,options:f.options,multi:false});
 for(const s of CULTURE_SECTIONS.filter(s=>cultureSectionIds(effective).includes(s.id)))for(const f of s.fields)add({key:f.key,hint:f.label,section:s.label,options:f.options,multi:f.multi});
 for(const f of traitGroupsFor(effective))add({key:f.key,hint:f.hint,options:f.options,multi:true});
 for(const f of BLUEPRINTS[entry.type]?.fields??[])add({key:f.key,hint:f.hint});
 for(const f of extra)add(f);
 return [...fields.values()].flatMap(f=>{
  if((!includeAuthored&&loreFact(props,f.key).trim())||loreFact(inherited,f.key).trim()||isVisualDNALocked(props,f.key)||isSpeciesTraitExcluded(props,f.key)||speciesTraitHidden(f.key,species?.properties,props)||anatomyTraitIrrelevant(f.key,key=>loreFact(effective.properties,key)))return [];
  const rule=species?characterSpeciesRule(f.key,species.properties,props):undefined;
  // Unmatched conditions and adult-only measurements are not a licence to invent facts.
  if(rule&&(!rule.applies||rule.rule.mode==="conditional"))return [];
  const options=allowedSpeciesOptions(f.key,species?.properties,props);
  const range=rule?.rule.mode==="range"?{min:rule.rule.min,max:rule.rule.max,unit:rule.rule.unit}:undefined;
  return [{...f,...(options?{options,restricted:true}:{}),...(speciesChoiceIsSingle(f.key,species?.properties,props)?{multi:false}:{}),...(range?{range,hint:f.hint+"; permitted range "+range.min+"–"+range.max+" "+range.unit}:{})}];
 });
}
export function normaliseReviewValue(field:ReviewField,value:string):string{
 const raw=value.trim();if(!raw||raw.length>2000)return "";
 if(field.range){
  const {min,max,unit}=field.range;
  const suffix=unit.trim();
  const number=suffix&&raw.toLowerCase().endsWith(suffix.toLowerCase())?raw.slice(0,-suffix.length).trim():raw;
  if(!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(number))return "";
  const n=Number(number);
  if(!Number.isFinite(n)||n<min||n>max||(field.count&&!Number.isInteger(n)))return "";
  return (String(n)+" "+suffix).trim();
 }
 if(field.count)return /^\d+$/.test(raw)?raw:"";
 if(field.units?.length&&!field.units.some(unit=>new RegExp("(?:^|\\s)"+unit+"$","i").test(raw)))return "";
 if(!field.options?.length)return raw;
 const parts=field.multi?raw.split(","): [raw];
 const values=parts.map(v=>v.trim()).filter(Boolean).map(v=>field.options!.find(o=>norm(o)===norm(v))??(!field.restricted?v:""));
 if(values.some(v=>!v))return "";
 return [...new Set(values)].join(", ");
}
export function cleanReviewFieldFacts(facts:{key:string;value:string;evidence:string}[],fields:ReviewField[]){
 const available=new Map(fields.map(f=>[norm(f.key),f])),seen=new Set<string>();
 return facts.flatMap(f=>{
 const field=available.get(norm(f.key));if(!field||seen.has(norm(field.key))||!f.evidence.trim())return [];
 const value=normaliseReviewValue(field,f.value);if(!value)return [];
 seen.add(norm(field.key));return [{key:field.key,value,evidence:f.evidence.trim().slice(0,500)}];
 });
}
