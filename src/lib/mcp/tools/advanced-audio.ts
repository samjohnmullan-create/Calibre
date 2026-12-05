import {createHash} from "node:crypto";
import {z} from "zod";
import {defineAppTool,openOwnedWorld} from "../access";
import {fail,reply,READ,worldIdArg,type Db} from "../common";
import {recordId,expectedVersion,checkVersion,WRITE} from "../world-write";
import {validateAudioBytes} from "./audio-workspace";
import {documentChunk} from "./owner-workspace";
import {backgroundSceneRequest,chapterAudioPreviewRequest,groupBackgroundScenes,type BackgroundScenePart} from "@/lib/ek/background-scene";
import {directedVoice} from "@/lib/ek/audio-director";
import {narrationRequest} from "@/lib/ek/narration";
import {readVoiceProfile,speechRequest,type VoiceProfile} from "@/lib/ek/character-voice";
import {isCanonical} from "@/lib/ek/canon-status";
import {resolveAction} from "@/lib/ek/spark-modes";
import {WORLD_AUDIO_BUCKET,WORLD_AUDIO_LIMIT,AUDIO_ROLES,worldAudioFolder,worldAudioName,worldAudioPath,parseWorldAudioName} from "@/lib/ek/world-audio";
import {mixProjectSchema,MIX_ROLES} from "@/lib/ek/audio-project";
import {mixScene,mixSoundscape,MAX_LAYER_BYTES} from "@/lib/ek/scene-audio-mix";
import {encodeSceneWav,EXPORT_RATE,MAX_EXPORT_SECONDS} from "@/lib/ek/scene-audio-export";
import {decodePcmWav,joinPcmClips} from "@/lib/ek/audio-pcm";
import {audiobookPackage,BOOK_MAX_BYTES,BOOK_MAX_FILES} from "@/lib/ek/audiobook-assembly";
import {libraryFilename,bookAudioPlanSchema,reviewBookAudioOrder} from "@/lib/ek/audio-package-plan";
import type {PreparedSpeech} from "@/lib/ek/ai/speech.server";

