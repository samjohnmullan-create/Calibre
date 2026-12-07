import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import type {AtlasMapQueue} from "../atlas-map-queue";
const project=z.object({projectId:z.string().uuid()});
export const listAtlasMapJobs=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(project)
 .handler(async({data,context}):Promise<AtlasMapQueue>=>{
  const {durableAtlasMapEnabled,listDurableAtlasMaps}=await import("./durable-atlas-map.server");
  if(!durableAtlasMapEnabled())return {enabled:false,jobs:[]};
  const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
  if(role.error)throw Error("Atlas queue access could not be checked.");
  if(!role.data)return {enabled:false,jobs:[]};
  return {enabled:true,jobs:await listDurableAtlasMaps(context.userId,data.projectId)};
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
