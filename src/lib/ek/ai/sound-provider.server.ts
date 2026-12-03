import type {effectPayload} from "@/lib/ek/sound-forge";
import type {SpeechResult} from "./speech.server";
export type PreparedSound=ReturnType<typeof effectPayload>;
export async function executePreparedSound(payload:PreparedSound,key:string,send:typeof fetch=fetch):Promise<SpeechResult>{
 let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
 try{
  if(!key.trim())return {ok:false,error:"Sound effects provider is not configured."};
  const r=await send("https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128",{method:"POST",headers:{"xi-api-key":key,"Content-Type":"application/json","Accept":"audio/mpeg"},body:JSON.stringify(payload),signal:AbortSignal.timeout(55000)});
  if(!r.ok){await r.body?.cancel();return {ok:false,error:"Sound provider returned HTTP "+r.status+"."};}
  if(!r.body||!["audio/mpeg","audio/mp3","application/octet-stream"].includes((r.headers.get("content-type")??"").split(";")[0].trim().toLowerCase())){await r.body?.cancel();return {ok:false,error:"Unsupported sound output format."};}
  reader=r.body.getReader();const parts:Uint8Array[]=[];let size=0;
  while(true){const item=await reader.read();if(item.done)break;size+=item.value.length;if(size>1500000)return {ok:false,error:"Sound exceeds sample size limit."};parts.push(item.value);}
  const audio=Buffer.concat(parts);
  if(audio.length<4||!(audio.subarray(0,3).toString()==="ID3"||(audio[0]===255&&(audio[1]!&224)===224)))return {ok:false,error:"No valid MP3 returned."};
  return {ok:true,audio:audio.toString("base64"),mime:"audio/mpeg"};
 }catch{return {ok:false,error:"Sound generation did not complete."};}
 finally{await reader?.cancel().catch(()=>{});}
}
