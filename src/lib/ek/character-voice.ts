import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
export const VOICE_KEY="_character_voice";
export const VOICE_MODELS={
 "x-ai/grok-voice-tts-1.0":["eve","ara","rex","sal","leo"],
 "mistralai/voxtral-mini-tts-2603":["en_paul_neutral"]
} as const;
export type VoiceModel=keyof typeof VOICE_MODELS;
export const voiceProfileSchema=z.object({
 model:z.enum(["x-ai/grok-voice-tts-1.0","mistralai/voxtral-mini-tts-2603"]),
 voice:z.string().max(80),
 description:z.string().max(1000).default(""),
 accent:z.string().max(160).default(""),
 pronunciation:z.string().max(1000).default("")
}).strict().refine(v=>(VOICE_MODELS[v.model] as readonly string[]).includes(v.voice),"Voice is not supported by this model");
export type VoiceProfile=z.infer<typeof voiceProfileSchema>;
export const DEFAULT_VOICE:VoiceProfile={model:"x-ai/grok-voice-tts-1.0",voice:"eve",description:"",accent:"",pronunciation:""};
export const DEFAULT_AUDITION="Every road has a story. Some of them are worth telling, and some are better left to the silence.";
export function readVoiceProfile(properties:unknown):VoiceProfile|null{
 try{const r=voiceProfileSchema.safeParse(JSON.parse(loreFact(properties,VOICE_KEY)||"null"));return r.success?r.data:null;}catch{return null;}
}
export function writeVoiceProfile(properties:Property[],profile:VoiceProfile){return setLoreFact(properties,VOICE_KEY,JSON.stringify(voiceProfileSchema.parse(profile)));}
export const voiceSampleInput=z.object({projectId:z.string().uuid(),entryId:z.string().uuid(),profile:voiceProfileSchema,text:z.string().trim().min(1).max(300)}).strict();
export function speechRequest(profile:VoiceProfile,text:string){const p=voiceProfileSchema.parse(profile);return {model:p.model,voice:p.voice,input:z.string().trim().min(1).max(300).parse(text),response_format:"mp3" as const};}
