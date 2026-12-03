import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {soundRequestSchema,effectPayload,supportsSoundForge} from "@/lib/ek/sound-forge";
export const soundForgeAvailability=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async()=>({effects:Boolean(process.env.ELEVENLABS_API_KEY?.trim())}));
export const generateSoundEffect=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>soundRequestSchema.parse(input))
 .handler(async({data,context})=>{
 const db=context.supabase;
 const {data:allowed,error:denied}=await db.rpc("can_edit_project",{_project:data.projectId});
 if(denied||!allowed)return {ok:false as const,error:"Only world editors can generate sounds."};
 const {data:entry,error}=await db.from("lore_entries").select("id,type").eq("project_id",data.projectId).eq("id",data.entryId).maybeSingle();
 if(error||!entry||!supportsSoundForge(entry.type))return {ok:false as const,error:"Lore entry unavailable."};
 const key=process.env.ELEVENLABS_API_KEY?.trim();
 if(!key)return {ok:false as const,error:"Sound effects provider is not configured. No coins charged."};
 const payload=effectPayload(data.brief);
 const {charged}=await import("./coins.server");
 return charged(context.userId,"write",async()=>{
  try{
   const r=await fetch("https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128",{method:"POST",headers:{"xi-api-key":key,"Content-Type":"application/json","Accept":"audio/mpeg"},body:JSON.stringify(payload),signal:AbortSignal.timeout(55000)});
   if(!r.ok){await r.body?.cancel();return {ok:false as const,error:"Sound provider returned HTTP "+r.status+"."};}
   if(!r.body||!["audio/mpeg","audio/mp3","application/octet-stream"].includes((r.headers.get("content-type")??"").split(";")[0].trim().toLowerCase()))return {ok:false as const,error:"Unsupported sound output format."};
   const reader=r.body.getReader(),parts:Uint8Array[]=[];let size=0;
   while(true){const item=await reader.read();if(item.done)break;size+=item.value.length;if(size>1500000){await reader.cancel();return {ok:false as const,error:"Sound exceeds sample size limit."};}parts.push(item.value);}
   const audio=Buffer.concat(parts);
   if(audio.length<4||!(audio.subarray(0,3).toString()==="ID3"||(audio[0]===255&&(audio[1]!&224)===224)))return {ok:false as const,error:"No valid MP3 returned."};
   return {ok:true as const,audio:audio.toString("base64"),mime:"audio/mpeg" as const};
  }catch{return {ok:false as const,error:"Sound generation did not complete."};}
 });
});
