import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { LoadedReference } from "./artwork-reference.server";
import type { QueuedReferenceSheet } from "@/lib/ek/reference-sheet";
import { ArtworkProviderError, checkArtworkReferences, generateOpenRouterArtwork } from "./openrouter-artwork.server";
import { TENCENT_IMAGE_MODEL, TENCENT_RESOLUTIONS, TENCENT_ASPECT_RATIOS, TENCENT_REFERENCE_MODES } from "./cloud-artwork-models";
import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import { refundCoins } from "./coins.server";

const BUCKET = "calibre-spark-tencent";
const MAX_REQUEST = 18 * 1024 * 1024;
const MAX_RESULT = 18 * 1024 * 1024;
const mime = z.enum(["image/png","image/jpeg","image/webp"]);
const preparedSchema = z.object({
  version: z.literal(1),
  prompt: z.string().max(500000),
  size: z.string().max(64),
  cloudResolution: z.enum(TENCENT_RESOLUTIONS).optional(),
  tencent: z.object({
    aspectRatio: z.enum(TENCENT_ASPECT_RATIOS).optional(),
    seed: z.number().int().min(1).max(4294967295).optional(),
    referenceMode: z.enum(TENCENT_REFERENCE_MODES).optional(),
    bodyPose: z.string().max(320).optional(),
    photographic: z.boolean().optional(),
  }).optional(),
  refs: z.array(z.object({
    path: z.string().max(2048), label: z.string().max(4096),
    kind: z.enum(["species","style","parent","garment","pose","expression","scene-cast","scene-location","scene-continuity"]).optional(),
    mime, data: z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/).max(16*1024*1024),
  })).max(4),
});
type Prepared = z.infer<typeof preparedSchema>;
type PrepareOptions = Pick<Prepared,"prompt"|"size"|"cloudResolution"|"tencent">;
export type TencentScope = { userId: string; projectId: string; entryId: string };
export type TencentInput = TencentScope & { id: string; sheet?: QueuedReferenceSheet };
export type DurableTencentRef = TencentScope & { id: string; createdAt: string };
export type DurableTencentJob = { id:string; entryId:string; createdAt:string; status:"running"|"completed"|"failed"|"expired";error:string|null;sheet:QueuedReferenceSheet|null };
type StartResult = {job:DurableTencentJob;start:false} | {job:DurableTencentJob;start:true;inputPath:string} | {error:string};
type LoadResult = {status:"ready";inputPath:string;resultPath:string} | {status:"stale"|"denied"};
type Reservation = {status:"reserved"|"stale"|"denied"|"limited"|"insufficient"};
type Cleanup = {id:string;kind:"input"|"result";path:string};
type QueueRpc = (operation:string,args:Record<string,unknown>)=>Promise<unknown>;
export type TencentWorkerDeps = {
  rpc: QueueRpc;
  read: (path:string)=>Promise<Blob>;
  write: (path:string,image:Blob)=>Promise<void>;
  remove: (path:string)=>Promise<void>;
  generate: (request:Prepared)=>Promise<Response>;
  refund: (ledger:string)=>Promise<boolean>;
};

