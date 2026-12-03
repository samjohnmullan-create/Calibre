import type {Property} from "./api";
import {loreFact} from "./visual-lore";
export const INSTRUMENT_FIELDS=[
 {key:"Instrument family",hint:"Bowed, plucked, wind, percussion, resonant, magical"},
 {key:"Form & materials",hint:"Shape, dimensions, strings, membranes, woods and metals",long:true},
 {key:"Sound mechanism",hint:"How vibration is produced and amplified",long:true},
 {key:"Playing technique",hint:"How the musician holds and plays it; breath, bow or gestures",long:true},
 {key:"Tuning & range",hint:"Pitch range, intervals, modes, tuning system"},
 {key:"Timbre & dynamics",hint:"Acoustic texture, register, attack, sustain and decay",long:true},
 {key:"Musical role",hint:"Solo, accompaniment, ceremony, signalling, ensemble"},
 {key:"Cultural origin",hint:"Culture or place of invention — link relevant lore"},
 {key:"Craft & makers",hint:"How it is made, by whom, rarity and value",long:true},
 {key:"Performance traditions",hint:"Ceremonies, musical customs, repertoire and performers",long:true}
] as const;
export function instrumentSoundDescription(properties:unknown){
 const keys=["Instrument family","Form & materials","Sound mechanism","Playing technique","Tuning & range","Timbre & dynamics"];
 return keys.flatMap(key=>{
  const value=loreFact(properties,key).trim().slice(0,120);
  return value?[key+": "+value]:[];
 }).join(". ");
}
export function instrumentAuditionPrompt(properties:unknown,name:string){
 // Audio only; no cultural secrets, identity references, or raw property dump.
 const tone=loreFact(properties,"Timbre & dynamics").trim().slice(0,130);
 const method=loreFact(properties,"Playing technique").trim().slice(0,100);
 const mechanism=loreFact(properties,"Sound mechanism").trim().slice(0,80);
 const family=loreFact(properties,"Instrument family").trim().slice(0,50);
 return ["Isolated original fictional instrument "+name.trim().slice(0,50)+".",tone&&"Timbre: "+tone+".",method&&"Technique: "+method+".",mechanism&&"Mechanism: "+mechanism+".",family&&"Family: "+family+".","Single instrument demonstration; no voices or accompaniment."].filter(Boolean).join(" ").slice(0,450);
}

export const INSTRUMENT_FAMILIES=["Plucked strings","Bowed strings","Struck strings","Woodwind","Brass / horns","Reeds","Membrane percussion","Resonant percussion","Keys","Mechanical","Magical / hybrid"] as const;
export const INSTRUMENT_GROUPS=[
 {name:"Construction",keys:["Instrument family","Form & materials","Sound mechanism"]},
 {name:"Acoustics & performance",keys:["Playing technique","Tuning & range","Timbre & dynamics","Musical role"]},
 {name:"Culture & craft",keys:["Cultural origin","Craft & makers","Performance traditions"]}
] as const;
export function instrumentLyriaPrompt(properties:unknown,name:string){
 return ["Create an original 30-second solo musical demonstration of the fictional instrument "+name.trim().slice(0,80)+".",instrumentSoundDescription(properties),"A few isolated notes, then a short melodic or rhythmic phrase showing the instrument's range and dynamics. One instrument only, no vocals, no backing instruments. Approximate its described sound musically; do not imitate a named performer."].filter(Boolean).join(" ").slice(0,1600);
}
