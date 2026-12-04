import {z} from "zod";
import {defineAppTool,openOwnedWorld} from "../access";
import {fail,reply,READ,worldIdArg,type Db} from "../common";
import {recordId,expectedVersion,checkVersion,EDIT,WRITE} from "../world-write";
import {MAX_IMAGE_BYTES,validateImage,encodeImage,decodeImage} from "../images";
import {isWorldArtworkPath} from "@/lib/ek/artwork-reference";
import {identitySlots,setIdentityValue} from "@/lib/ek/character-identity";
import {SPECIES_VISUAL_KEY,VISUAL_CATEGORIES,readSpeciesVisuals,setSpeciesVisuals} from "@/lib/ek/species-visual-library";
import {readRaces} from "@/lib/ek/species-races";
import {checkedCollection} from "./character-workspace";
import {REFERENCE_SHEET_PREFIX} from "@/lib/ek/reference-sheet";
import type {Property} from "@/lib/ek/api";
import type {Json} from "@/integrations/supabase/types";

const enabled=({appContext}:{appContext:{canWriteLore:boolean}})=>appContext.canWriteLore;
const target={project_id:worldIdArg,entry_id:recordId,expected_updated_at:expectedVersion};
const scope={project_id:worldIdArg,entry_id:recordId};
const identityKeys=["_identity_face","_identity_body","_identity_profile","_identity_back"] as const;
const artworkKeys=["Figure image","Clothing image","Banner image","Token image",...identityKeys] as const;
const slotKeys=["cover",...artworkKeys] as const;
type Slot=typeof slotKeys[number];
type Entry={id:string;type:string;name:string;cover_path:string|null;properties:Json;body:Json|null;updated_at:string};
function properties(p:Json):Property[]{
  if(!Array.isArray(p)||!p.every(v=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&typeof v.key==="string"&&typeof v.value==="string"))fail("Unsupported artwork properties; review this lore entry first.");
  return p as unknown as Property[];
}
async function entry(db:Db,projectId:string,id:string):Promise<Entry>{
  const {data,error}=await db.from("lore_entries").select("id,type,name,cover_path,properties,body,updated_at").eq("project_id",projectId).eq("id",id).maybeSingle();
  if(error||!data)fail("Lore entry unavailable in your world.");
  return data;
}
async function gallery(db:Db,projectId:string,entryId:string,id:string){
  const {data,error}=await db.from("lore_gallery_images").select("id,lore_entry_id,caption,storage_path,created_at").eq("project_id",projectId).eq("lore_entry_id",entryId).eq("id",id).maybeSingle();
  if(error||!data)fail("Artwork is unavailable in this entry's gallery.");
  return data;
}
function worldPath(projectId:string,path:string){
  if(!isWorldArtworkPath(projectId,path))fail("Artwork does not belong to this world.");
  return path;
}
function slotPath(row:Entry,slot:Slot){
  if(slot==="cover")return row.cover_path;
  return properties(row.properties).find(p=>p.key===slot)?.value??null;
}
async function verifyObject(db:Db,projectId:string,path:string){
  worldPath(projectId,path);
  const {data,error}=await db.storage.from("project-files").createSignedUrl(path,30);
  if(error||!data?.signedUrl)fail("The stored artwork is unavailable.");
  return data.signedUrl;
}
async function imageResponse(response:Response,signal?:AbortSignal){
  if(!response.ok||!response.body||Number(response.headers.get("content-length")??0)>MAX_IMAGE_BYTES){await response.body?.cancel().catch(()=>{});fail("Image unavailable or exceeds the 4 MB MCP preview limit.");}
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];
  let size=0;
  try{while(true){if(signal?.aborted)fail("Image read cancelled.");const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>MAX_IMAGE_BYTES)fail("Image exceeds the 4 MB MCP preview limit.");chunks.push(r.value);}}
  finally{await reader.cancel().catch(()=>{});}
  const bytes=Buffer.concat(chunks);
  return {bytes,...validateImage(bytes)};
}
async function imageFromPath(db:Db,projectId:string,path:string,signal?:AbortSignal){
  return imageResponse(await fetch(await verifyObject(db,projectId,path),{signal,redirect:"error"}),signal);
}
function preview(image:Awaited<ReturnType<typeof imageResponse>>,metadata:Record<string,unknown>){
  return {content:[{type:"text" as const,text:JSON.stringify({...metadata,width:image.width,height:image.height,mime:image.mime})},{type:"image" as const,data:encodeImage(image.bytes),mimeType:image.mime}]};
}
export const inspectArtwork=defineAppTool({
  name:"inspect_entry_artwork",title:"Inspect current lore artwork and reference assignments",description:"Owner administrator only. Read artwork slots, identity pins, approved species reference classifications and gallery IDs. Storage URLs and paths are not returned. Use get_owned_artwork to inspect individual images.",
  enabled,annotations:READ,inputSchema:{...scope,offset:z.number().int().min(0).max(10000).default(0),limit:z.number().int().min(1).max(50).default(30)},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await entry(db,args.project_id,args.entry_id);
    const {data,error}=await db.from("lore_gallery_images").select("id,caption,storage_path,created_at").eq("project_id",args.project_id).eq("lore_entry_id",args.entry_id).order("created_at",{ascending:false}).order("id").range(args.offset,args.offset+args.limit);
    if(error)fail("Gallery unavailable.");
    const all=(data??[]).filter(g=>isWorldArtworkPath(args.project_id,g.storage_path)),items=all.slice(0,args.limit);
    const p=properties(old.properties);
    return reply({entry_id:old.id,updated_at:old.updated_at,slots:slotKeys.map(slot=>{const path=slotPath(old,slot);return {slot,assigned:!!path,gallery_id:items.find(g=>g.storage_path===path)?.id??null};}),gallery:items.map(g=>({id:g.id,caption:g.caption,created_at:g.created_at,slots:slotKeys.filter(s=>slotPath(old,s)===g.storage_path),species_reference:readSpeciesVisuals(p).filter(v=>v.path===g.storage_path).map(({path,...v})=>v)[0]??null})),next_offset:(data??[]).length>args.limit?args.offset+args.limit:null});
  }
});
const source=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("slot"),entry_id:recordId,slot:z.enum(slotKeys)}).strict(),
  z.object({kind:z.literal("gallery"),entry_id:recordId,image_id:recordId}).strict(),
  z.object({kind:z.literal("map_asset"),asset_id:recordId}).strict()
]);
export const getOwnedArtwork=defineAppTool({
  name:"get_owned_artwork",title:"Read assigned artwork or historical map asset",description:"Owner administrator only. Preview a current artwork slot, exact gallery image or historical map asset in this world. Up to 4 MB; no arbitrary URL, storage path or cross-world access.",
  enabled,annotations:READ,inputSchema:{project_id:worldIdArg,source},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),s=args.source;
    let path:string|null=null;
    if(s.kind==="slot")path=slotPath(await entry(db,args.project_id,s.entry_id),s.slot);
    else if(s.kind==="gallery"){await entry(db,args.project_id,s.entry_id);path=(await gallery(db,args.project_id,s.entry_id,s.image_id)).storage_path;}
    else{
      const {data,error}=await db.from("map_assets").select("storage_path").eq("project_id",args.project_id).eq("id",s.asset_id).maybeSingle();
      if(error||!data)fail("Map asset unavailable in this world.");path=data.storage_path;
    }
    if(!path)fail("This artwork slot is empty.");
    return preview(await imageFromPath(db,args.project_id,path,ctx.signal),{source:s});
  }
});
export const assignArtwork=defineAppTool({
  name:"assign_lore_artwork",title:"Assign existing gallery artwork as cover or identity reference",description:"Owner administrator only. Select an existing image from the same lore entry as its cover or character identity pin. Null image_id clears the selected assignment. Keeps existing gallery artwork and previous image bytes, preserves unrelated properties and requires explicit approval and current entry version.",
  enabled,annotations:EDIT,inputSchema:{...target,slot:z.enum(["cover",...identityKeys]),image_id:recordId.nullable(),approval:z.literal("assign_approved_artwork")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await entry(db,args.project_id,args.entry_id);
    checkVersion(old.updated_at,args.expected_updated_at);
    if(args.approval!=="assign_approved_artwork")fail("Explicit artwork approval required.");
    if(args.slot!=="cover"&&!["character","ruler"].includes(old.type))fail("Identity pins are available only for character or ruler lore.");
    let path:string|null=null;
    if(args.image_id){path=(await gallery(db,args.project_id,args.entry_id,args.image_id)).storage_path;await verifyObject(db,args.project_id,path);}
    const patch=args.slot==="cover"?{cover_path:path}:{properties:setIdentityValue(properties(old.properties),args.slot,path??"")};
    const {data,error}=await db.from("lore_entries").update(patch).eq("project_id",args.project_id).eq("id",args.entry_id).eq("updated_at",args.expected_updated_at).select("id,name,type,updated_at").maybeSingle();
    if(error||!data)fail("Entry changed or artwork could not be assigned.");
    return reply({entry:data,slot:args.slot,gallery_id:args.image_id});
  }
});
const speciesClassification=z.object({category:z.enum(VISUAL_CATEGORIES),raceId:recordId.or(z.literal("")),sex:z.string().max(100),lifeStage:z.string().max(100),notes:z.string().max(300)}).strict();
export const classifySpeciesArtwork=defineAppTool({
  name:"classify_species_artwork",title:"Approve or unapprove a species visual reference",description:"Owner administrator only. Classify a same-entry species gallery image by anatomy category, race, sex, life stage and notes so Spark uses it as biological context. Null classification removes approval without deleting artwork. Preserves other classifications.",
  enabled,annotations:EDIT,inputSchema:{...target,image_id:recordId,classification:speciesClassification.nullable(),approval:z.literal("change_species_reference")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await entry(db,args.project_id,args.entry_id);
    checkVersion(old.updated_at,args.expected_updated_at);
    if(old.type!=="species")fail("Choose a species entry.");
    if(args.approval!=="change_species_reference")fail("Explicit reference approval required.");
    const image=await gallery(db,args.project_id,args.entry_id,args.image_id),path=worldPath(args.project_id,image.storage_path);
    const p=properties(old.properties),existing=checkedCollection(p,SPECIES_VISUAL_KEY,readSpeciesVisuals),c=args.classification;
    if(c?.raceId&&!readRaces(p).some(r=>r.id===c.raceId))fail("Choose a race belonging to this species.");
    if(c)await verifyObject(db,args.project_id,path);
    const next=[...existing.filter(v=>v.path!==path),...(c?[{path,...c}]:[])];
    const {data,error}=await db.from("lore_entries").update({properties:setSpeciesVisuals(p,next)}).eq("project_id",args.project_id).eq("id",args.entry_id).eq("updated_at",args.expected_updated_at).select("id,name,updated_at").maybeSingle();
    if(error||!data)fail("Entry changed or reference classification could not be saved.");
    return reply({entry:data,image_id:args.image_id,approved:!!c});
  }
});
/** Existing caption conventions are used as structured scene and reference identities.
 * Generic captions must not impersonate specialist workflow metadata. */