const enabled=({appContext}:{appContext:{canWriteLore:boolean}})=>appContext.canWriteLore;
const paidEnabled=()=>process.env.CALIBRE_MCP_PAID_AUDIO==="true";
const target={project_id:worldIdArg,chapter_id:recordId,expected_updated_at:expectedVersion};
const digest=z.string().regex(/^[a-f0-9]{64}$/);
const hash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const hashBytes=(value:Uint8Array)=>createHash("sha256").update(value).digest("hex");
const page={char_offset:z.number().int().min(0).default(0),max_chars:z.number().int().min(500).max(24000).default(12000)};
const INLINE_LIMIT=1500000;
async function editable(db:Db,p:string){
 const r=await db.rpc("can_edit_project",{_project:p});if(r.error||!r.data)fail("World editing permission required.");
}
async function chapter(db:Db,p:string,id:string){
 const r=await db.from("chapters").select("id,title,content_text,updated_at").eq("project_id",p).eq("id",id).maybeSingle();
 if(r.error||!r.data)fail("Chapter unavailable in this world.");return r.data;
}
async function voice(db:Db,p:string,speaker:BackgroundScenePart["speaker"]){
 if(speaker.kind==="narrator")return {name:"Narrator",profile:speaker.profile};
 const r=await db.from("lore_entries").select("id,name,type,properties,is_secret").eq("project_id",p).eq("id",speaker.entryId).maybeSingle();
 if(r.error||!r.data||r.data.is_secret||!isCanonical(r.data.properties)||!["character","ruler"].includes(r.data.type))fail("Choose a visible canonical character in this world.");
 const profile=readVoiceProfile(r.data.properties);if(!profile)fail("A character has no saved voice profile.");
 return {name:r.data.name,profile};
}
// Use the same part schema as the existing queue request, including exact voice and delivery.
// The server independently applies the complete existing scene request validator.
const partSchema=narrationRequest.pick({text:true,speaker:true,delivery:true});
const batch=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("scene"),label:z.string().trim().min(1).max(60),parts:z.array(partSchema).min(1).max(12)}).strict(),
 z.object({kind:z.literal("chapter"),speaker:chapterAudioPreviewRequest.shape.speaker}).strict()
]).refine(v=>v.kind!=="scene"||v.parts.reduce((n,p)=>n+p.text.length,0)<=2000,"Scene must be 2,000 characters or shorter.");
const batchArgs={...target,batch_id:recordId,request:batch};
type BatchArgs=z.infer<z.ZodObject<typeof batchArgs>>;
async function reviewBatch(db:Db,args:BatchArgs,owner:string){
 const old=await chapter(db,args.project_id,args.chapter_id);checkVersion(old.updated_at,args.expected_updated_at);
 await editable(db,args.project_id);
 const a=await import("@/lib/ek/ai/durable-audio.server");
 if(!a.durableSceneEnabled())fail("Background scene narration is not enabled.");
 if(args.request.kind==="chapter"&&process.env.CALIBRE_CHAPTER_AUDIO!=="1")fail("Chapter narration is not enabled.");
 if(!process.env.OPENROUTER_API_KEY?.trim())fail("Speech provider is not configured.");
 let parts:{speaker:string;profile:VoiceProfile;text:string}[]=[],label:string,chapterBatch=false;
 if(args.request.kind==="chapter"){
  chapterBatch=true;const who=await voice(db,args.project_id,args.request.speaker);
  const m=(await import("@/lib/ek/ai/chapter-audio.server")).chapterAudioManifest(old.content_text,who.profile,args.request.speaker);
  label=("Chapter: "+old.title).slice(0,60);parts=m.parts.map(text=>({speaker:who.name,profile:who.profile,text}));
 }else{
  const parsed=backgroundSceneRequest.parse({projectId:args.project_id,chapterId:args.chapter_id,sceneId:args.batch_id,label:args.request.label,parts:args.request.parts});
  label=parsed.label;const cached=new Map<string,Awaited<ReturnType<typeof voice>>>();
  for(const part of parsed.parts){
   const key=JSON.stringify(part.speaker);let who=cached.get(key);
   if(!who){who=await voice(db,args.project_id,part.speaker);cached.set(key,who);}
   parts.push({speaker:who.name,profile:directedVoice(who.profile,part.delivery),text:part.text});
  }
 }
 const validate=await import("@/lib/ek/ai/speech-catalog.server"),checked=new Set<string>();
 const prepared:{speaker:string;payload:PreparedSpeech}[]=[];
 for(const part of parts){
  const key=part.profile.model+":"+part.profile.voice;
  if(!checked.has(key)){if(!await validate.validateCatalogVoice(part.profile))fail("A selected voice is unavailable.");checked.add(key);}
  prepared.push({speaker:part.speaker.slice(0,60),payload:speechRequest(part.profile,part.text)});
 }
 const {sparkModeOf}=await import("@/lib/ek/ai/coins.server"),mode=await sparkModeOf(owner);
 const price=await db.from("coin_prices").select("coins").eq("action",resolveAction("write",mode)).maybeSingle();
 if(price.error||!price.data||!Number.isInteger(price.data.coins)||price.data.coins<0)fail("Current speech price unavailable.");
 const unit=price.data.coins,total=unit*prepared.length;
 return {prepared,label,chapterBatch,unit,total,mode,binding:hash([owner,args.project_id,old.id,old.updated_at,args.batch_id,args.request,prepared,mode,unit]),preview:prepared.map((p,i)=>({position:i+1,speaker:p.speaker,model:p.payload.model,voice:p.payload.voice??"provider-default",source_text:parts[i]!.text,spoken_text:p.payload.input}))};
}
export const previewNarrationBatch=defineAppTool({
 name:"preview_owned_narration_batch",title:"Review a complete narration or dialogue batch",description:"Owner administrator only. Review up to 12 explicitly supplied dialogue/narrator clips or an entire saved chapter (15,000 characters / 60 clips). Resolve current voices, delivery, pronunciation and exact spoken text. Reports current per-clip price and estimated batch total without reserving coins or generating audio. Review every JSON page before approval. A whole chapter may contain private author prose.",
 enabled,annotations:READ,inputSchema:{...batchArgs,...page},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),owner=ctx.getUserId();if(!owner)fail("Sign in first.");
  const r=await reviewBatch(db,args,owner);
  return reply({batch_id:args.batch_id,clip_count:r.prepared.length,mode:r.mode,coins_per_clip:r.unit,estimated_total_coins:r.total,review_digest:r.binding,paid_mcp_audio_enabled:paidEnabled(),...documentChunk(r.preview,args.char_offset,args.max_chars),note:"Each clip is charged separately by the existing worker. Actual prices may change before a queued clip starts; incomplete batches may retain completed clips."});
 }
});
export const queueNarrationBatch=defineAppTool({
 name:"queue_reviewed_narration_batch",title:"Queue one approved dialogue or chapter batch",description:"Paid. Owner administrator only. Queue exactly one reviewed batch using the same stable batch UUID, exact request and review digest. Recheck current prices and voices before accepting. The existing durable queue bills clips separately at worker execution, so disclose possible price changes and obtain explicit approval of the clip count and estimated total including that limitation. Never automatically retry or queue a second batch.",
 enabled:({appContext})=>appContext.canWriteLore&&paidEnabled(),annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true},
 inputSchema:{...batchArgs,review_digest:digest,approval:z.literal("queue_one_reviewed_audio_batch"),accept_worker_price_variation:z.literal(true)},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id);
  if(!paidEnabled())fail("Paid MCP audio is disabled.");
  if(args.approval!=="queue_one_reviewed_audio_batch"||args.accept_worker_price_variation!==true)fail("Explicit batch and worker-price approval required.");
  const owner=ctx.getUserId();if(!owner)fail("Sign in first.");
  const r=await reviewBatch(db,args,owner);
  if(r.binding!==args.review_digest)fail("Chapter, script, voice or price changed. Review a fresh batch.");
  const a=await import("@/lib/ek/ai/durable-audio.server");
  const started=await a.startAudioScene({owner,projectId:args.project_id,chapterId:args.chapter_id,sceneId:args.batch_id,label:r.label,chapterBatch:r.chapterBatch},r.prepared);
  if(!started.ok)fail(started.error);
  return reply({batch_id:started.id,accepted:true,clip_count:r.prepared.length,estimated_total_coins:r.total,note:"Accepted by the existing queue. Check batch status for completed recordings; acceptance does not confirm every clip has generated."});
 }
});
export const inspectNarrationBatch=defineAppTool({
 name:"inspect_owned_narration_batch",title:"Inspect ordered narration recordings and completion",description:"Owner administrator only. Read the exact background scene or chapter batch, preserving clip order and reporting missing/failed or ready clips. Use existing completed audio job tools to save individual ready recordings. No paid regeneration or private URL disclosure.",
 enabled,annotations:READ,inputSchema:{project_id:worldIdArg,chapter_id:recordId,batch_id:recordId},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id);await chapter(db,args.project_id,args.chapter_id);await editable(db,args.project_id);
  const owner=ctx.getUserId();if(!owner)fail("Sign in first.");
  const a=await import("@/lib/ek/ai/durable-audio.server");
  const group=groupBackgroundScenes((await a.listAudioJobs(owner,args.project_id)).filter(j=>j.chapterId===args.chapter_id&&(j.audioKind??"speech")==="speech")).find(g=>g.id===args.batch_id);
  if(!group)fail("Narration batch unavailable in this chapter or expired.");
  return reply({batch_id:group.id,title:group.title,chapter_id:group.chapterId,complete:group.complete,ready:group.ready,total:group.total,clips:group.parts.map(j=>({job_id:j.id,position:j.scenePosition??null,label:j.label,status:j.status})),note:"Completed clips remain temporary until saved. Assemble generated MP3 clips in Audio Studio, or assemble saved PCM WAV files with the MCP mix tools."});
 }
});
function libraryFolder(owner:string,p:string){
 if(process.env.WORLD_AUDIO_ENABLED!=="true")fail("The private world audio library is not enabled.");
 return worldAudioFolder(owner,p);
}
async function library(db:Db,owner:string,p:string){
 const folder=libraryFolder(owner,p),bucket=db.storage.from(WORLD_AUDIO_BUCKET);
 const r=await bucket.list(folder,{limit:100});
 if(r.error||!r.data)fail("Private audio library unavailable.");
 if(r.data.length===100)fail("Audio library exceeds the review limit.");
 return {bucket,folder,files:r.data};
}
type Library=Awaited<ReturnType<typeof library>>;
function fileSize(lib:Library,name:string,limit=WORLD_AUDIO_LIMIT){
 const meta=parseWorldAudioName(name),row=lib.files.find(f=>f.name===name),size=Number(row?.metadata?.size);
 if(!meta||!row||!Number.isSafeInteger(size)||size<4||size>limit)fail("Recording unavailable or exceeds the permitted size: "+name);
 return {meta,size};
}
async function fileBytes(lib:Library,name:string,limit=WORLD_AUDIO_LIMIT){
 const {meta,size}=fileSize(lib,name,limit),r=await lib.bucket.download(worldAudioPath(lib.folder,name));
 if(r.error||!r.data||r.data.size!==size)fail("Recording changed or could not be read.");
 const bytes=new Uint8Array(await r.data.arrayBuffer());validateAudioBytes(bytes,meta.mime);
 return {meta,bytes,size,sha256:hashBytes(bytes)};
}
const track=z.object({role:z.enum(MIX_ROLES),filename:libraryFilename,volume:z.number().min(0).max(1),startSeconds:z.number().min(0).max(MAX_EXPORT_SECONDS),loop:z.boolean()}).strict();
const mixRequest=z.object({voice_filenames:z.array(libraryFilename).max(60),gap_ms:z.number().int().min(0).max(1000).default(150),voice_volume:z.number().min(0).max(1).default(1),duration:z.number().int().min(1).max(MAX_EXPORT_SECONDS).default(60),tracks:z.array(track).max(3)}).strict().refine(r=>r.voice_filenames.length+r.tracks.length>0&&new Set(r.tracks.map(t=>t.role)).size===r.tracks.length&&new Set([...r.voice_filenames,...r.tracks.map(t=>t.filename)]).size===r.voice_filenames.length+r.tracks.length,"Choose distinct recordings and at most one track per role.");
type MixRequest=z.infer<typeof mixRequest>;
async function buildMix(db:Db,owner:string,p:string,request:MixRequest){
 const lib=await library(db,owner,p),names=[...request.voice_filenames,...request.tracks.map(t=>t.filename)];
 let total=0;
 for(const name of names){const f=fileSize(lib,name,request.voice_filenames.includes(name)?WORLD_AUDIO_LIMIT:MAX_LAYER_BYTES);if(f.meta.mime!=="audio/wav")fail("Server mixing supports 16-bit PCM WAV only. Use Audio Studio's browser mixer for MP3 recordings.");total+=f.size;}
 if(total>64*1024*1024)fail("Selected audio exceeds the 64 MB server mix input limit.");
 const sourceDigests:{filename:string;sha256:string}[]=[],clips:Float32Array[]=[];
 let frames=0;
 for(const name of request.voice_filenames){
  const f=await fileBytes(lib,name);
  if(!["voice","dialogue","scene","mix"].includes(f.meta.role))fail("Choose narration, dialogue, scene or mix recordings for the voice sequence.");
  const samples=decodePcmWav(f.bytes);frames+=samples.length;
  if(frames>EXPORT_RATE*MAX_EXPORT_SECONDS)fail("Voice sequence exceeds ten minutes.");
  clips.push(samples);sourceDigests.push({filename:name,sha256:f.sha256});
 }
 const layers=[];
 for(const t of request.tracks){
  const f=await fileBytes(lib,t.filename,MAX_LAYER_BYTES);
  if(f.meta.role!==t.role)fail("A mix recording must match its selected audio role.");
  layers.push({samples:decodePcmWav(f.bytes),volume:t.volume,startSeconds:t.startSeconds,loop:t.loop});sourceDigests.push({filename:t.filename,sha256:f.sha256});
 }
 const mixed=clips.length?mixScene(joinPcmClips(clips,request.gap_ms),layers,EXPORT_RATE,request.voice_volume):mixSoundscape(layers,EXPORT_RATE,request.duration);
 const wav=new Uint8Array(encodeSceneWav([mixed.samples],EXPORT_RATE,0));
 const review=hash([owner,p,request,sourceDigests,hashBytes(wav)]);
 return {wav,review,sourceDigests,seconds:mixed.samples.length/EXPORT_RATE,peakReduction:mixed.peakReduction};
}
export const previewAudioMix=defineAppTool({
 name:"preview_owned_audio_mix",title:"Prepare a private soundscape or narration mix",description:"Owner administrator only. Assemble ordered PCM WAV narration clips and optionally layer ambience, effects and music, or create a standalone soundscape. Uses existing mixer and WAV export calculations, no AI or coins. Returns exact source hashes and a review digest. MP3 decoding is browser-only; use browser_project_only to obtain compatible mixer settings instead.",
 enabled,annotations:READ,inputSchema:{project_id:worldIdArg,request:mixRequest,browser_project_only:z.boolean().default(false)},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),owner=ctx.getUserId();if(!owner)fail("Sign in first.");
  const r=args.request;
  if(args.browser_project_only){
   const lib=await library(db,owner,args.project_id);for(const name of [...r.voice_filenames,...r.tracks.map(t=>t.filename)])fileSize(lib,name);
   const project=mixProjectSchema.parse({version:1,projectId:args.project_id,duration:r.duration,voiceVolume:r.voice_volume,tracks:MIX_ROLES.map(role=>r.tracks.find(t=>t.role===role)??{role,filename:null,volume:0,startSeconds:0,loop:false})});
   return reply({browser_mix_project:project,voice_filenames:r.voice_filenames,note:"Save browser_mix_project as JSON and import it in the existing mixer. Relink tracks by filename; assemble voice clips separately in Narration Studio first. Nothing rendered."});
  }
  const mix=await buildMix(db,owner,args.project_id,r);
  const meta={review_digest:mix.review,sources:mix.sourceDigests,duration_seconds:mix.seconds,peak_reduction:mix.peakReduction,size_bytes:mix.wav.length,preview_included:mix.wav.length<=INLINE_LIMIT,saved:false};
  if(mix.wav.length<=INLINE_LIMIT)return {content:[{type:"text" as const,text:JSON.stringify(meta)},{type:"audio" as const,data:Buffer.from(mix.wav).toString("base64"),mimeType:"audio/wav"}],structuredContent:meta};
  return reply({...meta,note:"Full mix exceeds the inline preview limit. Review source recordings/settings, then explicitly approve saving a private WAV to listen in Audio Studio."});
 }
});
export const saveAudioMix=defineAppTool({
 name:"save_reviewed_audio_mix",title:"Save a reviewed private WAV mix or assembled narration",description:"Owner administrator only. Recompute the reviewed PCM WAV mix from exact library filenames, verify source hashes and output digest, and save to a new private recording. Does not overwrite or delete sources. No generation cost. Obtain explicit approval of the mix and output title.",
 enabled,annotations:WRITE,inputSchema:{project_id:worldIdArg,request:mixRequest,review_digest:digest,recording_id:recordId,title:z.string().trim().min(1).max(80),approval:z.literal("save_reviewed_audio_mix")},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),owner=ctx.getUserId();if(!owner)fail("Sign in first.");
  if(args.approval!=="save_reviewed_audio_mix")fail("Explicit mix save approval required.");
  const r=await buildMix(db,owner,args.project_id,args.request);
  if(r.review!==args.review_digest)fail("Audio sources or mix settings changed. Review a fresh mix.");
  const folder=libraryFolder(owner,args.project_id),role=args.request.tracks.length?"mix":"scene",name=worldAudioName(role,args.title,args.recording_id,"audio/wav");
  const saved=await db.storage.from(WORLD_AUDIO_BUCKET).upload(worldAudioPath(folder,name),r.wav,{upsert:false,contentType:"audio/wav"});
  if(saved.error)fail("Could not save the reviewed mix. Check library quota or existing filename.");
  return reply({filename:name,role,size_bytes:r.wav.length,duration_seconds:r.seconds,saved:true});
 }
});
async function bookChapters(db:Db,p:string,b:string){
 const book=await db.from("manuscripts").select("id,title").eq("project_id",p).eq("id",b).maybeSingle();
 if(book.error||!book.data)fail("Manuscript unavailable in this world.");
 const rows=await db.from("chapters").select("id,title,updated_at").eq("project_id",p).eq("manuscript_id",b).order("sort_order").order("id").limit(501);
 if(rows.error||!rows.data||rows.data.length>500)fail("Could not review the manuscript order within the chapter limit.");
 return {book:book.data,rows:rows.data};
}
const recordingMapping=z.array(z.object({chapter_id:recordId,filename:libraryFilename}).strict()).min(1).max(BOOK_MAX_FILES).refine(v=>new Set(v.map(r=>r.chapter_id)).size===v.length&&new Set(v.map(r=>r.filename)).size===v.length,"Choose one distinct recording per chapter.");
export const prepareAudiobook=defineAppTool({
 name:"prepare_owned_audiobook_package",title:"Prepare an ordered audiobook from private recordings",description:"Owner administrator only. Select one distinct saved MP3/WAV per chapter in a contiguous manuscript range, up to 40 chapters/128 MB. Verify exact chapter order and recording contents; return a private importable plan and review digest. No publication or additional narration.",
 enabled,annotations:READ,inputSchema:{project_id:worldIdArg,manuscript_id:recordId,recordings:recordingMapping},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),owner=ctx.getUserId();if(!owner)fail("Sign in first.");
  const {book,rows}=await bookChapters(db,args.project_id,args.manuscript_id),map=new Map(args.recordings.map(r=>[r.chapter_id,r.filename])),selected=rows.filter(r=>map.has(r.id));
  if(selected.length!==map.size)fail("All selected chapters must belong to this manuscript.");
  const first=rows.findIndex(c=>c.id===selected[0]?.id);
  if(first<0||selected.some((c,i)=>rows[first+i]?.id!==c.id))fail("Select a contiguous manuscript chapter range.");
  const lib=await library(db,owner,args.project_id);let total=0;
  for(const name of map.values())total+=fileSize(lib,name).size;
  if(total>BOOK_MAX_BYTES)fail("Audiobook exceeds 128 MB.");
  const files=[];
  for(const c of selected){const filename=map.get(c.id)!,f=await fileBytes(lib,filename);files.push({id:c.id,title:c.title,updatedAt:c.updated_at,filename,size:f.size,sha256:f.sha256});}
  const plan=bookAudioPlanSchema.parse({version:1,projectId:args.project_id,bookId:book.id,title:book.title,chapters:files});
  return reply({plan,review_digest:hash([owner,plan]),size_bytes:total,chapter_count:files.length,inline_export_possible:total+20000<=INLINE_LIMIT,note:"For large exports, save plan as JSON and import it in Audiobook Studio. The browser verifies all chapter versions and recording bytes and uses the existing ZIP exporter."});
 }
});
export const exportAudiobook=defineAppTool({
 name:"export_reviewed_audiobook_package",title:"Export a small reviewed audiobook ZIP",description:"Owner administrator only. Assemble the exact reviewed private chapter recordings into an ordered ZIP with chapters.json and M3U playlist. Inline MCP ZIP limit is 1.5 MB; larger books use the existing browser exporter and imported plan. Never publishes the package or exposes signed storage links.",
 enabled,annotations:READ,inputSchema:{project_id:worldIdArg,plan:bookAudioPlanSchema,review_digest:digest,approval:z.literal("export_reviewed_audiobook")},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),owner=ctx.getUserId();if(!owner)fail("Sign in first.");
  const plan=bookAudioPlanSchema.parse(args.plan);
  if(args.approval!=="export_reviewed_audiobook"||plan.projectId!==args.project_id||hash([owner,plan])!==args.review_digest)fail("Review and approve the exact audiobook plan.");
  if(plan.chapters.reduce((n,c)=>n+c.size,0)+20000>INLINE_LIMIT)fail("Audiobook exceeds inline MCP size. Import its reviewed plan in Audiobook Studio to export locally.");
  const {book,rows}=await bookChapters(db,args.project_id,plan.bookId);
  if(book.title!==plan.title)fail("Book title changed. Review a fresh plan.");
  reviewBookAudioOrder(plan,rows);
  const lib=await library(db,owner,args.project_id),recordings=[];
  for(const c of plan.chapters){
   const f=await fileBytes(lib,c.filename,INLINE_LIMIT);
   if(f.size!==c.size||f.sha256!==c.sha256)fail("A selected recording changed. Prepare a new plan.");
   recordings.push({chapterId:c.id,name:c.filename,bytes:f.bytes});
  }
  const zip=Buffer.concat(audiobookPackage(plan.title,plan.chapters,recordings));
  if(zip.length>INLINE_LIMIT)fail("ZIP exceeds inline MCP size; use the browser exporter.");
  const filename=(plan.title.replace(/[^a-zA-Z0-9]+/g,"-").slice(0,60)||"audiobook")+"-chapters.zip";
  return {content:[{type:"text" as const,text:JSON.stringify({filename,mime:"application/zip",size_bytes:zip.length,chapter_count:plan.chapters.length})},{type:"resource" as const,resource:{uri:"urn:calibre:audiobook:"+hashBytes(zip),mimeType:"application/zip",blob:zip.toString("base64")}}]};
 }
});
export const importRecording=defineAppTool({
 name:"import_private_audio_recording",title:"Import a small approved audio recording",description:"Owner administrator only. Save supplied MP3 or WAV base64 bytes in this account's private world library, maximum 1.5 MB via MCP. Validate format signature and use a new recording ID. Larger uploads remain available through the website. Only import user-provided or authorized recordings.",
 enabled,annotations:WRITE,inputSchema:{project_id:worldIdArg,recording_id:recordId,title:z.string().trim().min(1).max(80),role:z.enum(AUDIO_ROLES),mime:z.enum(["audio/mpeg","audio/wav"]),audio_base64:z.string().min(8).max(2000000),approval:z.literal("import_one_audio_recording")},
 handler:async(args,ctx)=>{
  const db=await openOwnedWorld(ctx,args.project_id),owner=ctx.getUserId();if(!owner)fail("Sign in first.");
  if(args.approval!=="import_one_audio_recording")fail("Explicit audio import approval required.");
  const folder=libraryFolder(owner,args.project_id),raw=args.audio_base64;
  if(raw.length>2000000||raw.length%4!==0||/[^A-Za-z0-9+/=]/.test(raw))fail("Use valid base64 recording bytes.");
  const bytes=Buffer.from(raw,"base64");
  if(bytes.length>INLINE_LIMIT||bytes.toString("base64")!==raw)fail("Invalid base64 or recording exceeds the MCP import limit.");
  validateAudioBytes(bytes,args.mime);
  const filename=worldAudioName(args.role,args.title,args.recording_id,args.mime);
  const saved=await db.storage.from(WORLD_AUDIO_BUCKET).upload(worldAudioPath(folder,filename),bytes,{contentType:args.mime,upsert:false});
  if(saved.error)fail("Could not save imported recording. Check library quota and filename.");
  return reply({filename,role:args.role,size_bytes:bytes.length,saved:true});
 }
});
export const advancedAudioTools=[previewNarrationBatch,queueNarrationBatch,inspectNarrationBatch,previewAudioMix,saveAudioMix,prepareAudiobook,exportAudiobook,importRecording];
