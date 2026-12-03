import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {encodeSceneWav} from "./scene-audio-export";
export const SOUND_PRESET_KEY="_instrument_sound_profile";
export const soundProfileSchema=z.object({wave:z.enum(["sine","triangle","square","sawtooth"]),attack:z.number().min(0.005).max(1),decay:z.number().min(0.02).max(1),sustain:z.number().min(0).max(1),release:z.number().min(0.02).max(2),brightness:z.number().min(0).max(1),resonance:z.number().min(0).max(1),harmonics:z.number().min(0).max(1),breath:z.number().min(0).max(1),bow:z.number().min(0).max(1),pluck:z.number().min(0).max(1),strike:z.number().min(0).max(1),vibrato:z.number().min(0).max(1),depth:z.number().min(0).max(1),root:z.number().int().min(36).max(84),reference:z.number().min(400).max(480),intervals:z.array(z.number().min(0).max(24)).min(1).max(16)}).strict();
export type SoundProfile=z.infer<typeof soundProfileSchema>;
export const DEFAULT_SOUND:SoundProfile={wave:"triangle",attack:.02,decay:.18,sustain:.55,release:.22,brightness:.5,resonance:.25,harmonics:.4,breath:0,bow:0,pluck:.35,strike:.1,vibrato:.08,depth:.4,root:60,reference:440,intervals:[0,2,4,7,9,12]};
export const SOUND_PRESETS={plucked:{...DEFAULT_SOUND,attack:.008,decay:.12,sustain:.12,pluck:.85},bowed:{...DEFAULT_SOUND,attack:.18,sustain:.85,bow:.25,vibrato:.3,pluck:0},wind:{...DEFAULT_SOUND,wave:"sine",attack:.1,sustain:.8,breath:.25},bell:{...DEFAULT_SOUND,attack:.006,decay:.3,sustain:.05,release:1.2,strike:.8,resonance:.8}} satisfies Record<string,SoundProfile>;
export function readSoundProfile(p:unknown){try{return soundProfileSchema.parse(JSON.parse(loreFact(p,SOUND_PRESET_KEY)||"null"));}catch{return {...DEFAULT_SOUND,intervals:[...DEFAULT_SOUND.intervals]};}}
export function writeSoundProfile(p:Property[],v:SoundProfile){return setLoreFact(p,SOUND_PRESET_KEY,JSON.stringify(soundProfileSchema.parse(v)));}
export const SOUND_RATE=24000;
// Bounded additive approximation, deterministic original audio; no samples or provider calls.
export function renderInstrumentNote(profile:SoundProfile,hz:number,hold=.55){
 const p=soundProfileSchema.parse(profile);
 if(!Number.isFinite(hz)||hz<30||hz>3000||!Number.isFinite(hold)||hold<.1||hold>2)throw Error("Invalid preview note.");
 const length=Math.ceil((hold+p.release)*SOUND_RATE),out=new Float32Array(length);let phase=0,noise=271828183;
 const partials=Array.from({length:8},(_,i)=>i+1).filter(n=>n*hz< SOUND_RATE/2*.9);
 const envelope=(t:number)=>{const x=Math.min(t,hold),level=x<p.attack?x/p.attack:1-(1-p.sustain)*Math.min(1,(x-p.attack)/p.decay);return Math.max(0,level)*(t>hold?Math.max(0,1-(t-hold)/p.release):1);};
 for(let i=0;i<length;i++){
  const t=i/SOUND_RATE;phase+=2*Math.PI*hz*(1+p.vibrato*.012*Math.sin(2*Math.PI*5*t))/SOUND_RATE;
  let sample=0,total=0;
  for(const n of partials){const shape=p.wave==="sine"?(n===1?1:0):p.wave==="square"?(n%2?1/n:0):p.wave==="triangle"?(n%2?((n%4===1?1:-1)/(n*n)):0):1/n;const a=n===1?1:shape*(.15+.85*p.harmonics)*p.brightness**((n-1)/3);sample+=a*Math.sin(phase*n);total+=Math.abs(a);}
  noise=(Math.imul(noise,1664525)+1013904223)|0;const grit=noise/2147483648;
  const transient=Math.exp(-t*18)*(p.pluck*.13+p.strike*.12);
  const timbre=sample/Math.max(1,total)+p.depth*.16*Math.sin(phase/2)+p.resonance*.12*Math.sin(phase*2)*Math.exp(-t*2)+grit*(p.breath*.055+p.bow*.035+transient);
  out[i]=Math.tanh(timbre)*envelope(t)*.55;
 }return out;
}
export function renderInstrumentPhrase(profile:SoundProfile,frequencies:readonly number[]){
 if(!frequencies.length||frequencies.length>16)throw Error("Choose 1–16 notes.");
 return encodeSceneWav(frequencies.map(hz=>renderInstrumentNote(profile,hz)),SOUND_RATE,45);
}
