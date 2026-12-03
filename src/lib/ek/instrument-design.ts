import {z} from "zod";
import {INSTRUMENT_FIELDS} from "./instrument-forge";
import {loreFact,setLoreFact} from "./visual-lore";
import type {Property} from "./api";
export const instrumentKeySchema=z.enum(INSTRUMENT_FIELDS.map(f=>f.key) as [typeof INSTRUMENT_FIELDS[number]["key"],...typeof INSTRUMENT_FIELDS[number]["key"][]]);
export const instrumentDraftSchema=z.object({name:z.string().trim().min(1).max(120),summary:z.string().trim().min(1).max(1800),fields:z.array(z.object({key:instrumentKeySchema,value:z.string().trim().min(1).max(800)}).strict()).min(1).max(10)}).strict().refine(v=>new Set(v.fields.map(f=>f.key)).size===v.fields.length,"Duplicate instrument field.");
export type InstrumentDraft=z.infer<typeof instrumentDraftSchema>;
export function applyInstrumentFields(properties:Property[],draft:InstrumentDraft,selected:readonly string[]){
 const parsed=instrumentDraftSchema.parse(draft);
 return parsed.fields.reduce((p,f)=>selected.includes(f.key)?setLoreFact(p,f.key,f.value):p,properties);
}
export function instrumentDesignContext(name:string,summary:string,properties:unknown){
 return {name:name.trim().slice(0,120),summary:summary.trim().slice(0,1800),fields:INSTRUMENT_FIELDS.flatMap(f=>{const value=loreFact(properties,f.key).trim().slice(0,800);return value?[{key:f.key,value}]:[];})};
}
export function instrumentVisualPrompt(name:string,summary:string,properties:unknown,kind:"concept"|"diagram"){
 const design=instrumentDesignContext(name,summary,properties);
 const physical=design.fields.filter(f=>["Instrument family","Form & materials","Sound mechanism","Playing technique","Tuning & range"].includes(f.key));
 return [kind==="concept"?"Original fictional musical instrument product concept, isolated object, three-quarter view, material detail, realistic proportions, neutral studio background.":"Orthographic technical illustration of an original fictional musical instrument, front and side views, separated component callouts, readable short labels, clean neutral background. Do not imply exact engineering dimensions unless specified.", "Instrument: "+design.name, design.summary.slice(0,350),...physical.map(f=>f.key+": "+f.value.slice(0,250))].filter(Boolean).join("\n").slice(0,2200);
}
export const TUNING_SCALES={major:[0,2,4,5,7,9,11,12],minor:[0,2,3,5,7,8,10,12],pentatonic:[0,2,4,7,9,12],chromatic:Array.from({length:13},(_,i)=>i),custom:[]} as const;
export type TuningScale=keyof typeof TUNING_SCALES;
export const NOTE_NAMES=["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"] as const;
export function tuningFrequencies(rootMidi:number,intervals:readonly number[],reference=440){
 if(!Number.isInteger(rootMidi)||rootMidi<36||rootMidi>84||!Number.isFinite(reference)||reference<400||reference>480||!intervals.length||intervals.length>16||intervals.some(n=>!Number.isFinite(n)||n<0||n>24))throw Error("Invalid tuning preview.");
 return intervals.map(n=>({offset:n,hz:reference*2**((rootMidi+n-69)/12)}));
}
export function parseTuningIntervals(value:string){
 const items=value.trim().split(/[,\s]+/).filter(Boolean);
 if(!items.length||items.some(x=>!/^\d+(?:\.\d{1,3})?$/.test(x)))throw Error("Enter 1–16 semitone offsets, from 0 to 24.");
 const values=items.map(Number);tuningFrequencies(60,values);return values;
}
