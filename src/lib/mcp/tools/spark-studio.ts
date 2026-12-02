import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, fail, reply, READ, paged } from "../common";
import { recordId, requireReference } from "../world-write";
import { checkImagePath, decodeImage, MAX_IMAGE_BYTES } from "../images";
import { cloudArtworkModels, getCloudArtworkModel } from "@/lib/ek/ai/cloud-artwork-models";
import { portraitModels } from "@/lib/ek/ai/portrait-models";
import { sheetStyles } from "@/lib/ek/reference-sheet";
import { CLOTHING_OCCASIONS, CLOTHING_MATERIALS } from "@/lib/ek/clothing";
import { FIGURE_KEY } from "@/lib/ek/culture";
import { resolveAction } from "@/lib/ek/spark-modes";
import type { Property } from "@/lib/ek/api";

const enabled = ({appContext}: {appContext:{canWriteLore:boolean}}) => appContext.canWriteLore;
const paidEnabled = () => process.env.CALIBRE_MCP_PAID_GENERATION === "true";
const entryArgs = {project_id:worldIdArg,entry_id:recordId};
const approval = z.literal("one_generation").describe("Set only after the user explicitly authorizes one paid image; never retry automatically.");
const paid = {readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true} as const;
const brief = z.string().max(2000).default("");
const models = ["auto","realvisxl","cyberrealistic","nightvision","albedobase","flux-dev","qwen-edit-2509"] as const;
const cloudIds = cloudArtworkModels.map(m=>m.id);
const cloudModel = z.enum(cloudArtworkModels.map(m=>m.id) as [typeof cloudArtworkModels[number]["id"], ...typeof cloudArtworkModels[number]["id"][]]);
const clothingModels = ["openai/gpt-image-2.6-flare","sourceful/riverflow-v2.6-pro"] as const;

export function requirePaidApproval(value:unknown) {
  if(!paidEnabled()) fail("MCP paid generation is disabled. Enable CALIBRE_MCP_PAID_GENERATION on the Calibre server.");
  if(value!=="one_generation") fail("Explicit user approval for one paid generation is required.");
}
export function generationRequest(path:string,token:string,body:object,signal?:AbortSignal) {
  if(!token) fail("Sign in before generating artwork.");
  // Synthetic local Request only; no external URL fetch or bearer token forwarding.
  return new Request("https://calibreco.com.au/api/"+path,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body),signal});
}
export async function imageDraft(response:Response) {
  if(!response.ok) { await response.body?.cancel().catch(()=>{}); fail("Generation was not completed (HTTP "+response.status+"). Check Spark or the job list before retrying."); }
  if(response.status===202){
    const result=await response.json() as {id?:string,status?:string};
    return reply({job_id:result.id??null,status:result.status??"unknown",saved:false});
  }
  // Both current foreground providers return bounded SSE data. Never replay a paid request.
  const reader=response.body?.getReader();if(!reader)fail("No image result returned.");
  const decoder=new TextDecoder();let raw="",length=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>18*1024*1024)fail("Image response too large; do not retry automatically.");raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
  finally{await reader.cancel().catch(()=>{});}
  const events=raw.split(/\r?\n\r?\n/);
  for(const event of events.reverse()){
    const line=event.split(/\r?\n/).find(l=>l.startsWith("data:"));if(!line)continue;
    let frame:{type?:string,b64_json?:string};try{frame=JSON.parse(line.slice(5));}catch{continue;}
    if(!event.includes("image_generation.completed")&&!event.includes("image_edit.completed"))continue;
    if(typeof frame.b64_json!=="string")continue;
    if(frame.b64_json.length>Math.ceil(MAX_IMAGE_BYTES/3)*4)fail("Image generated but exceeds the MCP 4 MB preview limit. This request may have consumed coins; do not retry automatically.");
    const result=decodeImage(frame.b64_json);
    return {content:[{type:"text" as const,text:JSON.stringify({width:result.width,height:result.height,mime:result.mime,saved:false,note:"Review before saving. Outfit alpha and alignment require Wardrobe Studio review."})},{type:"image" as const,data:frame.b64_json,mimeType:result.mime}]};
  }
  return fail("No completed image received; do not automatically retry a paid request.");
}

