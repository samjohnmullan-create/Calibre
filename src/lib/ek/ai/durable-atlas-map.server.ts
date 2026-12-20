import { ATLAS_TERRAIN_ONLY } from "../world-artwork-prompt";
import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {ATLAS_MAX_RESULT,atlasMapQueueMetaSchema,atlasMapSizes,atlasWorldArtworkModelSchema,type AtlasMapJob,type AtlasMapQueueMeta,type AtlasMapBaseMeta} from "../atlas-map-queue";
import {isHdSize,NOT_ENOUGH_COINS,RATE_LIMITED} from "../coins";
import type {SparkMode} from "../spark-modes";
import {removableAtlasStatuses,type AtlasGenerationRemoval} from "../atlas-generation-history";
import {TENCENT_IMAGE_MODEL,TENCENT_ASPECT_RATIOS,TENCENT_RESOLUTIONS} from "./cloud-artwork-models";
import {ArtworkProviderError,generateOpenRouterArtwork} from "./openrouter-artwork.server";
import {refundCoins} from "./coins.server";
import {atlasBenchmarkSettings} from "./atlas-map-benchmark";
import {WorldPlanningFailure} from "./world-planning-failure.server";
import {editInfoSchema,type EditInfo} from "../atlas-map-queue";
import {ATLAS_FINAL_GPT} from "../atlas-final-artwork";
import {isGptAtlasRenderer,gptRenderQuality,validDrawRenderSize} from "../atlas-render-model";
import {imageSize} from "image-size";
const BUCKET="calibre-spark-atlas",MAX_INPUT=18*1024*1024;
const mime=z.enum(["image/png","image/jpeg","image/webp"]);
const worldSchema=z.object({version:z.literal(1),prompt:z.string().min(1).max(500000),size:z.enum(atlasMapSizes),
 aspectRatio:z.enum(TENCENT_ASPECT_RATIOS),resolution:z.enum(TENCENT_RESOLUTIONS),artworkModel:atlasWorldArtworkModelSchema.optional(),
 guide:z.object({mime,data:z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/).max(16*1024*1024)})});
