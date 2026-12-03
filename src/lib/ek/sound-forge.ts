import {z} from "zod";
import type {Property} from "./api";
import {instrumentAuditionPrompt} from "./instrument-forge";
import {loreFact,setLoreFact} from "./visual-lore";
export const SOUND_KEY="_sound_forge_brief";
export const SOUND_TYPES=["ambience","effect","creature","instrument","music"] as const;
export const SOUND_LORE_TYPES=["world","continent","kingdom","region","settlement","landmark","road","territory","biome","fauna","species","flora","civilisation","faction","religion","deity","magic","artefact","event","story","lore","instrument"] as const;
export const SOUND_LABELS={ambience:"Environmental ambience",effect:"Sound effect",creature:"Creature vocalisation",instrument:"Fictional instrument",music:"Musical score"} as const;
export const soundBriefSchema=z.object({kind:z.enum(SOUND_TYPES),prompt:z.string().max(450),duration:z.number().int().min(1).max(10),loop:z.boolean(),influence:z.number().min(0).max(1)}).strict();
export type SoundBrief=z.infer<typeof soundBriefSchema>;
export function supportsSoundForge(type:string){return (SOUND_LORE_TYPES as readonly string[]).includes(type);}
export function defaultSoundBrief(type:string):SoundBrief{
 const kind=type==="species"||type==="fauna"?"creature":type==="instrument"?"instrument":["world","continent","kingdom","region","settlement","landmark","road","territory","biome"].includes(type)?"ambience":type==="civilisation"||type==="religion"?"music":"effect";
 return {kind,prompt:"",duration:5,loop:kind==="ambience",influence:0.3};
}
export function readSoundBrief(properties:unknown,type:string):SoundBrief{
 try{const v=soundBriefSchema.safeParse(JSON.parse(loreFact(properties,SOUND_KEY)||"null"));if(v.success)return v.data;}catch{}
 return defaultSoundBrief(type);
}
export function writeSoundBrief(properties:Property[],brief:SoundBrief){return setLoreFact(properties,SOUND_KEY,JSON.stringify(soundBriefSchema.parse(brief)));}
export function soundPrompt(brief:SoundBrief,subject:{name:string;summary?:string|null;properties?:unknown}){
 const b=soundBriefSchema.parse(brief);
 if(b.kind==="instrument"&&subject.properties!==undefined)return instrumentAuditionPrompt(subject.properties,subject.name);
 const title=subject.name.trim().slice(0,80);
 const direction={ambience:"Environmental ambience, natural acoustic space, no intelligible speech or music.",effect:"Isolated sound effect, clear onset and decay, no music or narration.",creature:"Distinct fictional creature vocalisation, organic animal-like acoustics, no human words.",instrument:"Isolated fictional instrument timbre demonstration, no vocals or backing track.",music:"Original short musical motif, instrumental only, no vocals or imitation of existing songs."}[b.kind];
 const context=subject.summary?.trim().slice(0,180)??"";
 return [direction,title?"Subject: "+title+".":"",context?"Lore: "+context:"",b.prompt.trim()].filter(Boolean).join(" ").slice(0,450);
}
export const soundRequestSchema=z.object({projectId:z.string().uuid(),entryId:z.string().uuid(),brief:soundBriefSchema}).strict().refine(v=>v.brief.prompt.trim().length>0&&v.brief.kind!=="music","A reviewed effects prompt is required; music is not enabled.");
export function effectPayload(brief:SoundBrief){
 const b=soundBriefSchema.parse(brief);
 if(!b.prompt.trim()||b.kind==="music")throw new Error("A reviewed sound-effect prompt is required.");
 return {model_id:"eleven_text_to_sound_v3",text:b.prompt.trim(),duration_seconds:b.duration,loop:b.loop,prompt_influence:b.influence};
}