export function protectedCaption(value:string){
  return value.startsWith(REFERENCE_SHEET_PREFIX)||/^(scene studio|life stage|identity|anatomy|scientific plate|species anatomy|reference sheet)(\s*·|\s*$|\s+reference|\s+diagram)/i.test(value.trim());
}
export const setGalleryCaption=defineAppTool({
  name:"update_gallery_caption",title:"Edit an ordinary gallery caption",description:"Owner administrator only. Update one ordinary image caption using its exact previous caption for concurrency protection. Specialist storyboard, reference-sheet, historical or identity captions remain managed by their own studios.",
  enabled,annotations:EDIT,inputSchema:{...scope,image_id:recordId,expected_caption:z.string().max(1000),caption:z.string().trim().max(500)},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);await entry(db,args.project_id,args.entry_id);
    const old=await gallery(db,args.project_id,args.entry_id,args.image_id);
    if(old.caption!==args.expected_caption)fail("Caption changed. Read the current gallery.");
    if(protectedCaption(old.caption)||protectedCaption(args.caption))fail("Use the specialist studio for structured artwork captions.");
    const {data,error}=await db.from("lore_gallery_images").update({caption:args.caption}).eq("project_id",args.project_id).eq("lore_entry_id",args.entry_id).eq("id",args.image_id).eq("caption",args.expected_caption).select("id,caption,created_at").maybeSingle();
    if(error||!data)fail("Gallery caption changed or could not be saved.");
    return reply({image:data});
  }
});
/** Gallery-only removal is intentionally conservative: never physically delete storage
 * here, and never detach artwork still used by an entry's specialist data. */