const listModels=defineAppTool({
  name:"list_image_models",title:"List Calibre image models",description:"Discover configured image model IDs, supported tasks and reference capabilities. Configuration is not live health verification.",
  enabled,annotations:READ,inputSchema:{},
  handler:async(_args,ctx)=>{
    if(!ctx.appContext.canWriteLore)fail("Administrator access required.");
    return reply({paid_generation_enabled:paidEnabled(),models:[
      ...portraitModels.map(m=>({id:m.id,label:m.label,provider:"runpod",references:m.references,native_transparency:false,task:m.family==="qwen"?"edit_image":"generate_artwork",queued:true})),
      ...cloudArtworkModels.map(m=>({id:m.id,label:m.label,provider:"openrouter",max_references:m.maxReferences,native_transparency:false,task:"generate_artwork or generate_reference_sheet",price:m.price})),
      {id:"openrouter-default",label:"Configured default",provider:"openrouter",task:"generate_artwork or generate_transparent_asset (lore type determines alpha)"},
      {id:clothingModels[0],provider:"openrouter",native_transparency:true,format:"png",task:"generate_outfit"},
      {id:clothingModels[1],provider:"openrouter",native_transparency:true,format:"webp",task:"generate_outfit",trial:true},
    ],note:"Model discovery does not guarantee provider uptime or live generation success."});
  }
});
const cost=defineAppTool({
  name:"get_model_cost",title:"Get Spark coin prices",description:"Read current Spark coin prices for artwork and transparent image actions. Provider USD costs can vary; no generation is started.",
  enabled,annotations:READ,inputSchema:{project_id:worldIdArg},
  handler:async({project_id},ctx)=>{
    const db=await openOwnedWorld(ctx,project_id);const user=ctx.getUserId();if(!user)fail("Sign in first.");
    const {sparkModeOf}=await import("@/lib/ek/ai/coins.server");
    const mode=await sparkModeOf(user);
    const actions=[...new Set([resolveAction("image",mode),resolveAction("cover",mode)])];
    const {data,error}=await db.from("coin_prices").select("action,coins,label").in("action",actions);
    if(error||!data||actions.some(a=>!data.some(d=>d.action===a)))fail("Current prices unavailable.");
    return reply({mode,prices:data,artwork_action:resolveAction("cover",mode),transparent_action:resolveAction("image",mode),note:"One image per approved request. Existing account limits apply."});
  }
});
const health=defineAppTool({
  name:"get_system_health",title:"Check Spark configuration",description:"Check configured provider credentials and whether paid MCP generation is enabled; does not start GPU workers or test provider uptime.",
  enabled,annotations:READ,inputSchema:{project_id:worldIdArg},
  handler:async({project_id},ctx)=>{
    await openOwnedWorld(ctx,project_id);
    const {portraitRunpodAvailable}=await import("@/lib/ek/ai/runpod-portrait.server");
    const {qwenEditEndpoint}=await import("@/lib/ek/ai/qwen-edit.server");
    return reply({openrouter_configured:Boolean(process.env.OPENROUTER_API_KEY?.trim()),runpod_portraits_configured:portraitRunpodAvailable([]),qwen_configured:Boolean(qwenEditEndpoint()),paid_generation_enabled:paidEnabled(),live_provider_check:false});
  }
});
const gallery=defineAppTool({
  name:"list_gallery",title:"List entry artwork",description:"List gallery metadata in your own world without exposing storage paths or signed links.",
  enabled,annotations:READ,inputSchema:{...entryArgs,limit:z.number().int().min(1).max(50).default(20),offset:z.number().int().min(0).max(10000).default(0)},
  handler:async({project_id,entry_id,limit,offset},ctx)=>{
    const db=await openOwnedWorld(ctx,project_id);await requireReference(db,project_id,"lore_entries",entry_id);
    const {data,error}=await db.from("lore_gallery_images").select("id,caption,created_at").eq("project_id",project_id).eq("lore_entry_id",entry_id).order("created_at",{ascending:false}).order("id").range(offset,offset+limit);
    if(error)fail("Gallery unavailable.");return reply(paged(data,limit,offset));
  }
});
const status=defineAppTool({
  name:"get_generation_status",title:"Check queued Spark jobs",description:"Inspect your own entry's Runpod and Tencent background jobs; no new generation and no private image URLs returned.",
  enabled,annotations:{...READ,idempotentHint:false},inputSchema:entryArgs,
  handler:async({project_id,entry_id},ctx)=>{
    const db=await openOwnedWorld(ctx,project_id);await requireReference(db,project_id,"lore_entries",entry_id);
    const user=ctx.getUserId();if(!user)fail("Sign in first.");
    const {listImageJobs}=await import("@/lib/ek/ai/image-jobs.server");
    const res=await listImageJobs(user,project_id,entry_id);if(!res.ok)fail("Queue unavailable.");
    const {jobs}=await res.json() as {jobs:{id:string,model:string,status:string,createdAt:string}[]};
    return reply({jobs:jobs.map(j=>({id:j.id,model:j.model,status:j.status,created_at:j.createdAt}))});
  }
});
const artwork=defineAppTool({
  name:"generate_artwork",title:"Generate Spark artwork draft",description:"Paid: generate one lore-based artwork draft with a cloud model, the configured default, or a queued Runpod portrait. Ask the user before spending. No automatic retry or cover replacement.",
  enabled:({appContext})=>appContext.canWriteLore&&paidEnabled(),annotations:paid,
  inputSchema:{...entryArgs,approval,brief,model:z.enum(["openrouter-default",...cloudIds,...models.filter(m=>m!=="qwen-edit-2509")] as [string,...string[]]).default("openrouter-default"),request_id:z.string().uuid().describe("New UUID for this approved generation; reuse only to check the existing queued job."),framing:z.enum(["headshot","head and shoulders","chest up","waist up","full body"]).default("full body"),use_references:z.boolean().default(true)},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);requirePaidApproval(args.approval);await requireReference(db,args.project_id,"lore_entries",args.entry_id);
    const {handleArtworkRequest}=await import("@/lib/ek/ai/artwork-request.server");
    const base={project_id:args.project_id,entry_id:args.entry_id,brief:args.brief,request_id:args.request_id,stream:false};
    const cloud=getCloudArtworkModel(args.model);
    const portrait=models.includes(args.model as typeof models[number])?{model:args.model,mode:args.use_references?"reference":"generate",preset:"studio",framing:args.framing,pose:"automatic",expression:"automatic"}:undefined;
    return imageDraft(await handleArtworkRequest(generationRequest("generate-artwork",ctx.getToken()??"",{...base,...(cloud?{cloudModel:cloud.id,...(!args.use_references?{cloudReferencePaths:[]}: {})}:{}),...(portrait?{portrait,background:true}: {})},ctx.signal)));
  }
});
const transparent=defineAppTool({
  name:"generate_transparent_asset",title:"Generate transparent lore asset",description:"Paid: one transparent creature, botanical, relic or emblem draft via Calibre's existing native-alpha default. The lore type must already support transparency. Review pixels in the app; never auto-save.",
  enabled:({appContext})=>appContext.canWriteLore&&paidEnabled(),annotations:paid,inputSchema:{...entryArgs,approval,brief},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);requirePaidApproval(args.approval);
    const {data,error}=await db.from("lore_entries").select("name,type,summary,properties,body_text,cover_path").eq("project_id",args.project_id).eq("id",args.entry_id).maybeSingle();if(error||!data)fail("Entry not found.");
    const {artworkSpec}=await import("@/lib/ek/archetypes");if(!artworkSpec(data).transparent)fail("This lore type does not support transparent assets.");
    const {handleArtworkRequest}=await import("@/lib/ek/ai/artwork-request.server");
    return imageDraft(await handleArtworkRequest(generationRequest("generate-artwork",ctx.getToken()??"",{project_id:args.project_id,entry_id:args.entry_id,brief:args.brief,stream:false},ctx.signal)));
  }
});
const sheet=defineAppTool({
  name:"generate_reference_sheet",title:"Generate character reference sheet",description:"Paid: generate a single four-view reference sheet from saved lore and optional existing identity images. Returns a draft; no automatic saving.",
  enabled:({appContext})=>appContext.canWriteLore&&paidEnabled(),annotations:paid,inputSchema:{...entryArgs,approval,brief,model:cloudModel,style:z.enum(sheetStyles),use_references:z.boolean().default(true)},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);requirePaidApproval(args.approval);await requireReference(db,args.project_id,"lore_entries",args.entry_id);
    const {handleArtworkRequest}=await import("@/lib/ek/ai/artwork-request.server");
    return imageDraft(await handleArtworkRequest(generationRequest("generate-artwork",ctx.getToken()??"",{project_id:args.project_id,entry_id:args.entry_id,brief:args.brief,cloudModel:args.model,referenceSheet:args.style,...(!args.use_references?{cloudReferencePaths:[]}:{}),stream:false},ctx.signal)));
  }
});
const edit=defineAppTool({
  name:"edit_image",title:"Queue a Qwen character image edit",description:"Paid: queue one edit using the entry's existing reference images. Ask before spending; use get_generation_status instead of resubmitting.",
  enabled:({appContext})=>appContext.canWriteLore&&paidEnabled(),annotations:paid,inputSchema:{...entryArgs,approval,brief:z.string().trim().min(1).max(2000),request_id:z.string().uuid()},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);requirePaidApproval(args.approval);await requireReference(db,args.project_id,"lore_entries",args.entry_id);
    const {handleArtworkRequest}=await import("@/lib/ek/ai/artwork-request.server");
    return imageDraft(await handleArtworkRequest(generationRequest("generate-artwork",ctx.getToken()??"",{project_id:args.project_id,entry_id:args.entry_id,brief:args.brief,request_id:args.request_id,background:true,portrait:{model:"qwen-edit-2509",mode:"edit",preset:"studio",framing:"full body",pose:"automatic",expression:"automatic"}},ctx.signal)));
  }
});
const outfit=defineAppTool({
  name:"generate_outfit",title:"Generate wardrobe overlay draft",description:"Paid: create a single clothing overlay using the saved base figure and wardrobe design. Output must be reviewed for transparency and alignment in Wardrobe Studio before saving; never replaces the figure.",
  enabled:({appContext})=>appContext.canWriteLore&&paidEnabled(),annotations:paid,inputSchema:{...entryArgs,approval,brief,model:z.enum(clothingModels).default(clothingModels[0]),occasion:z.enum(CLOTHING_OCCASIONS as [string,...string[]]).default("Everyday"),material:z.enum(CLOTHING_MATERIALS as [string,...string[]]).default("Culture-led")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);requirePaidApproval(args.approval);
    const {data,error}=await db.from("lore_entries").select("properties").eq("project_id",args.project_id).eq("id",args.entry_id).maybeSingle();
    if(error||!data)fail("Entry not found.");
    const props=Array.isArray(data.properties)?data.properties as unknown as Property[]:[];
    const source=props.find(p=>p.key===FIGURE_KEY)?.value;if(!source)fail("Save a base figure first.");checkImagePath(args.project_id,source);
    // Resolve dimensions from the private canonical image, not caller-supplied dimensions.
    const {data:link,error:linkError}=await db.storage.from("project-files").createSignedUrl(source,30);
    if(linkError||!link)fail("Base figure unavailable.");
    const response=await fetch(link.signedUrl,{signal:ctx.signal,redirect:"error"});
    if(!response.ok||!response.body||Number(response.headers.get("content-length")??0)>MAX_IMAGE_BYTES)fail("Base figure exceeds MCP preview limits.");
    const reader=response.body.getReader();const chunks:Uint8Array[]=[];let total=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>MAX_IMAGE_BYTES)fail("Base figure exceeds MCP preview limits.");chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
    const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
    const {validateImage}=await import("../images");const {width,height}=validateImage(bytes);
    const ratio=width/height;const size=ratio<0.85?"1024x1536":ratio>1.2?"1536x1024":"1024x1024";
    if(args.model===clothingModels[1]&&(total>3_000_000||width<256||height<256||width>2048||height>2048||width*height>2_097_152))fail("Base figure is outside Riverflow trial limits.");
    const {handleClothingRequest}=await import("@/lib/ek/ai/clothing-request.server");
    return imageDraft(await handleClothingRequest(generationRequest("generate-clothing",ctx.getToken()??"",{project_id:args.project_id,entry_id:args.entry_id,source,size,dimensions:args.model===clothingModels[1]?{width,height}:undefined,occasion:args.occasion,material:args.material,brief:args.brief,model:args.model,stream:false},ctx.signal)));
  }
});
export const sparkStudioTools=[listModels,cost,health,gallery,status,artwork,transparent,sheet,edit,outfit];