const editSchema=z.object({
 version:z.literal(3),prompt:z.string().min(1).max(500000),size:z.union([z.enum(atlasMapSizes),z.literal("3840x1920")]),
 edit:editInfoSchema,refs:z.array(z.object({path:z.string(),label:z.string(),mime,data:z.string().min(1)})).min(1).max(3),
}).refine(p=>isGptAtlasRenderer(p.edit.model)&&(p.edit.kind!=="draw-land"||p.refs.length>=2));
const preparedSchema=z.union([worldSchema,editSchema]);
type WorldRequest=z.infer<typeof worldSchema>;
type Prepared=z.infer<typeof preparedSchema>;
type Scope={userId:string;projectId:string;id:string};
export type AtlasMapRef=Scope&{createdAt:string};
type StartResult={job:AtlasMapJob;start:false}|{job:AtlasMapJob;start:true;inputPath:string}|{error:string};
type Load={status:"ready";inputPath:string;resultPath:string;fullWorld?:boolean;phase?:"planning"|"rendering";mode?:SparkMode;meta?:unknown}|{status:"stale"|"denied"};
type Reserve={status:"reserved"|"stale"|"denied"|"limited"|"insufficient"};
type Cleanup={id:string;kind:"input"|"result";path:string};
export type AtlasMapWorker={rpc:(operation:string,args:Record<string,unknown>)=>Promise<unknown>;read:(path:string)=>Promise<Blob>;write:(path:string,blob:Blob)=>Promise<void>;remove:(path:string)=>Promise<void>;generate:(p:Prepared)=>Promise<Response>;refund:(ledger:string)=>Promise<boolean>};
export const durableAtlasMapEnabled=()=>process.env.CALIBRE_DURABLE_ATLAS==="1";
export const durableAtlasFullWorldEnabled=()=>durableAtlasMapEnabled()&&process.env.CALIBRE_DURABLE_ATLAS_FULL_WORLD==="1";
async function admin(){return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;}
async function rpc(operation:string,args:Record<string,unknown>){
 const {data,error}=await (await admin()).rpc("calibre_spark_atlas_queue",{operation,args});
 if(error)throw Error("Atlas background storage is temporarily unavailable.");
 return data;
}
async function bucket(){return (await admin()).storage.from(BUCKET);}
async function write(path:string,blob:Blob){const {error}=await (await bucket()).upload(path,blob,{contentType:blob.type,cacheControl:"0",upsert:false});if(error)throw Error("Atlas private storage upload failed.");}
async function read(path:string){const {data,error}=await (await bucket()).download(path);if(error||!data)throw Error("Atlas background input is unavailable.");return data;}
async function remove(path:string){const {error}=await (await bucket()).remove([path]);if(error)throw Error("Atlas private storage cleanup failed.");}
async function generate(p:Prepared){
 const key=process.env.OPENROUTER_API_KEY?.trim();if(!key)throw new ArtworkProviderError("OpenRouter is not configured.",503);
 if(p.version===3){
  const {model,quality,kind}=p.edit;
  if(!isGptAtlasRenderer(model)||!p.refs)throw Error("Invalid edit.");
  const refs=p.refs.map(({path,label,mime,data})=>({path,label,image:new Blob([new Uint8Array(Buffer.from(data,"base64"))],{type:mime})}));
  const native=kind==="draw-land"&&model===ATLAS_FINAL_GPT&&quality!=="draft";
  return generateOpenRouterArtwork(key,p.prompt,p.size,false,refs,undefined,native?undefined:model,
    native?{map:true,binary:true,legacyModel:ATLAS_FINAL_GPT,nativeAtlasFinal:true,quality:gptRenderQuality(quality)}
          :{map:true,binary:true,atlasEdit:true,quality:gptRenderQuality(quality)});
 }
 const image=new Blob([new Uint8Array(Buffer.from(p.guide.data,"base64"))],{type:p.guide.mime});
 if(!image.size||image.size>12*1024*1024)throw Error("Invalid stored geography guide.");
 const model=p.artworkModel??TENCENT_IMAGE_MODEL;
 if(model!==TENCENT_IMAGE_MODEL&&!atlasBenchmarkSettings(model,p.size))throw new ArtworkProviderError("Seedream requires a standard-resolution map.",400);
 // Jobs queued before the terrain rule may already carry a complete prompt.
 const prompt=p.prompt.includes(ATLAS_TERRAIN_ONLY)?p.prompt:p.prompt+"\n\n"+ATLAS_TERRAIN_ONLY;
 return generateOpenRouterArtwork(key,prompt,p.size,false,[{path:"map-reference",label:"Physical geography guide",image}],undefined,model,model===TENCENT_IMAGE_MODEL?{map:true,binary:true,cloudResolution:p.resolution,tencent:{aspectRatio:p.aspectRatio}}:{map:true,binary:true,mapBenchmark:true});
}
const defaults=():AtlasMapWorker=>({rpc,read,write,remove,generate,refund:refundCoins});
const own=(path:string,ref:Scope)=>path.startsWith(ref.userId+"/"+ref.id+"/");
async function reconcile(userId:string,worker:AtlasMapWorker){
 const refunds=await worker.rpc("refunds",{userId}) as {id:string;ledger:string}[];
 await Promise.allSettled(refunds.map(async ({id,ledger})=>{if(await worker.refund(ledger))await worker.rpc("settle",{userId,id,ledger});}));
 const paths=await worker.rpc("cleanup",{userId}) as Cleanup[];
 await Promise.allSettled(paths.map(async p=>{if(!p.path.startsWith(userId+"/"+p.id+"/"))throw Error("Invalid cleanup scope.");await worker.remove(p.path);await worker.rpc("cleaned",{userId,...p});}));
}
/** Also invoked by the scheduled maintenance worker; no provider calls. */
export async function maintainDurableAtlasMaps(userId:string){await reconcile(userId,defaults());}
export async function listDurableAtlasMaps(userId:string,projectId:string){
 const jobs=await rpc("list",{userId,projectId}) as AtlasMapJob[];
 await reconcile(userId,defaults()).catch(()=>{});
 if(!jobs.length)return jobs;
 const {data,error}=await (await admin()).from("calibre_spark_atlas_jobs").select("id,edit:meta->edit").eq("user_id",userId).eq("project_id",projectId).in("id",jobs.map(j=>j.id));
 if(error)throw Error("Atlas render history unavailable.");
 return jobs.map(job=>{
  const edit=editInfoSchema.safeParse(data?.find(row=>row.id===job.id)?.edit);
  return edit.success?{...job,edit:edit.data}:job;
 });
}
/** Caller already checked current project edit access. Atomic predicates
 * preserve active jobs and any unresolved billing ledger, even on a race.
 * This table contains temporary jobs only, not imported Atlas maps. */
