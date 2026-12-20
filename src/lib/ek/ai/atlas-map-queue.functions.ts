import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import type {AtlasMapQueue} from "../atlas-map-queue";
import {atlasGenerationRemovalSchema} from "../atlas-generation-history";
import {fullAtlasWorldInputSchema} from "../atlas-full-world";
import {worldPlanningInputSchema} from "../world-planning-input";
import {isGlobeMapSize} from "../globe-map-format";
import {builtinStyle,isStyleRules,type StyleRules} from "../map-styles";
import {isHdSize} from "../coins";
import {atlasBenchmarkSettings} from "./atlas-map-benchmark";
import {TENCENT_IMAGE_MODEL} from "./cloud-artwork-models";
const project=z.object({projectId:z.string().uuid()});
export const listAtlasMapJobs=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(project)
 .handler(async({data,context}):Promise<AtlasMapQueue>=>{
  const {durableAtlasMapEnabled,durableAtlasFullWorldEnabled,listDurableAtlasMaps}=await import("./durable-atlas-map.server");
  if(!durableAtlasMapEnabled())return {enabled:false,jobs:[]};
  const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
  if(role.error)throw Error("Atlas queue access could not be checked.");
  if(!role.data)return {enabled:false,jobs:[]};
  return {enabled:true,fullWorldEnabled:durableAtlasFullWorldEnabled(),jobs:await listDurableAtlasMaps(context.userId,data.projectId)};
 });
export const discardAtlasMapJobs=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(project.extend({target:atlasGenerationRemovalSchema}))
 .handler(async({data,context})=>{
  try{
   const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
   if(role.error||role.data!==true)throw Error("Only current world owners and editors may delete their generation history.");
   const {durableAtlasMapEnabled,discardDurableAtlasMaps}=await import("./durable-atlas-map.server");
   if(!durableAtlasMapEnabled())throw Error("Atlas generation history is unavailable.");
   const ids=await discardDurableAtlasMaps({userId:context.userId,projectId:data.projectId},data.target);
   if(data.target.kind==="one"&&!ids.length)throw Error("This generation is unavailable, still active or waiting for its coin settlement. Refresh before retrying.");
   return {ok:true as const,ids};
  }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not delete generation history."};}
 });
export const getAtlasEdit=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(project.extend({id:z.string().uuid()}))
 .handler(async({data,context})=>{
  const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
  if(role.error||role.data!==true)throw Error("Map access unavailable.");
  const {readyAtlasEdit}=await import("./durable-atlas-map.server");
  return readyAtlasEdit({userId:context.userId,...data});
 });
export const getAtlasMapJob=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(project.extend({id:z.string().uuid()}))
 .handler(async({data,context})=>{
  try{
   const {durableAtlasMapEnabled,readyDurableAtlasMap}=await import("./durable-atlas-map.server");
   if(!durableAtlasMapEnabled())throw Error("Atlas background artwork is not enabled.");
   const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
   if(role.error||!role.data)throw Error("Map draft access is unavailable.");
   const result=await readyDurableAtlasMap({userId:context.userId,...data});
   if(!result)throw Error("This map artwork is not ready or has expired.");
   return {ok:true as const,...result};
  }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Map draft could not be opened."};}
 });

export const queueFullAtlasWorld=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(fullAtlasWorldInputSchema)
 .handler(async({data,context})=>{
  try{
   const {durableAtlasFullWorldEnabled,startDurableAtlasFullWorld}=await import("./durable-atlas-map.server");
   if(!durableAtlasFullWorldEnabled())throw Error("Full background world generation is not enabled.");
   const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
   if(role.error||!role.data)throw Error("Only world owners and editors can generate maps.");
   if(!process.env.OPENROUTER_API_KEY?.trim())throw Error("OpenRouter is not configured for map generation.");
   const {userTier,sparkModeOf}=await import("./coins.server");
   if(data.artworkModel&&data.artworkModel!==TENCENT_IMAGE_MODEL&&!atlasBenchmarkSettings(data.artworkModel,data.size))throw Error("Seedream requires a standard-resolution map.");
   const tier=await userTier(context.userId);
   if(isHdSize(data.size)&&tier<1)throw Error("High-res maps are part of the Smith plan.");
   let rules:StyleRules|null=builtinStyle(data.styleRef)?.rules??null;
   if(!rules){
    const r=await context.supabase.from("map_styles").select("rules").eq("project_id",data.projectId).eq("id",data.styleRef).maybeSingle();
    if(!r.error&&r.data&&isStyleRules(r.data.rules))rules=r.data.rules;
   }
   if(!rules)throw Error("Choose an available map style.");
   const [w,h]=data.size.split("x").map(Number),globe=isGlobeMapSize(data.size);
   const planning=worldPlanningInputSchema.parse({...data,imageDataUrl:null,aspect:w/h,globeTexture:globe,...(globe?{north:90,south:-90}:{})});
   const {prepareWorldPlanning}=await import("./world-plan-prepared.server");
   const prepared=await prepareWorldPlanning(context.supabase,planning);
   if(!prepared.ok)return prepared;
   const meta={size:data.size,styleRef:data.styleRef,brief:data.brief,regionDensity:data.regionDensity,focusEntryId:data.focusEntryId,label:data.label,...(data.artworkModel?{artworkModel:data.artworkModel}:{})};
   const response=await startDurableAtlasFullWorld({userId:context.userId,projectId:data.projectId,id:data.id},{version:2,planning:prepared.payload,meta,rules,context:data.context},await sparkModeOf(context.userId));
   if(response.status!==202)throw Error(await response.text());
   const job=await response.json() as {id:string;status:string};
   return {ok:true as const,id:job.id,status:job.status};
  }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"The background world could not be submitted."};}
 });
