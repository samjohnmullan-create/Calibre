import {MAX_EXPORT_SECONDS} from "./scene-audio-export";
export const MAX_MIX_LAYERS=3;
export const MAX_LAYER_BYTES=15*1024*1024;
export type MixRole="ambience"|"effects"|"music";
export type MixLayer={samples:Float32Array;volume:number;startSeconds:number;loop:boolean};
export function mixScene(voice:Float32Array,layers:readonly MixLayer[],rate:number,voiceVolume=1){
 if(!Number.isInteger(rate)||rate<8000||rate>48000||!voice.length||voice.length>rate*MAX_EXPORT_SECONDS||layers.length>MAX_MIX_LAYERS||!Number.isFinite(voiceVolume)||voiceVolume<0||voiceVolume>1)throw new Error("Invalid mix settings.");
 const result=new Float32Array(voice.length);
 for(let i=0;i<voice.length;i++)result[i]=Number.isFinite(voice[i])?voice[i]!*voiceVolume:0;
 for(const layer of layers){
  if(!layer.samples.length||layer.samples.length>rate*MAX_EXPORT_SECONDS||!Number.isFinite(layer.volume)||layer.volume<0||layer.volume>1||!Number.isFinite(layer.startSeconds)||layer.startSeconds<0||layer.startSeconds>MAX_EXPORT_SECONDS)throw new Error("Invalid audio layer.");
  const start=Math.round(layer.startSeconds*rate),end=layer.loop?result.length:Math.min(result.length,start+layer.samples.length);
  for(let i=start;i<end;i++){const v=layer.samples[(i-start)%layer.samples.length]!;if(Number.isFinite(v))result[i]+=v*layer.volume;}
 }
 let peak=0;for(const x of result)peak=Math.max(peak,Math.abs(x));
 const scale=peak>0.98?0.98/peak:1;
 if(scale!==1)for(let i=0;i<result.length;i++)result[i]*=scale;
 return {samples:result,peakReduction:scale};
}

/** Standalone soundscape has an explicit duration instead of a narration track. */
export function mixSoundscape(layers:readonly MixLayer[],rate:number,durationSeconds:number){
 if(!Number.isInteger(rate)||rate<8000||rate>48000||!Number.isInteger(durationSeconds)||durationSeconds<1||durationSeconds>MAX_EXPORT_SECONDS||!layers.length)throw new Error("Choose a valid soundscape duration and at least one layer.");
 return mixScene(new Float32Array(rate*durationSeconds),layers,rate,0);
}