export async function expireAtlasGenerationRows(db:SupabaseClient,scope:Omit<Scope,"id">,target:AtlasGenerationRemoval){
 let q=db.from("calibre_spark_atlas_jobs").update({status:"expired"})
  .eq("user_id",scope.userId).eq("project_id",scope.projectId)
  .in("status",removableAtlasStatuses(target)).is("ledger",null).is("planning_ledger",null);
 if(target.kind==="one")q=q.eq("id",target.id);
 const {data,error}=await q.select("id");
 if(error)throw Error("Could not delete Atlas generation history.");
 return (data??[]).map(row=>String(row.id));
}
export async function discardDurableAtlasMaps(scope:Omit<Scope,"id">,target:AtlasGenerationRemoval){
 await reconcile(scope.userId,defaults()).catch(()=>{});
 const ids=await expireAtlasGenerationRows(await admin(),scope,target);
 // Existing cleanup respects the late-worker grace period and marks storage
 // removal only after a successful private-bucket deletion.
 await reconcile(scope.userId,defaults()).catch(()=>{});
 return ids;
}
export async function readyDurableAtlasMap(scope:Scope){
 const result=await rpc("preview",scope) as {path:string;mime:string;meta:AtlasMapQueueMeta}|null;
 if(!result||!own(result.path,scope)||!mime.safeParse(result.mime).success)return null;
 const meta=atlasMapQueueMetaSchema.parse(result.meta);
 const {data,error}=await (await bucket()).createSignedUrl(result.path,180);
 return error||!data?null:{url:data.signedUrl,mime:result.mime,meta,maxBytes:ATLAS_MAX_RESULT};
}
export async function readyAtlasEdit(scope:Scope){
 const result=await rpc("preview",scope) as {path:string;mime:string;meta:{edit?:unknown}}|null;
 if(!result||!own(result.path,scope)||!mime.safeParse(result.mime).success)return null;
 const edit=editInfoSchema.parse(result.meta.edit);
 const {data,error}=await (await bucket()).createSignedUrl(result.path,180);
 return error||!data?null:{url:data.signedUrl,mime:result.mime,edit,maxBytes:ATLAS_MAX_RESULT};
}
export async function startAtlasEdit(scope:Scope,mode:SparkMode,edit:EditInfo,label:string,size:string,prompt:string,references:{path:string;label:string;image:Blob}[]){
 if(!durableAtlasMapEnabled())return new Response("Background rendering is disabled.",{status:503});
 try{
  const refs=await Promise.all(references.map(async({path,label,image})=>({path,label,mime:image.type,data:Buffer.from(await image.arrayBuffer()).toString("base64")})));
  const parsed=editSchema.parse({version:3,prompt,size,edit,refs});
  const body=new Blob([JSON.stringify(parsed)],{type:"application/json"});
  if(body.size>MAX_INPUT)return new Response("References exceed the background limit. Use inline rendering.",{status:413});
  return await enqueueAtlasMap(scope,{size,label,edit},mode,body,false);
 }catch{return new Response("Could not prepare the render. Check Spark Activity before retrying.",{status:400});}
}
export async function startDurableAtlasMap(scope:Scope,meta:AtlasMapQueueMeta,mode:SparkMode,prompt:string,guide:Blob,aspectRatio:WorldRequest["aspectRatio"],resolution:WorldRequest["resolution"]){
 if(!durableAtlasMapEnabled())return new Response("Background Atlas artwork is not enabled.",{status:503});
 let body:Blob;
 try{
  const parsed=atlasMapQueueMetaSchema.parse(meta);
  if(!guide.size||guide.size>12*1024*1024)throw Error("Invalid guide");
  const prepared=preparedSchema.parse({version:1,prompt,size:parsed.size,aspectRatio,resolution,...(parsed.artworkModel?{artworkModel:parsed.artworkModel}:{}),guide:{mime:guide.type,data:Buffer.from(await guide.arrayBuffer()).toString("base64")}});
  body=new Blob([JSON.stringify(prepared)],{type:"application/json"});if(body.size>MAX_INPUT)throw Error("Input too large");
 }catch{return new Response("The background map request could not be prepared.",{status:400});}
 return enqueueAtlasMap(scope,meta,mode,body,false);
}
export async function startDurableAtlasFullWorld(scope:Scope,raw:unknown,mode:SparkMode){
 if(!durableAtlasFullWorldEnabled())return new Response("Full background world generation is not enabled.",{status:503});
 try{
  const {parseFullAtlasInput}=await import("./atlas-full-world.server");
  const input=parseFullAtlasInput(raw,scope.projectId),body=new Blob([JSON.stringify(input)],{type:"application/json"});
  if(body.size>MAX_INPUT)throw Error("Input too large");
  return await enqueueAtlasMap(scope,input.meta,mode,body,true);
 }catch{return new Response("The background world request could not be prepared. Check Activity before retrying.",{status:400});}
}
async function enqueueAtlasMap(scope:Scope,meta:AtlasMapBaseMeta|AtlasMapQueueMeta|{size:string;label:string;edit:EditInfo},mode:SparkMode,body:Blob,fullWorld:boolean){
 let started:StartResult;
 try{started=await rpc("start",{...scope,meta,mode,hd:isHdSize(meta.size),...(fullWorld?{fullWorld:true}:{})}) as StartResult;}catch{return new Response("Background storage is unavailable. Check Activity before retrying.",{status:503});}
 if("error" in started)return new Response(started.error,{status:409});
 const response=()=>Response.json({id:started.job.id,status:started.job.status},{status:202,headers:{"Cache-Control":"no-store"}});
 if(!started.start)return response();
 const ref:AtlasMapRef={...scope,createdAt:started.job.createdAt};
 try{if(!own(started.inputPath,ref))throw Error("Invalid input scope.");await write(started.inputPath,body);}
 catch{await rpc("fail",{...ref,error:"The private geography upload failed. No artwork generation was started."}).catch(()=>{});return new Response("Could not upload the geography. Check Activity before retrying.",{status:503});}
 try{const {start}=await import("workflow/api");
  if(fullWorld){const {sparkAtlasFullWorldWorkflow}=await import("@/workflows/spark-atlas-full-world");await start(sparkAtlasFullWorldWorkflow,[ref]);}
  else{const {sparkAtlasMapWorkflow}=await import("@/workflows/spark-atlas-map");await start(sparkAtlasMapWorkflow,[ref]);}
 }
 catch{console.warn("Atlas workflow dispatch was not confirmed",ref.id);}
 return response();
}
export async function executeDurableAtlasMap(ref:AtlasMapRef,worker=defaults()){
 let claimed=false;
 try{
  const loaded=await worker.rpc("load",ref) as Load;
  if(loaded.status==="stale")return;
  if(loaded.status!=="ready"){await worker.rpc("fail",{...ref,error:"Map access changed before rendering."});return;}
  if(!own(loaded.inputPath,ref)||!own(loaded.resultPath,ref))throw Error("Invalid job storage scope.");
  if(loaded.fullWorld&&loaded.phase!=="rendering")return;
  const blob=await worker.read(loaded.inputPath);if(blob.size>MAX_INPUT)throw Error("Invalid stored map input.");
  const raw:unknown=JSON.parse(await blob.text());
  let prepared=loaded.fullWorld?null:preparedSchema.parse(raw);
  const reserve=await worker.rpc("reserve",ref) as Reserve;
  if(reserve.status==="stale")return;
  if(reserve.status!=="reserved"){await worker.rpc("fail",{...ref,error:reserve.status==="limited"?RATE_LIMITED:reserve.status==="insufficient"?NOT_ENOUGH_COINS:"Map access or subscription changed."});return;}
  claimed=true;
  if(!prepared){const {prepareFullAtlasArtwork}=await import("./atlas-full-world.server");prepared=preparedSchema.parse(prepareFullAtlasArtwork(raw,loaded.meta,ref.projectId));}
  const response=await worker.generate(prepared),format=mime.safeParse(response.headers.get("Content-Type"));
  if(!response.ok||!format.success)throw Error("Unsupported map image.");
  const image=await response.blob();if(!image.size||image.size>ATLAS_MAX_RESULT)throw Error("Map result exceeds storage limit.");
  if(prepared.version===3){
   const {width,height,type}=imageSize(new Uint8Array(await image.arrayBuffer()));
   if(!width||!height||!type||!["jpg","png","webp"].includes(type)||width*height>16777216||
      (prepared.edit.kind==="draw-land"?!validDrawRenderSize(prepared.edit.model,width,height,prepared.edit.quality):
       Math.abs(Math.log((width/height)/(Number(prepared.size.split("x")[0])/Number(prepared.size.split("x")[1]))))>=.04))
     throw Error("Invalid render dimensions.");
  }
  const current=await worker.rpc("load",ref) as Load;
  if(current.status!=="ready"||current.resultPath!==loaded.resultPath)throw Error("Map access or job changed.");
  await worker.write(loaded.resultPath,new Blob([image],{type:format.data}));
  if(await worker.rpc("complete",{...ref,mime:format.data})!==true)throw Error("Map completion could not be recorded.");
 }catch(e){
  if(claimed)await worker.rpc("fail",{...ref,error:e instanceof ArtworkProviderError?e.message:"Atlas could not finish this map artwork. Check Activity before starting a new generation."}).catch(()=>{});
  else console.warn("Atlas map attempt could not be confirmed",ref.id);
 }finally{await reconcile(ref.userId,worker).catch(()=>{});}
}

