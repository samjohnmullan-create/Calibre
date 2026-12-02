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

const COMMON_SCENE_WORDS = new Set([
  "about", "after", "again", "also", "before", "being", "could", "during", "every", "from", "have", "into",
  "just", "might", "moment", "over", "really", "scene", "should", "some", "than", "that", "their", "them",
  "then", "there", "these", "they", "this", "those", "through", "under", "very", "what", "when", "where",
  "which", "while", "with", "would", "your",
]);
function sceneWords(text: string): Set<string> {
  return new Set((text.toLowerCase().match(/[\p{L}]{4,}/gu) ?? [])
    .filter((word) => !COMMON_SCENE_WORDS.has(word)));
}

export function suggestSceneMemories(
  memories: readonly CharacterMemory[], when: Parameters<typeof memoryAvailability>[1], events: MemoryEvent[],
  projectId: string, scene: { direction: string; action: string; location?: string; locationId?: string; entryId?: string },
  selectedIds: readonly string[],
) {
  if ((when.year !== undefined && !Number.isInteger(when.year)) || (when.age !== undefined && !Number.isFinite(when.age))) return [];
  const terms = sceneWords([scene.action, scene.location, scene.direction].filter(Boolean).join(" "));
  return memories.flatMap((memory) => {
    if (selectedIds.includes(memory.id)) return [];
    const { ok, event } = memoryAvailability(memory, when, events, projectId);
    if (!ok) return [];
    const linkedToScene = event && (event.id === scene.entryId || event.id === scene.locationId);
    const memoryTerms = sceneWords([memory.title, memory.account, memory.emotion, memory.effect, event?.name, event?.summary]
      .filter(Boolean).join(" "));
    const matches = [...terms].filter((word) => memoryTerms.has(word));
    const memoryYears = [memory.year, event?.start_year, event?.end_year].filter((year): year is number => typeof year === "number");
    const yearGap = when.year !== undefined && memoryYears.length ? when.year - Math.max(...memoryYears) : Infinity;
    const ageGap = when.age !== undefined && memory.age !== undefined ? when.age - memory.age : Infinity;
    const recent = Math.min(yearGap, ageGap);
    const score = Number(!!linkedToScene) * 20 + matches.length * 4 + (recent <= 3 ? 2 : 0);
    if (!score) return [];
    const reason = linkedToScene ? "Linked to this scene’s event."
      : matches.length ? "Matches the scene’s direction, location or action on " + matches.slice(0, 3).join(", ") + "."
        : recent === 0 ? "Happens in the same year or life stage as this scene."
          : `Happens ${recent} ${recent === 1 ? "year" : "years"} before this scene.`;
    return [{ memory, reason, score }];
  }).sort((a, b) => b.score - a.score || a.memory.title.localeCompare(b.memory.title)).slice(0, 3);
}
