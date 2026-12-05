import {z} from "zod";
import {backgroundSceneRequest,chapterAudioPreviewRequest,chapterAudioQueueRequest} from "@/lib/ek/background-scene";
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

const audioScope=z.object({projectId:z.string().uuid()});
const audioJobScope=audioScope.extend({chapterId:z.string().uuid().optional(),entryId:z.string().uuid().optional(),id:z.string().uuid()}).strict().refine(v=>Boolean(v.chapterId)!==Boolean(v.entryId),"Choose exactly one audio scope.");
export const backgroundAudioAvailable=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async()=>{const a=await import("./durable-audio.server");const configured=Boolean(process.env.OPENROUTER_API_KEY?.trim());return {enabled:a.durableAudioEnabled()&&configured,scenes:a.durableSceneEnabled()&&configured};});
export const queueNarration=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>narrationRequest.extend({id:z.string().uuid()}).parse(input)).handler(async({data,context})=>{
 const adapter=await import("./durable-audio.server");
 if(!adapter.durableAudioEnabled()||!process.env.OPENROUTER_API_KEY?.trim())return {ok:false as const,error:"Background narration is not available."};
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

 const prepared=await (await import("./speech.server")).prepareSpeech(profile,data.text);
 if(!prepared.ok)return prepared;
 return adapter.startAudioJob({owner:context.userId,projectId:data.projectId,chapterId:data.chapterId,id:data.id},prepared.payload, data.speaker.kind==="narrator"?"Narrator · "+profile.voice:"Character narration");
});
export const listBackgroundAudio=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(audioScope).handler(async({data,context})=>{
 const allowed=await context.supabase.rpc("can_edit_project",{_project:data.projectId});if(allowed.error)throw new Error("Audio activity unavailable.");if(!allowed.data)return [];
 return (await import("./durable-audio.server")).listAudioJobs(context.userId,data.projectId);
});
export const getBackgroundAudio=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(audioJobScope).handler(async({data,context})=>{
 const allowed=await context.supabase.rpc("can_edit_project",{_project:data.projectId});if(allowed.error||!allowed.data)return {ok:false as const,error:"Audio unavailable."};
 return (await import("./durable-audio.server")).readAudioJob({owner:context.userId,...data});
});

export const queueBackgroundScene=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>backgroundSceneRequest.parse(input)).handler(async({data,context})=>{
 const adapter=await import("./durable-audio.server");
 if(!adapter.durableSceneEnabled()||!process.env.OPENROUTER_API_KEY?.trim())return {ok:false as const,error:"Background scenes are unavailable."};
 const db=context.supabase,allowed=await db.rpc("can_edit_project",{_project:data.projectId});
 if(allowed.error||!allowed.data)return {ok:false as const,error:"Only world editors can queue scenes."};
 const chapter=await db.from("chapters").select("id").eq("project_id",data.projectId).eq("id",data.chapterId).maybeSingle();
 if(chapter.error||!chapter.data)return {ok:false as const,error:"Chapter unavailable."};
 const {prepareSpeech}=await import("./speech.server");
 const prepared: {speaker:string;payload:import("./speech.server").PreparedSpeech}[]=[];
 for(const part of data.parts){
  let profile,name="Narrator";
  if(part.speaker.kind==="narrator")profile=part.speaker.profile;
  else{
   const entry=await db.from("lore_entries").select("name,type,properties").eq("project_id",data.projectId).eq("id",part.speaker.entryId).maybeSingle();
   if(entry.error||!entry.data||!["character","ruler"].includes(entry.data.type))return {ok:false as const,error:"A character is unavailable."};
   profile=readVoiceProfile(entry.data.properties);name=entry.data.name;
  }
  if(!profile)return {ok:false as const,error:"A character has no saved voice."};
  try{profile=directedVoice(profile,part.delivery);}catch{return {ok:false as const,error:"A scene delivery is unavailable."};}
  const p=await prepareSpeech(profile,part.text);if(!p.ok)return p;
  prepared.push({speaker:name.slice(0,60),payload:p.payload});
 }
 return adapter.startAudioScene({owner:context.userId,projectId:data.projectId,chapterId:data.chapterId,sceneId:data.sceneId,label:data.label},prepared);
});

