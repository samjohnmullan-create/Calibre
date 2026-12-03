import {z} from "zod";
import {NOT_ENOUGH_COINS,RATE_LIMITED} from "@/lib/ek/coins";
import type {PreparedSpeech,SpeechResult} from "./speech.server";
import type {SparkMode} from "@/lib/ek/spark-modes";
export type DurableAudioRef={owner:string;projectId:string;chapterId:string;id:string;attempt:string};
type Rpc=(op:string,args:Record<string,unknown>)=>Promise<unknown>;
export type AudioWorkerDeps={rpc:Rpc;mode:(user:string)=>Promise<SparkMode>;generate:(payload:PreparedSpeech)=>Promise<SpeechResult>;write:(path:string,blob:Blob)=>Promise<void>;remove:(path:string)=>Promise<void>;refund:(ledger:string)=>Promise<boolean>};
const payloadSchema=z.object({model:z.string().min(1).max(128),voice:z.string().min(1).max(80).optional(),input:z.string().min(1).max(300),response_format:z.literal("mp3")}).strict();
export function audioResultPath(ref:DurableAudioRef){
 const id=z.string().uuid();return [id.parse(ref.owner),id.parse(ref.id),id.parse(ref.attempt)+".mp3"].join("/");
}
export async function reconcileAudio(owner:string,worker:AudioWorkerDeps){
 const refunds=await worker.rpc("refunds",{owner}) as {id:string;ledger:string}[];
 await Promise.allSettled(refunds.map(async r=>{if(await worker.refund(r.ledger))await worker.rpc("settle",{owner,...r});}));
 const cleanup=await worker.rpc("cleanup",{owner}) as {id:string;path:string}[];
 await Promise.allSettled(cleanup.map(async item=>{
  const [uid,id,file]=item.path.split("/");
  if(uid!==owner||id!==item.id||!file?.endsWith(".mp3")||!z.string().uuid().safeParse(file.slice(0,-4)).success||item.path!==uid+"/"+id+"/"+file)throw new Error("Invalid cleanup scope.");
  await worker.remove(item.path);await worker.rpc("cleaned",{owner,...item});
 }));
}
export async function executeDurableAudio(ref:DurableAudioRef,worker:AudioWorkerDeps){
 let claimed=false,mayFailQueued=false;
 const fail=(error:string)=>worker.rpc("fail",{...ref,error,claimed});
 try{
  const loaded=await worker.rpc("load",ref) as {status:string;payload?:unknown;path?:string};
  if(loaded.status==="stale")return;
  if(loaded.status!=="ready"){await fail("Narration access changed.");return;}
  mayFailQueued=true;
  const payload=payloadSchema.parse(loaded.payload) as PreparedSpeech;
  const path=audioResultPath(ref);
  if(loaded.path!==path)throw new Error("Invalid audio result path.");
  const mode=await worker.mode(ref.owner);
  // Reservation may have committed even if the network response was lost.
  // Do not fail a running attempt unless this worker has confirmed its own claim.
  mayFailQueued=false;
  const reservation=await worker.rpc("reserve",{...ref,mode}) as {status:string};
  if(reservation.status==="stale")return;
  if(reservation.status!=="reserved"){await fail(reservation.status==="limited"?RATE_LIMITED:reservation.status==="insufficient"?NOT_ENOUGH_COINS:"Narration access changed.");return;}
  claimed=true;
  const result=await worker.generate(payload);
  if(!result.ok){await fail(result.error);return;}
  const current=await worker.rpc("load",ref) as {status:string;path?:string};
  if(current.status!=="ready"||current.path!==path){await fail("Narration access changed.");return;}
  const bytes=Buffer.from(result.audio,"base64");
  if(bytes.length<4||bytes.length>1500000)throw new Error("Invalid audio result.");
  await worker.write(path,new Blob([new Uint8Array(bytes)],{type:"audio/mpeg"}));
  const completed=await worker.rpc("complete",ref);
  if(completed!==true)await fail("Narration could not be recorded.");
 }catch{
  if(claimed||mayFailQueued)await fail("Audio generation did not finish.").catch(()=>{});
 }finally{await reconcileAudio(ref.owner,worker).catch(()=>{});}
}
