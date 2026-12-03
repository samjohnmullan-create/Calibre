import {z} from "zod";
import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {MUSIC_PRO_MODEL,supportsMusicForge} from "@/lib/ek/music-forge";
import {soundBriefSchema,effectPayload,supportsSoundForge} from "@/lib/ek/sound-forge";
const schema=z.object({projectId:z.string().uuid(),entryId:z.string().uuid(),id:z.string().uuid(),request:z.discriminatedUnion("kind",[
 z.object({kind:z.literal("sound"),brief:soundBriefSchema}).strict(),
 z.object({kind:z.literal("music"),prompt:z.string().trim().min(1).max(1600)}).strict(),
 z.object({kind:z.literal("music-pro"),prompt:z.string().trim().min(1).max(6000)}).strict()
])}).strict();
export const loreAudioAvailability=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async()=>{
 const adapter=await import("./durable-audio.server"),enabled=adapter.durableLoreAudioEnabled();
 return {sound:enabled&&Boolean(process.env.ELEVENLABS_API_KEY?.trim()),music:enabled&&Boolean(process.env.OPENROUTER_API_KEY?.trim()),"music-pro":adapter.durableMusicProEnabled()&&Boolean(process.env.OPENROUTER_API_KEY?.trim())};
});
export const queueLoreAudio=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(schema).handler(async({data,context})=>{
 const adapter=await import("./durable-audio.server");
 if(!adapter.durableLoreAudioEnabled())return {ok:false as const,error:"Background audio is unavailable."};
 const db=context.supabase,allowed=await db.rpc("can_edit_project",{_project:data.projectId});
 if(allowed.error||!allowed.data)return {ok:false as const,error:"Only world editors can generate audio."};
 const entry=await db.from("lore_entries").select("id,type,name").eq("project_id",data.projectId).eq("id",data.entryId).maybeSingle();
 if(entry.error||!entry.data||!(data.request.kind==="sound"?supportsSoundForge(entry.data.type):supportsMusicForge(entry.data.type)))return {ok:false as const,error:"Lore entry unavailable."};
 const scope={owner:context.userId,projectId:data.projectId,entryId:data.entryId,id:data.id};
 if(data.request.kind==="music-pro"){
  if(!adapter.durableMusicProEnabled()||!process.env.OPENROUTER_API_KEY?.trim())return {ok:false as const,error:"Full-song generation is not enabled."};
  return adapter.startAudioJob(scope,{prompt:data.request.prompt,model:MUSIC_PRO_MODEL},entry.data.name+" · full song","music-pro");
 }
 if(data.request.kind==="music"){
  if(!process.env.OPENROUTER_API_KEY?.trim())return {ok:false as const,error:"Music provider not configured."};
  return adapter.startAudioJob(scope,{prompt:data.request.prompt},entry.data.name+" · music","music");
 }
 if(!process.env.ELEVENLABS_API_KEY?.trim())return {ok:false as const,error:"Sound provider not configured."};
 let payload;try{payload=effectPayload(data.request.brief);}catch{return {ok:false as const,error:"A reviewed sound prompt is required."};}
 return adapter.startAudioJob(scope,payload,entry.data.name+" · "+data.request.brief.kind,data.request.brief.kind==="ambience"?"ambience":"effects");
});