export const getBackgroundAudioLink=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(audioJobScope).handler(async({data,context})=>{
 const allowed=await context.supabase.rpc("can_edit_project",{_project:data.projectId});if(allowed.error||!allowed.data)return {ok:false as const,error:"Audio unavailable."};
 return (await import("./durable-audio.server")).signAudioJob({owner:context.userId,...data});
});

export const chapterAudioAvailable=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async()=>({enabled:process.env.CALIBRE_CHAPTER_AUDIO==="1"&&Boolean(process.env.OPENROUTER_API_KEY?.trim())&&(await import("./durable-audio.server")).durableSceneEnabled()}));
export const prepareChapterAudio=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(chapterAudioPreviewRequest).handler(async({data,context})=>{
 if(process.env.CALIBRE_CHAPTER_AUDIO!=="1"||!process.env.OPENROUTER_API_KEY?.trim()||!(await import("./durable-audio.server")).durableSceneEnabled())return {ok:false as const,error:"Chapter narration is not enabled."};
 const db=context.supabase,allowed=await db.rpc("can_edit_project",{_project:data.projectId});
 if(allowed.error||!allowed.data)return {ok:false as const,error:"Only world editors can prepare narration."};
 const ch=await db.from("chapters").select("id,title,content_text").eq("id",data.chapterId).eq("project_id",data.projectId).maybeSingle();
 if(ch.error||!ch.data)return {ok:false as const,error:"Chapter unavailable."};
 let profile;
 if(data.speaker.kind==="narrator")profile=data.speaker.profile;
 else{const e=await db.from("lore_entries").select("type,properties").eq("project_id",data.projectId).eq("id",data.speaker.entryId).maybeSingle();if(e.error||!e.data||!["character","ruler"].includes(e.data.type))return {ok:false as const,error:"Character unavailable."};profile=readVoiceProfile(e.data.properties);}
 if(!profile)return {ok:false as const,error:"Saved voice unavailable."};
 try{const result=(await import("./chapter-audio.server")).chapterAudioManifest(ch.data.content_text??"",profile,data.speaker);return {ok:true as const,title:ch.data.title,...result};}catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not prepare chapter."};}
});
export const queueChapterAudio=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(chapterAudioQueueRequest).handler(async({data,context})=>{
 const adapter=await import("./durable-audio.server");
 if(process.env.CALIBRE_CHAPTER_AUDIO!=="1"||!adapter.durableSceneEnabled()||!process.env.OPENROUTER_API_KEY?.trim())return {ok:false as const,error:"Chapter narration unavailable."};
 const db=context.supabase,allowed=await db.rpc("can_edit_project",{_project:data.projectId});
 if(allowed.error||!allowed.data)return {ok:false as const,error:"Only world editors can generate narration."};
 const ch=await db.from("chapters").select("id,title,content_text").eq("id",data.chapterId).eq("project_id",data.projectId).maybeSingle();
 if(ch.error||!ch.data)return {ok:false as const,error:"Chapter unavailable."};
 let profile,name="Narrator";
 if(data.speaker.kind==="narrator")profile=data.speaker.profile;
 else{const e=await db.from("lore_entries").select("type,name,properties").eq("project_id",data.projectId).eq("id",data.speaker.entryId).maybeSingle();if(e.error||!e.data||!["character","ruler"].includes(e.data.type))return {ok:false as const,error:"Character unavailable."};profile=readVoiceProfile(e.data.properties);name=e.data.name;}
 if(!profile)return {ok:false as const,error:"Saved voice unavailable."};
 let manifest;
 try{manifest=(await import("./chapter-audio.server")).chapterAudioManifest(ch.data.content_text??"",profile,data.speaker);}catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Chapter unavailable."};}
 if(manifest.snapshot!==data.snapshot)return {ok:false as const,error:"Chapter or voice changed. Review the chapter again before submitting."};
 const {prepareSpeech}=await import("./speech.server");
 const parts:{speaker:string;payload:import("./speech.server").PreparedSpeech}[]=[];
 for(const text of manifest.parts){const p=await prepareSpeech(profile,text);if(!p.ok)return p;parts.push({speaker:name.slice(0,60),payload:p.payload});}
 return adapter.startAudioScene({owner:context.userId,projectId:data.projectId,chapterId:data.chapterId,sceneId:data.sceneId,label:("Chapter: "+ch.data.title).slice(0,60),chapterBatch:true},parts);
});