export function ensureUnlinked(row:Entry,path:string,imageId:string,caption:string){
  if(protectedCaption(caption)||row.cover_path===path||JSON.stringify(row.properties).includes(path)||JSON.stringify(row.properties).includes(imageId)||JSON.stringify(row.body).includes(path)||JSON.stringify(row.body).includes(imageId))fail("Artwork is linked to a cover, document or specialist studio. Remove those links in Forge & Ink first.");
}
export const unlinkGalleryImage=defineAppTool({
  name:"remove_unlinked_gallery_image",title:"Remove one unused gallery listing",description:"Destructive. Owner administrator only. Remove one explicitly approved unlinked ordinary gallery record after checking the current entry version and exact caption. Never deletes the underlying file or detaches canonical references. Linked and specialist images require their existing studio workflows.",
  enabled,annotations:EDIT,inputSchema:{...target,image_id:recordId,expected_caption:z.string().max(1000),approval:z.literal("remove_one_gallery_listing")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),old=await entry(db,args.project_id,args.entry_id);
    checkVersion(old.updated_at,args.expected_updated_at);
    if(args.approval!=="remove_one_gallery_listing")fail("Explicit gallery removal approval required.");
    const image=await gallery(db,args.project_id,args.entry_id,args.image_id);
    if(image.caption!==args.expected_caption)fail("Caption changed. Read the gallery again.");
    ensureUnlinked(old,worldPath(args.project_id,image.storage_path),image.id,image.caption);
    const {data,error}=await db.from("lore_gallery_images").delete().eq("project_id",args.project_id).eq("lore_entry_id",args.entry_id).eq("id",args.image_id).eq("caption",args.expected_caption).eq("storage_path",image.storage_path).select("id").maybeSingle();
    if(error||!data)fail("Gallery listing changed or was not removed.");
    return reply({image_id:data.id,removed:true,file_retained:true});
  }
});
type CompletedJob={id:string;status:string;model?:string;imageUrl?:string|null;authenticatedPreview?:boolean;sheet?:unknown};
async function imageJob(db:Db,args:{project_id:string;entry_id:string;job_id:string},userId:string,signal?:AbortSignal){
  await entry(db,args.project_id,args.entry_id);
  const allowed=await db.rpc("can_edit_project",{_project:args.project_id});
  if(allowed.error||!allowed.data)fail("World editing permission required.");
  const api=await import("@/lib/ek/ai/image-jobs.server");
  const response=await api.listImageJobs(userId,args.project_id,args.entry_id,args.job_id);
  if(!response.ok)fail("Spark image queue unavailable.");
  const result=await response.json() as {jobs?:CompletedJob[]};
  let job=result.jobs?.find(j=>j.id===args.job_id);
  if(!job){const sheets=await api.listTencentImageJobs(userId,args.project_id,args.entry_id);job=sheets.find(j=>j.id===args.job_id);}
  if(!job||job.status!=="completed"||!job.imageUrl)fail("Completed image job is unavailable or expired.");
  if(job.authenticatedPreview){
    // Legacy Tencent results are read using all verified owner/project/entry predicates.
    const image=(await import("@/lib/ek/ai/tencent-jobs.server")).tencentJobs().result({id:args.job_id,userId,projectId:args.project_id,entryId:args.entry_id});
    if(!image)fail("Temporary image is unavailable.");
    return {...validateImage(image.result),bytes:image.result,model:job.model??null,sheet:!!job.sheet};
  }
  // The URL comes only from the existing server-side, user-scoped result adapter.
  // It is not accepted as tool input or returned to the client.
  const url=new URL(job.imageUrl);
  if(url.protocol!=="https:"||url.username||url.password)fail("Invalid private result URL.");
  const image=await imageResponse(await fetch(url,{signal,redirect:"error"}),signal);
  return {...image,model:job.model??null,sheet:!!job.sheet};
}
export const listCompletedArtwork=defineAppTool({
  name:"list_owned_image_jobs",title:"List image jobs including queued reference sheets",description:"Owner administrator only. Read owned artwork and reference-sheet jobs without exposing signed URLs. Use preview_completed_image_job for completed drafts.",
  enabled,annotations:READ,inputSchema:scope,
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id);await entry(db,args.project_id,args.entry_id);
    const allowed=await db.rpc("can_edit_project",{_project:args.project_id});
    if(allowed.error||!allowed.data)fail("World editing permission required.");
    const userId=ctx.getUserId();if(!userId)fail("Sign in first.");
    const api=await import("@/lib/ek/ai/image-jobs.server");
    const response=await api.listImageJobs(userId,args.project_id,args.entry_id);
    if(!response.ok)fail("Image job list unavailable.");
    const r=await response.json() as {jobs?:Array<{id:string;model?:string;status:string;createdAt:string}>};
    const sheets=(await api.listTencentImageJobs(userId,args.project_id,args.entry_id)).filter(j=>j.sheet);
    return reply({jobs:[...(r.jobs??[]).map(j=>({id:j.id,model:j.model??null,status:j.status,created_at:j.createdAt,reference_sheet:false})),...sheets.map(j=>({id:j.id,model:j.model,status:j.status,created_at:j.createdAt,reference_sheet:true}))]});
  }
});
export const previewImageJob=defineAppTool({
  name:"preview_completed_image_job",title:"Inspect a completed Spark image draft",description:"Owner administrator only. Read an existing completed image job by exact ID. Does not generate, retry, charge coins or save anything. Up to 4 MB.",
  enabled,annotations:READ,inputSchema:{...scope,job_id:recordId},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),userId=ctx.getUserId();if(!userId)fail("Sign in first.");
    const image=await imageJob(db,args,userId,ctx.signal);
    return preview(image,{job_id:args.job_id,model:image.model,reference_sheet:image.sheet,saved:false});
  }
});
export const saveImageJob=defineAppTool({
  name:"save_completed_image_job",title:"Save one approved completed Spark draft to gallery",description:"Owner administrator only. Save an already generated completed draft to the same entry's gallery with a stable new image UUID. Explicit approval required. No regeneration, spending, overwrite or automatic cover assignment. Use a normal caption; reference-sheet drafts get a reserved label.",
  enabled,annotations:WRITE,inputSchema:{...scope,job_id:recordId,image_id:recordId,caption:z.string().trim().max(500),approval:z.literal("save_one_image_job")},
  handler:async(args,ctx)=>{
    const db=await openOwnedWorld(ctx,args.project_id),userId=ctx.getUserId();if(!userId)fail("Sign in first.");
    if(args.approval!=="save_one_image_job")fail("Explicit save approval required.");
    if(protectedCaption(args.caption))fail("Use an ordinary gallery caption.");
    await entry(db,args.project_id,args.entry_id);
    const find=()=>db.from("lore_gallery_images").select("id,caption,created_at,storage_path").eq("project_id",args.project_id).eq("lore_entry_id",args.entry_id).eq("id",args.image_id).maybeSingle();
    const existing=await find();
    if(existing.error)fail("Gallery unavailable.");
    if(existing.data)return reply({image_id:existing.data.id,caption:existing.data.caption,already_exists:true});
    const image=await imageJob(db,args,userId,ctx.signal);
    const path=args.project_id+"/gallery/"+args.entry_id+"/assistant-job-"+crypto.randomUUID()+"."+image.ext;
    const bucket=db.storage.from("project-files");
    const upload=await bucket.upload(path,image.bytes,{contentType:image.mime,upsert:false});
    if(upload.error)fail("Could not upload the completed draft.");
    const caption=image.sheet?REFERENCE_SHEET_PREFIX+(args.caption||"Spark draft"):args.caption;
    const {data,error}=await db.from("lore_gallery_images").insert({id:args.image_id,project_id:args.project_id,lore_entry_id:args.entry_id,caption,storage_path:path}).select("id,caption,created_at").single();
    if(!error&&data)return reply({image:data,width:image.width,height:image.height,saved:true,already_exists:false});
    const saved=await find();
    if(!saved.error&&saved.data?.storage_path!==path)await bucket.remove([path]);
    if(saved.data)return reply({image_id:saved.data.id,caption:saved.data.caption,already_exists:true});
    fail("Could not confirm gallery save. Check the same image ID before retrying.");
  }
});
export const mediaWorkspaceTools=[inspectArtwork,getOwnedArtwork,assignArtwork,classifySpeciesArtwork,setGalleryCaption,unlinkGalleryImage,listCompletedArtwork,previewImageJob,saveImageJob];
