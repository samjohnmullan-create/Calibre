import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
export const MEMORY_KEY="_character_memories";
export const MEMORY_KINDS=["Personal memory","Past event","Relationship milestone","Achievement","Loss","Turning point","Secret knowledge"] as const;
export const memorySchema=z.object({id:z.string().uuid(),title:z.string().trim().min(1).max(100),kind:z.enum(MEMORY_KINDS),year:z.number().int().min(-1000000000).max(1000000000).optional(),age:z.number().finite().min(0).max(1000000).optional(),eventId:z.string().uuid().optional(),account:z.string().trim().max(1600),emotion:z.string().trim().max(300),effect:z.string().trim().max(500),private:z.boolean().default(false)}).strict();
export type CharacterMemory=z.infer<typeof memorySchema>;
export type MemoryEvent={id:string;project_id:string;type:string;name:string;start_year?:number|null;end_year?:number|null;is_secret?:boolean;summary?:string|null};
export function readMemories(properties:unknown):CharacterMemory[]{
 try{const raw=JSON.parse(loreFact(properties,MEMORY_KEY)||"[]");if(!Array.isArray(raw))return [];const seen=new Set<string>();return raw.flatMap(v=>{const parsed=memorySchema.safeParse(v);if(!parsed.success||seen.has(parsed.data.id))return [];seen.add(parsed.data.id);return [parsed.data];}).slice(0,60).sort((a,b)=>(a.year??Infinity)-(b.year??Infinity)||(a.age??Infinity)-(b.age??Infinity)||a.title.localeCompare(b.title));}catch{return [];}
}
export function writeMemories(properties:Property[],memories:CharacterMemory[]):Property[]{
 if(memories.length>60||new Set(memories.map(m=>m.id)).size!==memories.length)throw new Error("Use up to 60 distinct memories.");
 return setLoreFact(properties,MEMORY_KEY,memories.length?JSON.stringify(memories.map(m=>memorySchema.parse(m))):"");
}
export function memoryAvailability(m:CharacterMemory,when:{year?:number;age?:number;historical?:boolean},events:MemoryEvent[],projectId:string):{ok:boolean;reason:string;event?:MemoryEvent}{
 if(m.private)return {ok:false,reason:"Private memory — excluded from Spark"};
 const event=m.eventId?events.find(e=>e.id===m.eventId&&e.project_id===projectId&&e.type==="event"&&!e.is_secret):undefined;
 if(m.eventId&&!event)return {ok:false,reason:"Linked event unavailable"};
 const dates=[m.year,event?.start_year,event?.end_year].filter((v):v is number=>typeof v==="number"&&Number.isFinite(v));
 const latest=dates.length?Math.max(...dates):undefined;
 if(when.year!==undefined&&latest!==undefined&&latest>when.year)return {ok:false,reason:"Event or memory occurs after this scene"};
 if(when.age!==undefined&&m.age!==undefined&&m.age>when.age)return {ok:false,reason:"Memory occurs after this life stage"};
 const comparable=when.year!==undefined&&latest!==undefined||when.age!==undefined&&m.age!==undefined;
 // Historical scenes with no comparable date cannot safely use the memory.
 if((when.historical||when.year!==undefined||when.age!==undefined)&&!comparable)return {ok:false,reason:"No comparable age or year for this historical scene"};
 return {ok:true,reason:"Available",event};
}
export function selectedMemoryContext(properties:unknown,ids:string[],when:{year?:number;age?:number;historical?:boolean},events:MemoryEvent[],projectId:string):string{
 if(!ids.length)return "";
 const memories=readMemories(properties);
 return ids.map(id=>{const m=memories.find(m=>m.id===id);if(!m)throw new Error("A selected character memory no longer exists.");const status=memoryAvailability(m,when,events,projectId);if(!status.ok)throw new Error(m.title+": "+status.reason);return JSON.stringify({title:m.title,kind:m.kind,year:m.year,age:m.age,event:status.event?{name:status.event.name,year:status.event.start_year,summary:status.event.summary}:undefined,personalAccount:m.account,emotion:m.emotion,lastingEffect:m.effect});}).join("\n");
}
