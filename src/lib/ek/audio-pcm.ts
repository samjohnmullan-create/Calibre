import {EXPORT_RATE,MAX_EXPORT_SECONDS} from "./scene-audio-export";
/** Bounded server-side PCM reader for the website's WAV exports.
 * MP3 and other codecs deliberately stay in the browser AudioContext workflow.
 * Parse chunk boundaries and sample counts before allocating float arrays. */
export function decodePcmWav(bytes:Uint8Array,rate=EXPORT_RATE){
 const invalid=()=>{throw Error("Use a complete 16-bit PCM WAV recording; decode MP3 or other codecs in Audio Studio.");};
 if(bytes.length<44||!Number.isInteger(rate)||rate<8000||rate>48000)return invalid();
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),ascii=(i:number,n:number)=>String.fromCharCode(...bytes.subarray(i,i+n));
 if(ascii(0,4)!=="RIFF"||ascii(8,4)!=="WAVE"||v.getUint32(4,true)+8!==bytes.length)return invalid();
 let format:{channels:number;rate:number;align:number}|undefined,data:{offset:number;length:number}|undefined;
 for(let p=12;p<bytes.length;){
  if(p+8>bytes.length)return invalid();
  const name=ascii(p,4),length=v.getUint32(p+4,true),offset=p+8,end=offset+length;
  if(end>bytes.length||end+(length%2)>bytes.length)return invalid();
  if(name==="fmt "){
   if(format||length<16||v.getUint16(offset,true)!==1||v.getUint16(offset+14,true)!==16)return invalid();
   const channels=v.getUint16(offset+2,true),sampleRate=v.getUint32(offset+4,true),align=v.getUint16(offset+12,true);
   if(channels<1||channels>8||sampleRate<8000||sampleRate>48000||align!==channels*2||v.getUint32(offset+8,true)!==sampleRate*align)return invalid();
   format={channels,rate:sampleRate,align};
  }else if(name==="data"){
   if(data)return invalid();data={offset,length};
  }
  p=end+(length%2);
 }
 if(!format||!data||!data.length||data.length%format.align)return invalid();
 const frames=data.length/format.align;
 if(frames>format.rate*MAX_EXPORT_SECONDS)throw Error("Recording exceeds the ten-minute mixing limit.");
 const outFrames=Math.max(1,Math.round(frames*rate/format.rate)),out=new Float32Array(outFrames);
 const sample=(frame:number)=>{let sum=0;for(let ch=0;ch<format!.channels;ch++)sum+=v.getInt16(data!.offset+frame*format!.align+ch*2,true)/32768;return sum/format!.channels;};
 for(let i=0;i<outFrames;i++){
  const x=Math.min(frames-1,i*format.rate/rate),a=Math.floor(x),b=Math.min(frames-1,a+1);
  out[i]=sample(a)*(1-(x-a))+sample(b)*(x-a);
 }
 return out;
}
export function joinPcmClips(clips:readonly Float32Array[],gapMs:number,rate=EXPORT_RATE){
 if(!clips.length||clips.length>60||!Number.isInteger(gapMs)||gapMs<0||gapMs>1000)throw Error("Choose valid clips and spacing.");
 const gap=Math.round(rate*gapMs/1000),length=clips.reduce((n,c)=>n+c.length,0)+gap*(clips.length-1);
 if(length<1||length>rate*MAX_EXPORT_SECONDS)throw Error("Assembled recording exceeds ten minutes.");
 const out=new Float32Array(length);let offset=0;
 for(const clip of clips){out.set(clip,offset);offset+=clip.length+gap;}
 return out;
}
