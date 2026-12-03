import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {narrationRequest} from "@/lib/ek/narration";
import {directedVoice} from "@/lib/ek/audio-director";
import {readVoiceProfile} from "@/lib/ek/character-voice";
export const narratePassage=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((data:unknown)=>narrationRequest.parse(data))
 .handler(async({data,context})=>{
  const db=context.supabase;
  const {data:allowed,error:denied}=await db.rpc("can_edit_project",{_project:data.projectId});
  if(denied||!allowed)return {ok:false as const,error:"Only world editors can generate narration."};
  const {data:chapter,error}=await db.from("chapters").select("id").eq("project_id",data.projectId).eq("id",data.chapterId).maybeSingle();
  if(error||!chapter)return {ok:false as const,error:"Chapter unavailable."};
  let profile;
  if(data.speaker.kind==="narrator")profile=data.speaker.profile;
  else{
   const result=await db.from("lore_entries").select("type,properties").eq("project_id",data.projectId).eq("id",data.speaker.entryId).maybeSingle();
   if(result.error||!result.data||!["character","ruler"].includes(result.data.type))return {ok:false as const,error:"Character unavailable."};
   profile=readVoiceProfile(result.data.properties);
  }
  if(!profile)return {ok:false as const,error:"This character does not have a saved voice."};
  try{profile=directedVoice(profile,data.delivery);}catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Invalid delivery."};}
  return (await import("./speech.server")).synthesizeSpeech(context.userId,profile,data.text);
 });
