/** Local mono PCM export. No provider requests or storage uploads. */
export const MAX_EXPORT_SECONDS=600;
export const MAX_EXPORT_BYTES=64*1024*1024;
export const MAX_EXPORT_CLIPS=120;
export const EXPORT_RATE=24000;
export function encodeSceneWav(clips:readonly Float32Array[],rate:number,gapMs:number){
 if(!Number.isInteger(rate)||rate<8000||rate>48000||!Number.isInteger(gapMs)||gapMs<0||gapMs>1000||!clips.length||clips.length>MAX_EXPORT_CLIPS)throw new Error("Invalid audio export settings.");
 const gap=Math.round(rate*gapMs/1000);
 const frames=clips.reduce((total,clip)=>total+clip.length,0)+gap*(clips.length-1);
 if(!frames||frames>rate*MAX_EXPORT_SECONDS||44+frames*2>MAX_EXPORT_BYTES)throw new Error("This scene exceeds the local export limit.");
 const buffer=new ArrayBuffer(44+frames*2),view=new DataView(buffer);
 function ascii(offset:number,text:string){for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i));}
 ascii(0,"RIFF");view.setUint32(4,36+frames*2,true);ascii(8,"WAVE");ascii(12,"fmt ");
 view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);
 view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
 ascii(36,"data");view.setUint32(40,frames*2,true);
 let index=0;
 clips.forEach((clip,i)=>{if(i)index+=gap;for(const value of clip){const x=Number.isFinite(value)?Math.max(-1,Math.min(1,value)):0;view.setInt16(44+index++*2,Math.round(x*(x<0?32768:32767)),true);}});
 return buffer;
}
export function monoSamples(channels:readonly Float32Array[]){
 if(!channels.length||channels.length>8||channels.some(c=>c.length!==channels[0]!.length))throw new Error("Unsupported audio channels.");
 const out=new Float32Array(channels[0]!.length);
 for(const channel of channels)for(let i=0;i<out.length;i++)out[i]+=channel[i]!/channels.length;
 return out;
}
