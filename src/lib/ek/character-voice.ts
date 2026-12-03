import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
export const VOICE_KEY="_character_voice";
export const VOICE_MODELS={
 "x-ai/grok-voice-tts-1.0":["eve","ara","rex","sal","leo"],
 "mistralai/voxtral-mini-tts-2603":[
  "en_paul_neutral","en_paul_happy","en_paul_cheerful","en_paul_excited","en_paul_confident","en_paul_sad","en_paul_frustrated","en_paul_angry",
  "gb_jane_neutral","gb_jane_confident","gb_jane_curious","gb_jane_confused","gb_jane_sarcasm","gb_jane_sad","gb_jane_shameful","gb_jane_jealousy","gb_jane_frustrated",
  "gb_oliver_neutral","gb_oliver_cheerful","gb_oliver_excited","gb_oliver_confident","gb_oliver_curious","gb_oliver_sad","gb_oliver_angry",
  "fr_marie_neutral","fr_marie_happy","fr_marie_excited","fr_marie_curious","fr_marie_sad","fr_marie_angry"
 ]
} as const;
export type VoiceModel=keyof typeof VOICE_MODELS|typeof EXTRA_VOICE_MODELS[number];

// Candidate IDs are only enabled after the live OpenRouter speech catalog confirms them.
export const EXTRA_VOICE_MODELS=[
 "google/gemini-3.8-flash-tts","google/gemini-3.8-flash-lite-tts","google/gemini-2.5-pro-tts","google/gemini-3.1-flash-tts-preview",
 "elevenlabs/eleven-v4","elevenlabs/eleven-v4-turbo","elevenlabs/eleven-v3","elevenlabs/eleven-flash-v2.5",
 "fish-audio/drama-3","fish-audio/s2.1-pro","fish-audio/s2.1-pro-free:free","hexgrad/kokoro-82m","heygen/heygen-voice-1-turbo","heygen/heygen-voice-1-turbo:free",
 "microsoft/mai-voice-2","microsoft/mai-voice-2.1","microsoft/mai-voice-2.1-flash","minimax/speech-2.8-hd","minimax/speech-2.8-turbo","qwen/qwen-audio-3.0-tts-flash","qwen/qwen-audio-3.0-tts-plus","deepgram/aura-2"
] as const;
export const SPEECH_DEFAULT="provider-default";
export type SpeechCatalogItem={id:VoiceModel;label:string;voices:string[]};
export const STATIC_VOICE_CATALOG:SpeechCatalogItem[]=Object.entries(VOICE_MODELS).map(([id,voices])=>({id:id as VoiceModel,label:id,voices:[...voices]}));
export function parseSpeechCatalog(raw:unknown):SpeechCatalogItem[]{
 const rows=(raw as {data?:unknown})?.data;
 if(!Array.isArray(rows))throw new Error("Invalid speech catalog");
 const seen=new Set<string>();
 return rows.flatMap((r:unknown)=>{
  if(!r||typeof r!=="object")return [];
  const item=r as {id?:unknown;name?:unknown;supported_voices?:unknown;architecture?:{output_modalities?:unknown}};
  if(typeof item.id!=="string"||seen.has(item.id)||!(EXTRA_VOICE_MODELS as readonly string[]).includes(item.id)||!Array.isArray(item.architecture?.output_modalities)||!item.architecture.output_modalities.includes("speech"))return [];
  const voices=Array.isArray(item.supported_voices)?[...new Set(item.supported_voices.filter((v):v is string=>typeof v==="string"&&v.length>0&&v.length<=80))].slice(0,500):[];
  // Only Fish's documented provider-default adapters may omit a voice.
  if(!voices.length&&item.id.startsWith("fish-audio/"))voices.push(SPEECH_DEFAULT);
  if(!voices.length)return [];
  seen.add(item.id);
  return [{id:item.id as VoiceModel,label:typeof item.name==="string"?item.name.slice(0,120):item.id,voices}];
 });
}

