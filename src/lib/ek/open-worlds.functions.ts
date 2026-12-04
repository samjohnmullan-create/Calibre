import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import type {SupabaseClient} from "@supabase/supabase-js";
import {publicationDraft} from "@/lib/ek/open-worlds";
const id=z.string().uuid();
const input=z.discriminatedUnion("operation",[
 z.object({operation:z.literal("load"),projectId:id}).strict(),
 z.object({operation:z.literal("preview"),projectId:id,draft:publicationDraft}).strict(),
 z.object({operation:z.literal("publish"),projectId:id,draft:publicationDraft,visibility:z.enum(["public","link","members"]),digest:z.string().regex(/^[0-9a-f]{64}$/),expectedRevision:id.nullable()}).strict(),
 z.object({operation:z.literal("private"),projectId:id,expectedRevision:id}).strict(),
 z.object({operation:z.literal("rotate"),projectId:id,expectedRevision:id}).strict()
]);
export const manageOpenWorld=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(input).handler(async({data,context})=>{
 try{
  const {ownerPublication,ownerView,preparePublication,savePublication,changePublication}=await import("./open-worlds.server");
  const caller=context.supabase as unknown as SupabaseClient;
  const {db,current}=await ownerPublication(caller,context.userId,data.projectId);
  if(data.operation==="load")return {ok:true as const,publication:ownerView(current)};
  if(data.operation==="preview"){const p=await preparePublication(caller,data.projectId,data.draft);return {ok:true as const,preview:{digest:p.digest,reader:p.reader}};}
  if(data.operation==="publish")return {ok:true as const,publication:await savePublication(caller,data.projectId,current,data.draft,data.visibility,data.digest,data.expectedRevision)};
  return {ok:true as const,publication:await changePublication(db,current,data.expectedRevision,data.operation)};
 }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Publication unavailable."};}
});