/** First stage holds its planning ledger until artwork completes. A failed
 * full-world job can reconcile both charges without paying for a discarded plan. */
export async function executeDurableAtlasPlanning(ref:AtlasMapRef,worker=defaults(),plan=async(raw:unknown,mode:SparkMode,projectId:string)=>(await import("./atlas-full-world.server")).planFullAtlas(raw,mode,projectId)):Promise<boolean>{
 let claimed=false;
 try{
  const loaded=await worker.rpc("load",ref) as Load;
  if(loaded.status==="stale")return false;
  if(loaded.status!=="ready"){await worker.rpc("fail",{...ref,error:"World access changed before planning."});return false;}
  if(!loaded.fullWorld||!own(loaded.inputPath,ref)||!own(loaded.resultPath,ref))throw Error("Invalid full-world scope.");
  if(loaded.phase==="rendering")return true;
  if(loaded.phase!=="planning"||(loaded.mode!=="lite"&&loaded.mode!=="thinking"))throw Error("Invalid planning stage.");
  const blob=await worker.read(loaded.inputPath);if(blob.size>MAX_INPUT)throw Error("Invalid stored world input.");
  const raw:unknown=JSON.parse(await blob.text());
  const reserve=await worker.rpc("reserve_plan",ref) as Reserve;
  if(reserve.status==="stale")return false;
  if(reserve.status!=="reserved"){await worker.rpc("fail",{...ref,error:reserve.status==="limited"?RATE_LIMITED:reserve.status==="insufficient"?NOT_ENOUGH_COINS:"World planning access or subscription changed."});return false;}
  claimed=true;
  const meta=await plan(raw,loaded.mode,ref.projectId);
  try{if(await worker.rpc("planned",{...ref,meta})!==true)throw Error("Plan handoff not accepted.");}
  catch{throw new WorldPlanningFailure("save","The geography was generated, but Atlas could not save it to the original job. No artwork was requested.");}
  return true;
 }catch(e){
  if(claimed){
   const known=e instanceof WorldPlanningFailure?e:null;
   console.warn("Atlas planning failed",{jobId:ref.id,code:known?.code??"internal"});
   await worker.rpc("fail",{...ref,error:known?.message??"Atlas encountered an unexpected planning error. No artwork was requested. Check Activity before starting another generation."}).catch(()=>{});
  }
  else console.warn("Atlas planning attempt could not be confirmed",ref.id);
  return false;
 }finally{await reconcile(ref.userId,worker).catch(()=>{});}
}