export const voiceProfileSchema=z.object({
 model:z.enum(["x-ai/grok-voice-tts-1.0","mistralai/voxtral-mini-tts-2603",...EXTRA_VOICE_MODELS]),
 voice:z.string().min(1).max(80),
 description:z.string().max(1000).default(""),
 accent:z.string().max(160).default(""),
 pronunciation:z.string().max(1000).default(""),
 pronunciationRules:z.string().max(1000).optional()
}).strict().refine(v=>!(v.model in VOICE_MODELS)||(VOICE_MODELS[v.model as keyof typeof VOICE_MODELS] as readonly string[]).includes(v.voice),"Voice is not supported by this model");
export type VoiceProfile=z.infer<typeof voiceProfileSchema>;
export const DEFAULT_VOICE:VoiceProfile={model:"x-ai/grok-voice-tts-1.0",voice:"eve",description:"",accent:"",pronunciation:""};
export const DEFAULT_AUDITION="Every road has a story. Some of them are worth telling, and some are better left to the silence.";
export function readVoiceProfile(properties:unknown):VoiceProfile|null{
 try{const r=voiceProfileSchema.safeParse(JSON.parse(loreFact(properties,VOICE_KEY)||"null"));return r.success?r.data:null;}catch{return null;}
}
export function writeVoiceProfile(properties:Property[],profile:VoiceProfile){return setLoreFact(properties,VOICE_KEY,JSON.stringify(voiceProfileSchema.parse(profile)));}
export const voiceSampleInput=z.object({projectId:z.string().uuid(),entryId:z.string().uuid(),profile:voiceProfileSchema.optional(),text:z.string().trim().min(1).max(300)}).strict();
// Pronunciation rules are literal, user-authored spoken spellings, not provider instructions.
export function parsePronunciationRules(raw:string){
 const rules=new Map<string,string>();
 const lines=raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 if(lines.length>20)throw new Error("Use up to 20 pronunciation rules.");
 for(const line of lines){
  const match=line.match(/^([\p{L}\p{M}\p{N}'’-]{1,60})\s*=\s*([\p{L}\p{M}\p{N}'’ -]{1,100})$/u);
  if(!match||!match[2]?.trim())throw new Error("Use one word = spoken spelling per line.");
  const key=match[1]!.normalize("NFC").toLowerCase();
  if(rules.has(key))throw new Error("A pronunciation word is listed twice.");
  rules.set(key,match[2]!.trim());
 }
 return rules;
}
export function speechText(text:string,rawRules=""){
 const original=z.string().trim().min(1).max(300).parse(text);
 const rules=parsePronunciationRules(rawRules);
 const spoken=original.replace(/[\p{L}\p{M}\p{N}'’-]+/gu,word=>rules.get(word.normalize("NFC").toLowerCase())??word);
 if(spoken.length>300)throw new Error("Pronunciation substitutions exceed the 300-character audio limit. Shorten the sample.");
 return spoken;
}
export function voiceLabel(voice:string){
 if(voice===SPEECH_DEFAULT)return "Provider default";
 const match=voice.match(/^(en|gb|fr)_([a-z]+)_([a-z]+)$/);
 if(!match)return voice[0]?.toUpperCase()+voice.slice(1);
 const [,locale,person,emotion]=match;
 const cap=(s:string)=>s[0]!.toUpperCase()+s.slice(1);
 return cap(person!)+" · "+({en:"US English",gb:"UK English",fr:"French"}[locale!]??locale)+" · "+cap(emotion!);
}
export function speechRequest(profile:VoiceProfile,text:string){const p=voiceProfileSchema.parse(profile);return {model:p.model,...(p.voice===SPEECH_DEFAULT?{}:{voice:p.voice}),input:speechText(text,p.pronunciationRules),response_format:"mp3" as const};}

// Keep requests explicit and bounded; each segment is a separate audition charge.
// Preserve original text exactly across segment boundaries.
export function splitSpeech(text:string,profile:VoiceProfile,maxChars=2000):string[]{
 const p=voiceProfileSchema.parse(profile);
 const original=z.string().trim().min(1).max(Math.min(maxChars,15000)).parse(text);
 const rules=parsePronunciationRules(p.pronunciationRules??"");
 const tokens=original.match(/\s+|[\p{L}\p{M}\p{N}'’-]+|[^\s\p{L}\p{M}\p{N}'’-]+/gu)??[];
 const out:string[]=[];let part="",size=0;
 for(const token of tokens){
  const spoken=rules.get(token.normalize("NFC").toLowerCase())??token;
  if(token.length>300||spoken.length>300)throw new Error("One word is too long to speak; shorten the reply.");
  if(part.length+token.length>300||size+spoken.length>300){
   if(part.trim())out.push(part);
   part="";size=0;
  }
  part+=token;size+=spoken.length;
 }
 if(part.trim())out.push(part);
 for(const item of out)speechText(item,p.pronunciationRules);
 return out;
}
