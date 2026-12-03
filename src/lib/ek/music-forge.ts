import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {supportsSoundForge} from "./sound-forge";
import {instrumentSoundDescription} from "./instrument-forge";
export function supportsMusicForge(type:string){return type==="character"||type==="ruler"||supportsSoundForge(type);}
export const MUSIC_KEY="_music_forge_brief";
export const MUSIC_MODEL="google/lyria-3-clip-preview";
export const MUSIC_PRO_MODEL="google/lyria-3-pro-preview";
export const MUSIC_PURPOSES=["theme","anthem","folk-song","ritual","battle","soundtrack","ballad"] as const;
export const songPlanSchema=z.object({purpose:z.enum(MUSIC_PURPOSES),vocal:z.enum(["instrumental","vocals"]),language:z.string().max(60),voiceDirection:z.string().max(120),structure:z.string().max(180),lyrics:z.string().max(1800)}).strict();
export type SongPlan=z.infer<typeof songPlanSchema>;
export const DEFAULT_SONG:SongPlan={purpose:"theme",vocal:"instrumental",language:"",voiceDirection:"",structure:"Intro, verse, chorus, bridge, final chorus, outro",lyrics:""};
export const SONG_PLAN_KEY="_music_forge_song";
export function readSongPlan(properties:unknown):SongPlan{try{const p=songPlanSchema.safeParse(JSON.parse(loreFact(properties,SONG_PLAN_KEY)||"null"));if(p.success)return p.data;}catch{}return {...DEFAULT_SONG};}
export function writeSongPlan(properties:Property[],plan:SongPlan){return setLoreFact(properties,SONG_PLAN_KEY,JSON.stringify(songPlanSchema.parse(plan)));}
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

/** An editable composition prompt, not lyrics authored by an AI or a paid request. */
export function buildSongPrompt(brief:MusicBrief,plan:SongPlan,subject:{name:string;summary?:string|null},instruments:readonly MusicInstrument[]){
 const b=musicBriefSchema.parse(brief),s=songPlanSchema.parse(plan);
 const chosen=b.instrumentIds.flatMap(id=>{const i=instruments.find(x=>x.id===id);return i?[i.name.slice(0,80)+": "+instrumentSoundDescription(i.properties).slice(0,180)]:[];});
 const lyrics=s.vocal==="vocals"&&s.lyrics.trim()?"Original supplied lyrics (use as written):\n"+s.lyrics.trim():"";
 return ["Compose an original full-length "+s.purpose.replace(/-/g," ")+". No imitation of existing songs or performers.","Lore subject: "+subject.name.slice(0,80),subject.summary?.trim().slice(0,160),"Genre: "+b.genre,"Mood: "+b.mood,"Approximate tempo: "+b.tempo+" BPM",chosen.length?"Instrumentation: "+chosen.join("; "):"",s.vocal==="instrumental"?"Instrumental only, no vocals.":"Include original vocals.",s.vocal==="vocals"&&s.language?"Language: "+s.language:"",s.vocal==="vocals"&&s.voiceDirection?"Vocal direction: "+s.voiceDirection:"","Structure: "+s.structure,lyrics].filter(Boolean).join("\n");
}
