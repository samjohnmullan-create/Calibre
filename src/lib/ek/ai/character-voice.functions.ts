import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {voiceSampleInput,speechRequest,readVoiceProfile,STATIC_VOICE_CATALOG} from "@/lib/ek/character-voice";

export const listCharacterSpeechModels=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async()=>{
 try{return {items:await (await import("./speech-catalog.server")).speechCatalog(),live:true};}
 catch{return {items:STATIC_VOICE_CATALOG,live:false};}
});
export const generateVoiceSample=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>voiceSampleInput.parse(input))
 .handler(async({data,context})=>{
  const db=context.supabase;
  const {data:edit,error:denied}=await db.rpc("can_edit_project",{_project:data.projectId});
  if(denied||!edit)return {ok:false as const,error:"Only world editors can audition voices."};
  const {data:entry,error}=await db.from("lore_entries").select("id,type,properties").eq("project_id",data.projectId).eq("id",data.entryId).maybeSingle();
  if(error||!entry||!["character","ruler"].includes(entry.type))return {ok:false as const,error:"Character not found or access denied."};
  const key=process.env.OPENROUTER_API_KEY?.trim();
  if(!key)return {ok:false as const,error:"OpenRouter speech is not configured. No coins charged."};
  const profile=data.profile??readVoiceProfile(entry.properties);
  if(!profile)return {ok:false as const,error:"Save a voice in Voice Forge before listening to replies."};
  try{if(!await (await import("./speech-catalog.server")).validateCatalogVoice(profile))return {ok:false as const,error:"This voice is not currently published for the selected model."};}catch{return {ok:false as const,error:"Speech catalog unavailable. Try an existing voice."};}
  let payload:ReturnType<typeof speechRequest>;
  try{payload=speechRequest(profile,data.text);}catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Invalid speech settings."};}
  const {charged}=await import("./coins.server");
  return charged(context.userId,"write",async()=>{
   try{
    const r=await fetch("https://openrouter.ai/api/v1/audio/speech",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","HTTP-Referer":"https://calibreco.com.au","X-Title":"Calibre Spark"},body:JSON.stringify(payload),signal:AbortSignal.timeout(55000)});
    if(!r.ok){await r.body?.cancel();return {ok:false as const,error:"Speech provider declined the sample (HTTP "+r.status+"). Try another voice or model."};}
    const mime=(r.headers.get("content-type")??"").split(";")[0].trim().toLowerCase();
    if(!["audio/mpeg","audio/mp3","application/octet-stream"].includes(mime)||!r.body)return {ok:false as const,error:"Speech provider returned an unsupported audio format."};
    const reader=r.body.getReader(),parts:Uint8Array[]=[];let size=0;
    while(true){const item=await reader.read();if(item.done)break;size+=item.value.length;if(size>1500000){await reader.cancel();return {ok:false as const,error:"Voice sample exceeded the audition size limit."};}parts.push(item.value);}
    const audio=Buffer.concat(parts);
    if(audio.length<4||!(audio.subarray(0,3).toString()==="ID3"||(audio[0]===255&&(audio[1]!&224)===224)))return {ok:false as const,error:"Speech provider did not return a valid MP3 sample."};
    return {ok:true as const,audio:audio.toString("base64"),mime:"audio/mpeg" as const};
   }catch{return {ok:false as const,error:"Voice audition could not finish. Please try again."};}
  });
 });
