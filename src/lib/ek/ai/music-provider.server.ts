import {MUSIC_MODEL,MUSIC_PRO_MODEL} from "@/lib/ek/music-forge";
import {collectMusicEvent,MAX_MUSIC_BASE64,musicBase64Groups} from "@/lib/ek/music-stream";
import type {SpeechResult} from "./speech.server";
export type PreparedMusic={prompt:string;model?:typeof MUSIC_MODEL|typeof MUSIC_PRO_MODEL};
export const PRO_MUSIC_RESULT_LIMIT=12000000;
export async function executePreparedMusic(payload:PreparedMusic,key:string,send:typeof fetch=fetch):Promise<SpeechResult>{
 let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
 try{
  if(!key.trim())return {ok:false,error:"OpenRouter not configured."};
  const model=payload.model??MUSIC_MODEL;
  if(model!==MUSIC_MODEL&&model!==MUSIC_PRO_MODEL)return {ok:false,error:"Unsupported music model."};
  const full=model===MUSIC_PRO_MODEL;
  const limit=full?Math.ceil(PRO_MUSIC_RESULT_LIMIT*4/3):MAX_MUSIC_BASE64;
  const r=await send("https://openrouter.ai/api/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","HTTP-Referer":"https://calibreco.com.au","X-Title":"Calibre Spark"},body:JSON.stringify({model,messages:[{role:"user",content:payload.prompt}],modalities:["text","audio"],audio:{format:"mp3"},stream:true}),signal:AbortSignal.timeout(full?180000:95000)});
  if(!r.ok||!r.body){await r.body?.cancel();return {ok:false,error:"Music provider returned HTTP "+r.status+". Try again later."};}
  reader=r.body.getReader();const decoder=new TextDecoder(),parts:string[]=[];let pending="",done=false,received=0;
  function line(value:string){if(done){if(value.trim()&&value.startsWith("data:"))throw new Error("Unexpected data after stream completion.");return;}if(collectMusicEvent(value.trimEnd(),parts))done=true;}
  while(true){
   const item=await reader.read();if(item.done)break;
   received+=item.value.length;if(received>(full?22000000:6000000))throw new Error("Music output exceeds the preview size limit.");
   pending+=decoder.decode(item.value,{stream:true});const lines=pending.split("\n");pending=lines.pop()??"";
   for(const value of lines)line(value);
  }
  pending+=decoder.decode();if(pending.trim())line(pending);
  if(!done||!parts.length)throw new Error("Incomplete music preview.");
  const chunks=musicBase64Groups(parts,limit).map(g=>{
   const bytes=Buffer.from(g,"base64");
   if(bytes.toString("base64").replace(/=+$/,"")!==g.replace(/=+$/,""))throw new Error("Invalid music base64.");
   return bytes;
  });
  const audio=Buffer.concat(chunks);
  if(audio.length>(full?PRO_MUSIC_RESULT_LIMIT:Math.floor(MAX_MUSIC_BASE64*3/4)))throw new Error("Music output exceeds the preview size limit.");
  if(audio.length<4||!(audio.subarray(0,3).toString()==="ID3"||(audio[0]===255&&(audio[1]!&224)===224)))throw new Error("Provider did not return a supported MP3 preview.");
  return {ok:true,audio:audio.toString("base64"),mime:"audio/mpeg"};
 }catch(e){return {ok:false,error:e instanceof Error?e.message:"Music preview failed."};}
 finally{await reader?.cancel().catch(()=>{});}
}
