import {z} from "zod";
import {deliverySchema,directedVoice} from "@/lib/ek/audio-director";
import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {voiceSampleInput,readVoiceProfile,STATIC_VOICE_CATALOG} from "@/lib/ek/character-voice";

export const listCharacterSpeechModels=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async()=>{
 try{return {items:await (await import("./speech-catalog.server")).speechCatalog(),live:true};}
 catch{return {items:STATIC_VOICE_CATALOG,live:false};}
});
export const generateVoiceSample=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>voiceSampleInput.extend({delivery:deliverySchema.optional()}).parse(input))
 .handler(async({data,context})=>{
  const db=context.supabase;
  const {data:edit,error:denied}=await db.rpc("can_edit_project",{_project:data.projectId});
  if(denied||!edit)return {ok:false as const,error:"Only world editors can audition voices."};
  const {data:entry,error}=await db.from("lore_entries").select("id,type,properties").eq("project_id",data.projectId).eq("id",data.entryId).maybeSingle();
  if(error||!entry||!["character","ruler"].includes(entry.type))return {ok:false as const,error:"Character not found or access denied."};
  let profile=data.profile??readVoiceProfile(entry.properties);
  if(!profile)return {ok:false as const,error:"Save a voice in Voice Forge before listening to replies."};
  try{profile=directedVoice(profile,data.delivery);}catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Unsupported voice delivery."};}
  return (await import("./speech.server")).synthesizeSpeech(context.userId,profile,data.text);
 });
