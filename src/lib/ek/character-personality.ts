import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {deepKey,enablePack,DEEP_PACKS,resolveDeepField,type DeepEntry} from "./deep-dive";
import {knowledgeAtYear,readKnowledge} from "./character-knowledge";
import {memoryAvailability,readMemories,type MemoryEvent} from "./character-memories";
import {budgetContext} from "./world-context";
import {isCanonical} from "./canon-status";

export const PERSONALITY_FIELDS=[
 {key:deepKey("psychology","instincts"),label:"Temperament & instincts",hint:"How they naturally respond to pressure and unfamiliar people"},
 {key:"Desire",label:"Motivations & ambitions",hint:"What they want most and why"},
 {key:"Flaw & fear",label:"Fears & vulnerabilities",hint:"What they avoid, fear or struggle with"},
 {key:deepKey("psychology","values"),label:"Values & contradictions",hint:"What matters most; where their actions conflict with beliefs"},
 {key:deepKey("psychology","compass"),label:"Moral compass",hint:"Personal boundaries and difficult choices"},
 {key:deepKey("psychology","empathy"),label:"Trust & attachment",hint:"How they relate to others"},
 {key:deepKey("psychology","temper"),label:"Humour & temper",hint:"What makes them laugh or lose patience"},
 {key:"Mannerisms & speech",label:"Speaking style & mannerisms",hint:"Accent, vocabulary, rhythm, favourite sayings"},
 {key:"Biases & prejudices",label:"Biases & prejudices",hint:"Personal assumptions and blind spots, not objective facts"},
 {key:deepKey("psychology","arc"),label:"Potential for change",hint:"What could challenge their worldview"},
] as const;
/** UI ownership only: keep the original deep-dive keys and stored facts. */
export function personalityEditorOwnsDeepField(type:string,packId:string,fieldId:string){
 return ["character","ruler"].includes(type)&&PERSONALITY_FIELDS.some(f=>f.key===deepKey(packId,fieldId));
}
/** A species tendency is a reference, not automatically an individual's opinion. */
export function personalityBaseline(properties:Property[],key:string,entries:DeepEntry[]){
 const pack=DEEP_PACKS.find(p=>p.id==="psychology");
 const field=pack?.fields.find(f=>deepKey(pack.id,f.id)===key);
 if(!pack||!field)return null;
 const result=resolveDeepField(properties,pack,field,entries,true);
 return result.inherited?{value:result.value,source:result.source}:null;
}
export function readPersonality(properties:unknown){
 return PERSONALITY_FIELDS.flatMap(f=>{const value=loreFact(properties,f.key).trim().slice(0,1200);return value?[{key:f.key,label:f.label,value}]:[];});
}
export function writePersonality(properties:Property[],key:string,value:string,type:string){
 if(!["character","ruler"].includes(type)||!PERSONALITY_FIELDS.some(f=>f.key===key)||value.length>Math.max(1200,loreFact(properties,key).length))throw new Error("Invalid personality field");
 const next=setLoreFact(properties,key,value);
 return value.trim()&&key.startsWith("Deep dive · psychology · ")?enablePack(next,"psychology",true,type):next;
}

export const PERSONALITY_HISTORY_KEY="_character_personality_history";
export const personalitySnapshotSchema=z.object({id:z.string().uuid(),year:z.number().int().min(-1000000000).max(1000000000),field:z.string().refine(k=>PERSONALITY_FIELDS.some(f=>f.key===k)),value:z.string().trim().min(1).max(1200)}).strict();
export type PersonalitySnapshot=z.infer<typeof personalitySnapshotSchema>;
export function personalityHistory(properties:unknown):PersonalitySnapshot[]{
 try{const raw=JSON.parse(loreFact(properties,PERSONALITY_HISTORY_KEY)||"[]");if(!Array.isArray(raw))return [];const ids=new Set<string>(),keys=new Set<string>();return raw.flatMap(v=>{const r=personalitySnapshotSchema.safeParse(v);if(!r.success||ids.has(r.data.id)||keys.has(r.data.field+":"+r.data.year))return [];ids.add(r.data.id);keys.add(r.data.field+":"+r.data.year);return [r.data];}).slice(0,80);}catch{return [];}
}
export function writePersonalityHistory(properties:Property[],records:PersonalitySnapshot[]):Property[]{
 if(records.length>80||new Set(records.map(r=>r.id)).size!==records.length||new Set(records.map(r=>r.field+":"+r.year)).size!==records.length)throw new Error("Use one snapshot per trait per year (up to 80).");
 return setLoreFact(properties,PERSONALITY_HISTORY_KEY,records.length?JSON.stringify(records.map(r=>personalitySnapshotSchema.parse(r))):"");
}
export function personalityAtYear(properties:unknown,year?:number){
 if(year===undefined)return readPersonality(properties);
 if(!Number.isSafeInteger(year))return [];
 const records=personalityHistory(properties);
 return PERSONALITY_FIELDS.flatMap(f=>{const r=records.filter(r=>r.field===f.key&&r.year<=year).sort((a,b)=>b.year-a.year)[0];return r?[{key:f.key,label:f.label,value:r.value}]:[];});
}

export type ConversationSubject={id:string;project_id:string;type:string;name:string;properties:unknown;start_year?:number|null;end_year?:number|null};
export type ConversationEvent=MemoryEvent&{properties:unknown};
/** A conservative, personal-only context. Never supplies raw lore, relationships,
 * objective event descriptions, secret entries or unreviewed chat as memory.
 * Historical sessions omit undated personality fields rather than assuming stability. */
export function personalConversationContext(subject:ConversationSubject,events:readonly ConversationEvent[],projectId:string,year?:number){
 if(subject.project_id!==projectId||!["character","ruler"].includes(subject.type)||!isCanonical(subject.properties))throw new Error("Canonical character unavailable");
 if(year!==undefined&&(!Number.isInteger(year)||(subject.start_year!=null&&year<subject.start_year)||(subject.end_year!=null&&year>subject.end_year)))throw new Error("Character unavailable in this year");
 const safeEvents=events.filter(e=>e.project_id===projectId&&e.is_secret===false&&isCanonical(e.properties));
 const memories=readMemories(subject.properties).filter(m=>memoryAvailability(m,{year},safeEvents,projectId).ok).map(m=>({title:m.title,year:m.year,account:m.account,emotion:m.emotion,effect:m.effect}));
 const knowledge=knowledgeAtYear(readKnowledge(subject.properties),year).map(r=>({statement:r.statement,state:r.state,learnedYear:r.learnedYear,source:r.source}));
 return {name:subject.name,year:year??null,personality:budgetContext(personalityAtYear(subject.properties,year),4500),personalMemories:budgetContext(memories,4500),personalKnowledge:budgetContext(knowledge,4500)};
}
