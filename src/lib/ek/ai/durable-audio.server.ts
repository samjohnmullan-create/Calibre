import type {SupabaseClient} from "@supabase/supabase-js";
import type {BackgroundAudioJob} from "@/lib/ek/background-scene";
import type {PreparedSound} from "./sound-provider.server";
import type {PreparedMusic} from "./music-provider.server";
import type {PreparedSpeech} from "./speech.server";
import {executeDurableAudio,reconcileAudio,MUSIC_RESULT_LIMIT,type DurableAudioRef,type AudioWorkerDeps} from "./durable-audio-worker.server";
import {sparkModeOf,refundCoins} from "./coins.server";
const BUCKET="spark-audio-results";
export function durableAudioEnabled(){return process.env.CALIBRE_DURABLE_AUDIO==="1";}
async function admin(){return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;}
async function rpc(operation:string,args:Record<string,unknown>){
 const {data,error}=await (await admin()).rpc("calibre_spark_audio_queue",{operation,args});
 if(error)throw new Error("Audio queue storage is unavailable.");
 return data;
}
function worker():AudioWorkerDeps{
 return {rpc,mode:sparkModeOf,refund:refundCoins,
 generateSound:async payload=>(await import("./sound-provider.server")).executePreparedSound(payload,process.env.ELEVENLABS_API_KEY??""),
 generateMusic:async payload=>(await import("./music-provider.server")).executePreparedMusic(payload,process.env.OPENROUTER_API_KEY??""),
 generate:async payload=>(await import("./speech.server")).executePreparedSpeech(payload,process.env.OPENROUTER_API_KEY??""),
 write:async(path,blob)=>{const {error}=await (await admin()).storage.from(BUCKET).upload(path,blob,{contentType:"audio/mpeg",upsert:false,cacheControl:"0"});if(error)throw new Error("Audio storage failed.");},
 remove:async path=>{const {error}=await (await admin()).storage.from(BUCKET).remove([path]);if(error)throw new Error("Audio cleanup failed.");}};
}
export async function maintainDurableAudioJobs(owner:string){await reconcileAudio(owner,worker());}
export async function runAudioJob(ref:DurableAudioRef){await executeDurableAudio(ref,worker());}
export async function startAudioJob(input:Omit<DurableAudioRef,"attempt">,payload:PreparedSpeech|PreparedSound|PreparedMusic,label="Narration segment",audioKind:"speech"|"ambience"|"effects"|"music"|"music-pro"="speech"){
 if(!durableAudioEnabled())return {ok:false as const,error:"Background narration is not enabled."};
 const started=await rpc("start",{...input,payload,label,audioKind}) as {status:string;id?:string;attempt?:string};
 if(!["created","existing"].includes(started.status)||!started.attempt||started.id!==input.id)return {ok:false as const,error:started.status==="busy"?"Three audio jobs are already active.":started.status==="full"?"Your temporary audio queue is full.":"Audio job could not be queued."};
 if(started.status==="created"){
  const job={...input,attempt:started.attempt};
  try{const [{start},{sparkAudioWorkflow}]=await Promise.all([import("workflow/api"),import("@/workflows/spark-audio")]);await start(sparkAudioWorkflow,[job]);}
  catch{console.warn("Spark audio dispatch not confirmed",input.id);}
 }
 return {ok:true as const,id:input.id};
}
export type AudioJobSummary=BackgroundAudioJob;
export async function listAudioJobs(owner:string,projectId:string):Promise<AudioJobSummary[]>{
 if(!durableAudioEnabled())return [];
 const jobs=await rpc("list",{owner,projectId}) as AudioJobSummary[];
 await reconcileAudio(owner,worker()).catch(()=>{});
 return jobs;
}
export async function readAudioJob(input:Omit<DurableAudioRef,"attempt">){
 if(!durableAudioEnabled())return {ok:false as const,error:"Background audio is unavailable."};
 const result=await rpc("preview",input) as {path?:string;audioKind?:string}|null;
 if(!result?.path||!result.path.startsWith(input.owner+"/"+input.id+"/")||!/^([a-f0-9-]+)\/([a-f0-9-]+)\/([a-f0-9-]+)\.mp3$/.test(result.path))return {ok:false as const,error:"Recording unavailable."};
 const {data,error}=await (await admin()).storage.from(BUCKET).download(result.path);
 if(error||!data||data.size>(result.audioKind==="music"?MUSIC_RESULT_LIMIT:1500000))return {ok:false as const,error:"Recording unavailable."};
 const current=await rpc("preview",input) as {path?:string}|null;
 if(current?.path!==result.path)return {ok:false as const,error:"Recording access changed."};
 return {ok:true as const,audio:Buffer.from(await data.arrayBuffer()).toString("base64"),mime:"audio/mpeg" as const};
}

export function durableSceneEnabled(){return durableAudioEnabled()&&process.env.CALIBRE_DURABLE_SCENES==="1";}
export async function startAudioScene(input:{owner:string;projectId:string;chapterId:string;sceneId:string;label:string;chapterBatch?:boolean},parts:{speaker:string;payload:PreparedSpeech}[]){
 if(!durableSceneEnabled())return {ok:false as const,error:"Background scenes are not enabled."};
 const result=await rpc("start_scene",{...input,parts}) as {status:string;sceneId?:string;refs?:{id:string;attempt:string}[]};
 if(result.sceneId!==input.sceneId||!["created","existing"].includes(result.status))return {ok:false as const,error:result.status==="busy"?"Finish existing audio jobs before queuing a complete scene.":result.status==="full"?"Audio queue is full.":"Scene could not be queued."};
 if(result.status==="created"){
  const refs=result.refs?.map(r=>({owner:input.owner,projectId:input.projectId,chapterId:input.chapterId,...r}));
  if(!refs||refs.length!==parts.length)throw new Error("Scene acceptance not confirmed.");
  try{const [{start},{sparkAudioSceneWorkflow}]=await Promise.all([import("workflow/api"),import("@/workflows/spark-audio")]);await start(sparkAudioSceneWorkflow,[refs]);}
  catch{console.warn("Spark scene dispatch not confirmed",input.sceneId);}
 }
 return {ok:true as const,id:input.sceneId};
}

export function durableLoreAudioEnabled(){return durableAudioEnabled()&&process.env.CALIBRE_DURABLE_LORE_AUDIO==="1";}

export function durableMusicProEnabled(){return durableLoreAudioEnabled()&&process.env.CALIBRE_LYRIA_PRO==="1";}
export async function signAudioJob(input:Omit<DurableAudioRef,"attempt">){
 if(!durableAudioEnabled())return {ok:false as const,error:"Background audio is unavailable."};
 const result=await rpc("preview",input) as {path?:string;audioKind?:string}|null;
 if(!result?.path||!result.path.startsWith(input.owner+"/"+input.id+"/")||!/^([a-f0-9-]+)\/([a-f0-9-]+)\/([a-f0-9-]+)\.mp3$/.test(result.path))return {ok:false as const,error:"Recording unavailable."};
 const {data,error}=await (await admin()).storage.from(BUCKET).createSignedUrl(result.path,120);
 if(error||!data?.signedUrl)return {ok:false as const,error:"Recording unavailable."};
 const current=await rpc("preview",input) as {path?:string}|null;
 if(current?.path!==result.path)return {ok:false as const,error:"Recording access changed."};
 return {ok:true as const,url:data.signedUrl,maxBytes:result.audioKind==="music-pro"?12000000:result.audioKind==="music"?MUSIC_RESULT_LIMIT:1500000};
}