export function durableTencentEnabled() { return process.env.CALIBRE_DURABLE_TENCENT === "1"; }
async function admin() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient; }
async function rpc(operation:string,args:Record<string,unknown>) {
  const {data,error}=await (await admin()).rpc("calibre_spark_tencent_queue",{operation,args});
  if(error) throw new Error("Tencent queue storage is temporarily unavailable.");
  return data;
}
async function bucket(){return (await admin()).storage.from(BUCKET);}
async function write(path:string,image:Blob) {
  const {error}=await (await bucket()).upload(path,image,{contentType:image.type,cacheControl:"0",upsert:false});
  if(error) throw new Error("Tencent private storage upload failed.");
}
async function read(path:string) {
  const {data,error}=await (await bucket()).download(path);
  if(error||!data) throw new Error("Tencent request input is unavailable.");
  return data;
}
async function remove(path:string) {
  const {error}=await (await bucket()).remove([path]);
  if(error) throw new Error("Tencent temporary file cleanup failed.");
}
export async function prepareTencentRequest(options:PrepareOptions,refs:LoadedReference[]):Promise<Prepared> {
  checkArtworkReferences(refs);
  return preparedSchema.parse({version:1,...options,refs:await Promise.all(refs.map(async ({image,...ref})=>({
    ...ref,mime:image.type,data:Buffer.from(await image.arrayBuffer()).toString("base64"),
  })))});
}
export function restoreTencentReferences(request:Prepared):LoadedReference[] {
  const refs=request.refs.map(({mime,data,...ref})=>({...ref,image:new Blob([new Uint8Array(Buffer.from(data,"base64"))],{type:mime})}));
  checkArtworkReferences(refs);
  return refs;
}
async function generate(request:Prepared) {
  const key=process.env.OPENROUTER_API_KEY;
  if(!key) throw new ArtworkProviderError("No compatible artwork provider is configured on the server.",503);
  return generateOpenRouterArtwork(key,request.prompt,request.size,false,restoreTencentReferences(request),undefined,TENCENT_IMAGE_MODEL,
    {cloudResolution:request.cloudResolution,tencent:request.tencent,binary:true});
}
function defaults():TencentWorkerDeps {return {rpc,read,write,remove,generate,refund:refundCoins};}
async function reconcile(userId:string,worker:TencentWorkerDeps) {
  const refunds=await worker.rpc("refunds",{userId}) as {id:string;ledger:string}[];
  await Promise.allSettled(refunds.map(async ({id,ledger})=>{
    if(await worker.refund(ledger))await worker.rpc("settle",{userId,id,ledger});
  }));
  const paths=await worker.rpc("cleanup",{userId}) as Cleanup[];
  await Promise.allSettled(paths.map(async item=>{
    if(!item.path.startsWith(userId+"/"))throw new Error("Invalid cleanup scope.");
    await worker.remove(item.path);
    await worker.rpc("cleaned",{userId,...item});
  }));
}
const response=(job:DurableTencentJob)=>Response.json({id:job.id,status:job.status},{status:202,headers:{"Cache-Control":"no-store"}});
export async function existingDurableTencentJob(input:TencentInput) {
  return await rpc("existing",input) as DurableTencentJob|null;
}
/** Also invoked by scheduled maintenance, independent of Activity polling. */
export async function maintainDurableTencentJobs(userId:string){await reconcile(userId,defaults());}
export async function listDurableTencentJobs(userId:string,projectId:string,entryId?:string) {
  const jobs=await rpc("list",{userId,projectId,...(entryId?{entryId}:{})}) as DurableTencentJob[];
  await reconcile(userId,defaults()).catch(()=>{});
  return jobs.map(job=>({...job,model:TENCENT_IMAGE_MODEL}));
}
export async function durableTencentPreviewUrl(input:TencentInput) {
  const result=await rpc("preview",input) as {path:string;mime:string}|null;
  if(!result||!result.path.startsWith(input.userId+"/")||!mime.safeParse(result.mime).success)return null;
  const {data,error}=await (await bucket()).createSignedUrl(result.path,600);
  return error?null:data?.signedUrl??null;
}
export async function startDurableTencentJob(input:TencentInput,options:PrepareOptions,refs:LoadedReference[]) {
  // Build the request from already-authorised canonical artwork. API keys and user tokens are never persisted.
  let body:Blob;
  try{
    const prepared=await prepareTencentRequest(options,refs);
    body=new Blob([JSON.stringify(prepared)],{type:"application/json"});
    if(body.size>MAX_REQUEST)throw new ArtworkProviderError("Tencent reference inputs are too large.",400);
  }catch(error){
    return new Response(error instanceof ArtworkProviderError?error.message:"The Tencent request could not be prepared.",{status:400});
  }
  const started=await rpc("start",input) as StartResult;
  if("error" in started)return new Response(started.error,{status:409});
  if(!started.start)return response(started.job);
  const ref:DurableTencentRef={userId:input.userId,projectId:input.projectId,entryId:input.entryId,id:input.id,createdAt:started.job.createdAt};
  try{
    await write(started.inputPath,body);
  }catch{
    await rpc("fail",{...ref,error:"The private reference upload failed. No generation was started."}).catch(()=>{});
    return new Response("Tencent could not queue the reference images. Try again.",{status:503});
  }
  try{
    const [{start},{sparkTencentWorkflow}]=await Promise.all([import("workflow/api"),import("@/workflows/spark-tencent")]);
    await start(sparkTencentWorkflow,[ref]);
  }catch{
    // Acceptance may be ambiguous. Never submit a second paid provider request.
    console.warn("Tencent workflow dispatch was not confirmed",ref.id);
  }
  return response(started.job);
}
export async function executeDurableTencentJob(ref:DurableTencentRef,worker=defaults()) {
  let claimed=false;
  try{
    const loaded=await worker.rpc("load",ref) as LoadResult;
    if(loaded.status==="stale")return;
    if(loaded.status!=="ready"){
      await worker.rpc("fail",{...ref,error:"Artwork access changed before generation."});
      return;
    }
    const blob=await worker.read(loaded.inputPath);
    if(blob.size>MAX_REQUEST)throw new Error("Tencent request is too large.");
    const prepared=preparedSchema.parse(JSON.parse(await blob.text()));
    restoreTencentReferences(prepared);
    const reservation=await worker.rpc("reserve",ref) as Reservation;
    if(reservation.status==="stale")return;
    if(reservation.status!=="reserved"){
      await worker.rpc("fail",{...ref,error:reservation.status==="limited"?RATE_LIMITED:reservation.status==="insufficient"?NOT_ENOUGH_COINS:"Artwork access changed."});
      return;
    }
    claimed=true;
    const generated=await worker.generate(prepared);
    const format=mime.safeParse(generated.headers.get("Content-Type"));
    if(!generated.ok||!format.success)throw new Error("Unsupported Tencent image.");
    const image=await generated.blob();
    if(!image.size||image.size>MAX_RESULT)throw new Error("Tencent image is too large.");
    // Recheck permissions and attempt before storing or revealing a result.
    const current=await worker.rpc("load",ref) as LoadResult;
    if(current.status!=="ready"||current.resultPath!==loaded.resultPath)throw new Error("Artwork access or job changed.");
    await worker.write(loaded.resultPath,new Blob([image],{type:format.data}));
    const completed=await worker.rpc("complete",{...ref,mime:format.data});
    if(completed!==true)throw new Error("Tencent result could not be recorded.");
  }catch(error){
    // A lost reservation response may belong to another active worker. Leave an unconfirmed
    // claim for expiry/reconciliation; only a confirmed claimant marks a provider failure.
    if(claimed)await worker.rpc("fail",{...ref,error:error instanceof ArtworkProviderError?error.message:"Tencent did not finish this artwork. Try again."}).catch(()=>{});
    else console.warn("Tencent attempt could not be confirmed",ref.id);
  }finally{
    await reconcile(ref.userId,worker).catch(()=>{});
  }
}
