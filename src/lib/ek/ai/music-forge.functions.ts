import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {musicRequestSchema,MUSIC_MODEL} from "@/lib/ek/music-forge";
import {supportsSoundForge} from "@/lib/ek/sound-forge";
import {collectMusicEvent,MAX_MUSIC_BASE64} from "@/lib/ek/music-stream";
export const generateMusicClip=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>musicRequestSchema.parse(input)).handler(async({data,context})=>{
 const {supabase:db,userId}=context;
 const {data:edit,error:denied}=await db.rpc("can_edit_project",{_project:data.projectId});
 if(denied||!edit)return {ok:false as const,error:"Only world editors can generate music."};
 const {data:entry,error}=await db.from("lore_entries").select("id,type").eq("project_id",data.projectId).eq("id",data.entryId).maybeSingle();
 if(error||!entry||!supportsSoundForge(entry.type))return {ok:false as const,error:"Lore entry unavailable."};
 const key=process.env.OPENROUTER_API_KEY?.trim();
 if(!key)return {ok:false as const,error:"OpenRouter not configured."};
 const {charged}=await import("./coins.server");
 return charged(userId,"write",async()=>{
  let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
  try{
   const r=await fetch("https://openrouter.ai/api/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","HTTP-Referer":"https://calibreco.com.au","X-Title":"Calibre Spark"},body:JSON.stringify({model:MUSIC_MODEL,messages:[{role:"user",content:data.prompt}],modalities:["text","audio"],audio:{format:"mp3"},stream:true}),signal:AbortSignal.timeout(95000)});
   if(!r.ok||!r.body){await r.body?.cancel();return {ok:false as const,error:"Music provider returned HTTP "+r.status+". Try again later."};}
   reader=r.body.getReader();const decoder=new TextDecoder(),parts:string[]=[];let pending="",done=false,received=0;
   while(true){
    const item=await reader.read();if(item.done)break;
    received+=item.value.length;if(received>6000000)throw new Error("Music output exceeds the preview size limit.");
    pending+=decoder.decode(item.value,{stream:true});const lines=pending.split("\n");pending=lines.pop()??"";
    for(const line of lines){if(collectMusicEvent(line.trimEnd(),parts))done=true;}
   }
   pending+=decoder.decode();if(pending.trim()&&collectMusicEvent(pending.trimEnd(),parts))done=true;
   const base64=parts.join("");
   if(!done||!base64||base64.length>MAX_MUSIC_BASE64)throw new Error("Incomplete or oversized music preview.");
   const audio=Buffer.from(base64,"base64");
   if(audio.length<4||!(audio.subarray(0,3).toString()==="ID3"||(audio[0]===255&&(audio[1]!&224)===224)))throw new Error("Provider did not return a supported MP3 preview.");
   return {ok:true as const,audio:audio.toString("base64"),mime:"audio/mpeg" as const};
  }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Music preview failed."};}
  finally{await reader?.cancel().catch(()=>{});}
 });
});
