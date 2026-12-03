import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {instrumentSoundDescription} from "./instrument-forge";
export const MUSIC_KEY="_music_forge_brief";
export const MUSIC_MODEL="google/lyria-3-clip-preview";
export const musicBriefSchema=z.object({genre:z.string().max(100),mood:z.string().max(100),tempo:z.number().int().min(40).max(220),instrumentIds:z.array(z.string().uuid()).max(4),prompt:z.string().max(1600)}).strict();
export type MusicBrief=z.infer<typeof musicBriefSchema>;
export const DEFAULT_MUSIC:MusicBrief={genre:"Cinematic fantasy",mood:"Atmospheric",tempo:90,instrumentIds:[],prompt:""};
export function readMusicBrief(properties:unknown):MusicBrief{
 try{const p=musicBriefSchema.safeParse(JSON.parse(loreFact(properties,MUSIC_KEY)||"null"));if(p.success)return p.data;}catch{}
 return {...DEFAULT_MUSIC,instrumentIds:[]};
}
export function writeMusicBrief(properties:Property[],brief:MusicBrief){return setLoreFact(properties,MUSIC_KEY,JSON.stringify(musicBriefSchema.parse(brief)));}
export type MusicInstrument={id:string;name:string;properties:unknown};
export function buildMusicPrompt(brief:MusicBrief,subject:{name:string;summary?:string|null},instruments:readonly MusicInstrument[]){
 const b=musicBriefSchema.parse(brief);
 const selected=b.instrumentIds.flatMap(id=>{const i=instruments.find(x=>x.id===id);return i?[i.name.slice(0,80)+": "+instrumentSoundDescription(i.properties).slice(0,230)]:[];});
 return ["Compose an original instrumental musical preview, about 30 seconds. No vocals or imitation of existing songs.","Genre: "+b.genre,"Mood: "+b.mood,"Approximate tempo: "+b.tempo+" BPM","Lore subject: "+subject.name.slice(0,80),subject.summary?.trim().slice(0,160),selected.length?"Suggested instrumentation: "+selected.join("; "):""].filter(Boolean).join(". ").slice(0,1600);
}
export const musicRequestSchema=z.object({projectId:z.string().uuid(),entryId:z.string().uuid(),prompt:z.string().trim().min(1).max(1600)}).strict();
