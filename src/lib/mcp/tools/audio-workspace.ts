import {z} from "zod";
import {defineAppTool,openOwnedWorld} from "../access";
import {fail,reply,READ,worldIdArg,type Db} from "../common";
import {recordId,expectedVersion,checkVersion,EDIT,WRITE} from "../world-write";
import {musicBriefSchema,songPlanSchema,writeMusicBrief,writeSongPlan,supportsMusicForge,MUSIC_PRO_MODEL} from "@/lib/ek/music-forge";
import {soundBriefSchema,writeSoundBrief,supportsSoundForge,effectPayload} from "@/lib/ek/sound-forge";
import {culturalMusicSchema,readCulturalMusic,writeCulturalMusic} from "@/lib/ek/cultural-music";
import {INSTRUMENT_FIELDS} from "@/lib/ek/instrument-forge";
import {setLoreFact} from "@/lib/ek/visual-lore";
import {narrationRequest} from "@/lib/ek/narration";
import {directedVoice} from "@/lib/ek/audio-director";
import {readVoiceProfile,STATIC_VOICE_CATALOG} from "@/lib/ek/character-voice";
import {WORLD_AUDIO_BUCKET,WORLD_AUDIO_LIMIT,AUDIO_ROLES,worldAudioFolder,worldAudioName,worldAudioPath,parseWorldAudioName,findWorldAudio} from "@/lib/ek/world-audio";
import type {Property} from "@/lib/ek/api";
import type {Json} from "@/integrations/supabase/types";

const enabled=({appContext}:{appContext:{canWriteLore:boolean}})=>appContext.canWriteLore;
const paidEnabled=()=>process.env.CALIBRE_MCP_PAID_AUDIO==="true";
const paid={readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true} as const;
const approval=z.literal("one_audio_job").describe("Set only after explicit user approval of one paid audio job. Reuse the request UUID to inspect its status, never automatically retry.");
const target={project_id:worldIdArg,entry_id:recordId,expected_updated_at:expectedVersion};
type Target={project_id:string;entry_id:string;expected_updated_at:string};
function props(value:Json):Property[]{
  if(!Array.isArray(value)||!value.every(p=>p!==null&&typeof p==="object"&&!Array.isArray(p)&&typeof p.key==="string"&&typeof p.value==="string"))fail("Unsupported lore properties; review the entry in Forge & Ink.");
  return value as unknown as Property[];
}
async function entry(db:Db,projectId:string,id:string){
  const {data,error}=await db.from("lore_entries").select("id,name,type,properties,is_secret,updated_at").eq("project_id",projectId).eq("id",id).maybeSingle();
  if(error||!data)fail("Lore entry unavailable in this world.");
  return data;
}
async function linked(db:Db,projectId:string,id:string,types:readonly string[]){
  const row=await entry(db,projectId,id);
  if(row.is_secret||!types.includes(row.type))fail("Referenced audio lore must be visible and of the correct type.");
  return row;
}
async function save(db:Db,args:Target,properties:Property[]){
  const {data,error}=await db.from("lore_entries").update({properties}).eq("project_id",args.project_id).eq("id",args.entry_id).eq("updated_at",args.expected_updated_at).select("id,name,type,updated_at").maybeSingle();
  if(error||!data)fail("Entry changed or could not be saved.");
  return reply({entry:data});
}
async function instruments(db:Db,projectId:string,ids:string[]){
  if(new Set(ids).size!==ids.length)fail("Choose distinct instruments.");
  for(const id of ids)await linked(db,projectId,id,["instrument"]);
}
async function canEdit(db:Db,projectId:string){
  const {data,error}=await db.rpc("can_edit_project",{_project:projectId});
  if(error||!data)fail("World editing permission required.");
}
function paidApproval(value:unknown){if(!paidEnabled())fail("Paid MCP audio is disabled.");if(value!=="one_audio_job")fail("Explicit approval for one audio job is required.");}
const briefSchema=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("music"),brief:musicBriefSchema}).strict(),
  z.object({kind:z.literal("song"),plan:songPlanSchema}).strict(),
  z.object({kind:z.literal("sound"),brief:soundBriefSchema}).strict()
]);
export const saveAudioBrief=defineAppTool({
  name:"save_audio_brief",title:"Edit music, song or sound brief",description:"Owner administrator only. Save a Music Forge brief, original song plan or Sound Forge brief on an existing compatible lore entry. Validate all linked instruments; no generation or spending.",
  enabled,annotations:EDIT,inputSchema:{...target,design:briefSchema},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await entry(db,args.project_id,args.entry_id);
    checkVersion(old.updated_at,args.expected_updated_at);
    const p=props(old.properties),d=args.design;
    if(d.kind==="sound"){
      if(!supportsSoundForge(old.type))fail("Sound Forge is not available for this lore type.");
      return save(db,args,writeSoundBrief(p,d.brief));
    }
    if(!supportsMusicForge(old.type))fail("Music Forge is not available for this lore type.");
    if(d.kind==="music"){await instruments(db,args.project_id,d.brief.instrumentIds);return save(db,args,writeMusicBrief(p,d.brief));}
    return save(db,args,writeSongPlan(p,d.plan));
  }
});
const instrumentField=z.string().refine(k=>INSTRUMENT_FIELDS.some(f=>f.key===k),"Choose an existing Instrument Forge field.");
export const saveInstrument=defineAppTool({
  name:"set_instrument_design_field",title:"Edit a fictional instrument",description:"Owner administrator only. Edit one existing instrument design field such as materials, mechanism, tuning, timbre or playing technique. Preserves all other lore. Empty value clears the selected field.",
  enabled,annotations:EDIT,inputSchema:{...target,field:instrumentField,value:z.string().max(4000)},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await entry(db,args.project_id,args.entry_id);
    checkVersion(old.updated_at,args.expected_updated_at);
    if(old.type!=="instrument")fail("Choose a fictional instrument.");
    return save(db,args,setLoreFact(props(old.properties),args.field,args.value));
  }
});
export const saveCulturalDesign=defineAppTool({
  name:"save_cultural_music_design",title:"Create or edit ensemble or musical tradition",description:"Owner administrator only. Save a musical ensemble or tradition as lore, linking existing instruments and a culture. Use a fresh UUID and null timestamp for creation; update only an existing matching musical design. Preserves unrelated lore.",
  enabled,annotations:EDIT,inputSchema:{project_id:worldIdArg,entry_id:recordId,expected_updated_at:expectedVersion.nullable(),name:z.string().trim().min(1).max(200),summary:z.string().max(4000),design:culturalMusicSchema},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);
    const {data:old,error}=await db.from("lore_entries").select("id,type,properties,updated_at").eq("project_id",args.project_id).eq("id",args.entry_id).maybeSingle();
    if(error)fail("Could not check musical lore.");
    if(args.expected_updated_at===null&&old)fail("Entry already exists. Read its current version.");
    if(args.expected_updated_at!==null){
      if(!old)fail("Musical lore is unavailable.");
      checkVersion(old.updated_at,args.expected_updated_at);
      if(old.type!=="lore"||readCulturalMusic(old.properties)?.kind!==args.design.kind)fail("This is not an existing musical design of the same kind.");
    }
    if(args.design.cultureId)await linked(db,args.project_id,args.design.cultureId,["civilisation","kingdom","region","settlement","faction","religion"]);
    await instruments(db,args.project_id,args.design.instruments.map(i=>i.id));
    const properties=writeCulturalMusic(old?props(old.properties):[],args.design);
    const fields={name:args.name,summary:args.summary,properties};
    if(args.expected_updated_at===null){
      const {data,error}=await db.from("lore_entries").insert({...fields,project_id:args.project_id,id:args.entry_id,type:"lore",created_by:ctx.getUserId()}).select("id,name,type,updated_at").single();
      if(error||!data)fail("Could not create musical lore.");
      return reply({entry:data});
    }
    const {data,error:writeError}=await db.from("lore_entries").update(fields).eq("project_id",args.project_id).eq("id",args.entry_id).eq("updated_at",args.expected_updated_at).select("id,name,type,updated_at").maybeSingle();
    if(writeError||!data)fail("Musical lore changed or could not be saved.");
    return reply({entry:data});
  }
});
export const getAudioCapabilities=defineAppTool({
  name:"get_audio_capabilities",title:"Check Audio Studio availability",description:"Owner administrator only. Discover configured speech models and voices, private audio library and background generation feature availability. No provider generation, no credentials or signed links.",
  enabled,annotations:READ,inputSchema:{project_id:worldIdArg},
  handler:async({project_id},ctx)=>{
    await openOwnedWorld(ctx,project_id);
    const a=await import("@/lib/ek/ai/durable-audio.server");
    let catalog=STATIC_VOICE_CATALOG,live=false;
    try{catalog=await (await import("@/lib/ek/ai/speech-catalog.server")).speechCatalog();live=true;}catch{/* fallback */}
    const music=Boolean(process.env.OPENROUTER_API_KEY?.trim()),sound=Boolean(process.env.ELEVENLABS_API_KEY?.trim());
    return reply({paid_mcp_audio_enabled:paidEnabled(),library_enabled:process.env.WORLD_AUDIO_ENABLED==="true",background_narration:a.durableAudioEnabled()&&music,background_scenes:a.durableSceneEnabled()&&music,full_chapter_narration:a.durableSceneEnabled()&&music&&process.env.CALIBRE_CHAPTER_AUDIO==="1",private_pcm_mixing:process.env.WORLD_AUDIO_ENABLED==="true",reviewed_audiobook_plans:process.env.WORLD_AUDIO_ENABLED==="true",background_music:a.durableLoreAudioEnabled()&&music,background_sound:a.durableLoreAudioEnabled()&&sound,full_song:a.durableMusicProEnabled()&&music,voice_catalog_live:live,voices:catalog.map(m=>({id:m.id,label:m.label,voices:m.voices}))});
  }
});
export const listAudioJobs=defineAppTool({
  name:"list_audio_jobs",title:"Inspect background Audio Studio jobs",description:"Owner administrator only. List your own narration, music and sound jobs for this world, with completion and scene grouping. Never returns private storage paths or provider credentials.",
  enabled,annotations:READ,inputSchema:{project_id:worldIdArg},
  handler:async({project_id},ctx)=>{
    const db=await openOwnedWorld(ctx,project_id);await canEdit(db,project_id);
    const owner=ctx.getUserId();if(!owner)fail("Sign in first.");
    const a=await import("@/lib/ek/ai/durable-audio.server");
    const jobs=await a.listAudioJobs(owner,project_id);
    return reply({enabled:a.durableAudioEnabled(),jobs:jobs.map(j=>({id:j.id,chapter_id:j.chapterId,entry_id:j.entryId??null,kind:j.audioKind??"speech",label:j.label,status:j.status,created_at:j.createdAt,scene_id:j.sceneId??null,position:j.scenePosition??null,total:j.sceneTotal??null,error:j.status==="failed"?"Generation failed. Review Audio Studio before retrying.":null}))});
  }
});
const audioRequest=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("sound"),brief:soundBriefSchema}).strict(),
  z.object({kind:z.literal("music"),prompt:z.string().trim().min(1).max(1600)}).strict(),
  z.object({kind:z.literal("music-pro"),prompt:z.string().trim().min(1).max(6000)}).strict()
]);
export const queueLoreRecording=defineAppTool({
  name:"queue_lore_audio",title:"Queue approved original music or sound",description:"Paid. Owner administrator only. Submit one explicitly approved reviewed original music, full-song or sound-effect request into the existing durable Audio Studio queue. Reuse a stable request UUID, never automatically retry. Requires server audio rollout flags and coin accounting.",
  enabled:({appContext})=>appContext.canWriteLore&&paidEnabled(),annotations:paid,inputSchema:{...target,job_id:recordId,request:audioRequest,approval},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);paidApproval(args.approval);await canEdit(db,args.project_id);
    const old=await entry(db,args.project_id,args.entry_id);checkVersion(old.updated_at,args.expected_updated_at);
    const a=await import("@/lib/ek/ai/durable-audio.server");
    if(!a.durableLoreAudioEnabled())fail("Background lore audio is not enabled.");
    const owner=ctx.getUserId();if(!owner)fail("Sign in first.");
    const scope={owner,projectId:args.project_id,entryId:args.entry_id,id:args.job_id},r=args.request;
    if(r.kind==="sound"){
      if(!supportsSoundForge(old.type)||!process.env.ELEVENLABS_API_KEY?.trim())fail("Sound generation is unavailable for this entry.");
      const result=await a.startAudioJob(scope,effectPayload(r.brief),old.name+" · "+r.brief.kind,r.brief.kind==="ambience"?"ambience":"effects");
      if(!result.ok)fail(result.error);return reply({id:result.id,accepted:true});
    }
    if(!supportsMusicForge(old.type)||!process.env.OPENROUTER_API_KEY?.trim())fail("Music generation is unavailable for this entry.");
    if(r.kind==="music-pro"&&!a.durableMusicProEnabled())fail("Full-song generation is not enabled.");
    const result=await a.startAudioJob(scope,{prompt:r.prompt,...(r.kind==="music-pro"?{model:MUSIC_PRO_MODEL}:{})},old.name+" · "+r.kind,r.kind);
    if(!result.ok)fail(result.error);return reply({id:result.id,accepted:true});
  }
});
export const queueNarration=defineAppTool({
  name:"queue_chapter_narration_segment",title:"Queue one approved narration segment",description:"Paid. Owner administrator only. Queue up to 300 characters of explicitly approved speech for a chapter using a saved character voice or an explicitly chosen narrator. Preserves existing manuscript and uses durable coin accounting. No automatic retries.",
  enabled:({appContext})=>appContext.canWriteLore&&paidEnabled(),annotations:paid,inputSchema:{project_id:worldIdArg,chapter_id:recordId,expected_updated_at:expectedVersion,job_id:recordId,text:narrationRequest.shape.text,speaker:narrationRequest.shape.speaker,delivery:narrationRequest.shape.delivery,approval},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);paidApproval(args.approval);await canEdit(db,args.project_id);
    const {data:chapter,error}=await db.from("chapters").select("id,updated_at").eq("project_id",args.project_id).eq("id",args.chapter_id).maybeSingle();
    if(error||!chapter)fail("Chapter unavailable.");checkVersion(chapter.updated_at,args.expected_updated_at);
    const a=await import("@/lib/ek/ai/durable-audio.server");
    if(!a.durableAudioEnabled()||!process.env.OPENROUTER_API_KEY?.trim())fail("Background speech is not configured.");
    const owner=ctx.getUserId();if(!owner)fail("Sign in first.");
    let profile=args.speaker.kind==="narrator"?args.speaker.profile:readVoiceProfile((await linked(db,args.project_id,args.speaker.entryId,["character","ruler"])).properties);
    if(!profile)fail("Save a voice profile first.");
    profile=directedVoice(profile,args.delivery);
    const prepared=await (await import("@/lib/ek/ai/speech.server")).prepareSpeech(profile,args.text);
    if(!prepared.ok)fail(prepared.error);
    const result=await a.startAudioJob({owner,projectId:args.project_id,chapterId:args.chapter_id,id:args.job_id},prepared.payload,args.speaker.kind==="narrator"?"Narration · "+profile.voice:"Character narration");
    if(!result.ok)fail(result.error);return reply({id:result.id,accepted:true});
  }
});
function libraryEnabled(){if(process.env.WORLD_AUDIO_ENABLED!=="true")fail("The private world audio library is not enabled.");}
const filename=z.string().max(200).refine(v=>!!parseWorldAudioName(v),"Use an exact filename returned by list_world_audio.");
const libraryRole=z.enum(["all",...AUDIO_ROLES]);
const MAX_PREVIEW_BYTES=1500000;
export function validateAudioBytes(bytes:Uint8Array,mime:string){
  if(bytes.length<4||bytes.length>WORLD_AUDIO_LIMIT)fail("Recording is empty or exceeds the 32 MB library limit.");
  if(mime==="audio/mpeg"&&(String.fromCharCode(...bytes.slice(0,3))==="ID3"||bytes[0]===255&&(bytes[1]!&224)===224))return;
  if(mime==="audio/wav"&&bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WAVE")return;
  fail("Unsupported or invalid MP3/WAV audio.");
}
export const listAudioLibrary=defineAppTool({
  name:"list_world_audio",title:"List private world recordings",description:"Owner administrator only. Search this account's private world audio library by role and title. Returns recording filenames and metadata, not storage URLs.",
  enabled,annotations:READ,inputSchema:{project_id:worldIdArg,role:libraryRole.default("all"),query:z.string().max(100).default(""),limit:z.number().int().min(1).max(50).default(20),offset:z.number().int().min(0).max(100).default(0)},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);libraryEnabled();
    const user=ctx.getUserId();if(!user)fail("Sign in first.");
    const folder=worldAudioFolder(user,args.project_id);
    const {data,error}=await db.storage.from(WORLD_AUDIO_BUCKET).list(folder,{limit:100,sortBy:{column:"created_at",order:"desc"}});
    if(error||!data)fail("Audio library unavailable.");
    const matches=findWorldAudio(data,args.role,args.query),byName=new Map(data.map(f=>[f.name,f]));
    return reply({recordings:matches.slice(args.offset,args.offset+args.limit).map(f=>({filename:f.name,title:f.title,role:f.role,mime:f.mime,created_at:byName.get(f.name)?.created_at??null,size_bytes:Number(byName.get(f.name)?.metadata?.size??0)})),next_offset:matches.length>args.offset+args.limit?args.offset+args.limit:null});
  }
});
export const getAudioPreview=defineAppTool({
  name:"get_world_audio_preview",title:"Read a short private audio recording",description:"Owner administrator only. Read one explicitly requested recording by exact library filename. Returns MCP audio content when supported, bounded to 1.5 MB. Longer files remain available through the website.",
  enabled,annotations:READ,inputSchema:{project_id:worldIdArg,filename},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);libraryEnabled();
    const user=ctx.getUserId();if(!user)fail("Sign in first.");
    const meta=parseWorldAudioName(args.filename);if(!meta)fail("Invalid audio filename.");
    const bucket=db.storage.from(WORLD_AUDIO_BUCKET),folder=worldAudioFolder(user,args.project_id);
    const {data:files,error:listError}=await bucket.list(folder,{limit:100});
    const file=files?.find(f=>f.name===args.filename);
    if(listError||!file)fail("Recording unavailable.");
    if(Number(file.metadata?.size??0)>MAX_PREVIEW_BYTES)fail("Recording exceeds the MCP preview limit; open it in Audio Studio.");
    const {data,error}=await bucket.download(worldAudioPath(folder,args.filename));
    if(error||!data||data.size>MAX_PREVIEW_BYTES)fail("Recording unavailable or exceeds the MCP preview limit.");
    const bytes=new Uint8Array(await data.arrayBuffer());validateAudioBytes(bytes,meta.mime);
    return {content:[{type:"text" as const,text:JSON.stringify({filename:args.filename,role:meta.role,mime:meta.mime,size_bytes:bytes.length})},{type:"audio" as const,data:Buffer.from(bytes).toString("base64"),mimeType:meta.mime}]};
  }
});
export const deleteAudio=defineAppTool({
  name:"delete_world_audio_recording",title:"Delete one saved audio recording",description:"Destructive. Owner administrator only. Delete exactly one explicitly approved private recording by its exact library filename. No wildcard or bulk deletion.",
  enabled,annotations:EDIT,inputSchema:{project_id:worldIdArg,filename,approval:z.literal("delete_one_audio_recording")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);libraryEnabled();
    if(args.approval!=="delete_one_audio_recording")fail("Explicit recording deletion approval required.");
    const user=ctx.getUserId();if(!user)fail("Sign in first.");
    const bucket=db.storage.from(WORLD_AUDIO_BUCKET),path=worldAudioPath(worldAudioFolder(user,args.project_id),args.filename);
    const {data,error}=await bucket.remove([path]);
    if(error||!data?.some(f=>f.name===args.filename||f.name===path))fail("Recording was not deleted or is unavailable.");
    return reply({filename:args.filename,deleted:true});
  }
});
const jobScope={project_id:worldIdArg,job_id:recordId,chapter_id:recordId.optional(),entry_id:recordId.optional()};
export const saveCompletedJob=defineAppTool({
  name:"save_completed_audio_job",title:"Save a completed Spark recording to the audio library",description:"Owner administrator only. Copy one explicitly approved completed job into the caller's private world audio library. Uses the existing scoped temporary-result reader and validates the downloaded audio. No regeneration, no signed URLs returned, and no overwrite.",
  enabled,annotations:WRITE,inputSchema:{...jobScope,recording_id:recordId,title:z.string().trim().min(1).max(80),role:z.enum(AUDIO_ROLES),approval:z.literal("save_one_audio_job")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);libraryEnabled();await canEdit(db,args.project_id);
    if(args.approval!=="save_one_audio_job")fail("Explicit approval to save the recording is required.");
    if(Boolean(args.chapter_id)===Boolean(args.entry_id))fail("Choose exactly one chapter or lore-entry scope.");
    const owner=ctx.getUserId();if(!owner)fail("Sign in first.");
    const a=await import("@/lib/ek/ai/durable-audio.server");
    const job=(await a.listAudioJobs(owner,args.project_id)).find(j=>j.id===args.job_id&&j.status==="ready"&&(j.chapterId??null)===(args.chapter_id??null)&&(j.entryId??null)===(args.entry_id??null));
    if(!job)fail("Completed recording unavailable in this scope.");
    const signed=await a.signAudioJob({owner,projectId:args.project_id,id:args.job_id,...(args.chapter_id?{chapterId:args.chapter_id}:{entryId:args.entry_id})});
    if(!signed.ok)fail("Completed recording unavailable.");
    const response=await fetch(signed.url,{signal:ctx.signal,redirect:"error"});
    if(!response.ok||!response.body)fail("Could not read the completed recording.");
    const cap=Math.min(WORLD_AUDIO_LIMIT,signed.maxBytes),reader=response.body.getReader(),chunks:Uint8Array[]=[];
    let size=0;
    try{while(true){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>cap)fail("Audio result exceeds its permitted size.");chunks.push(next.value);}}
    finally{await reader.cancel().catch(()=>{});}
    const bytes=Buffer.concat(chunks);validateAudioBytes(bytes,"audio/mpeg");
    const name=worldAudioName(args.role,args.title,args.recording_id,"audio/mpeg"),path=worldAudioPath(worldAudioFolder(owner,args.project_id),name);
    const {error}=await db.storage.from(WORLD_AUDIO_BUCKET).upload(path,bytes,{contentType:"audio/mpeg",upsert:false});
    if(error)fail("Could not save recording. Check library capacity and existing filename before retrying.");
    return reply({filename:name,role:args.role,size_bytes:bytes.length,saved:true});
  }
});
export const audioWorkspaceTools=[saveAudioBrief,saveInstrument,saveCulturalDesign,getAudioCapabilities,listAudioJobs,listAudioLibrary,getAudioPreview,deleteAudio,saveCompletedJob,queueLoreRecording,queueNarration];
