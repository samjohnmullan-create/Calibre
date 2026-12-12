import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {guidedDraftSchema} from "../atlas-guided-draft";
import {materializeNamedGeography} from "../atlas-named-geography";
import {readNamedCatalog} from "../atlas-named-geography-data";
import {readNamedWaterCatalogue} from "../atlas-named-water-data";
import {namedWaterChanges,refreshNamedWater,reviseNamedWater,validateNamedWaterLore,waterCandidates,assertNoDuplicateWaterBindings} from "../atlas-named-water";
import {materializeLoreBindings} from "../atlas-lore-bindings";
import {regionPayloadBytes} from "../atlas-region-vectors";
const input=z.object({projectId:z.string().uuid(),expected:z.number().int().positive(),action:z.discriminatedUnion("kind",[
 z.object({kind:z.literal("status")}),z.object({kind:z.literal("refresh")}),
 z.object({kind:z.literal("approve"),allowUnresolved:z.boolean()}),z.object({kind:z.literal("reopen")}),
 z.object({kind:z.literal("assign"),entryId:z.string().uuid(),indices:z.array(z.number().int().min(0).max(39)).max(20)})
])});
/** Identity-only review; never calls a paid image/text model or changes
 * approved physical terrain, artwork, named-site or route geometry. */
export const reviewNamedAtlasWater=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(input).handler(async({data,context})=>{
 try{
  const canEdit=async()=>{const r=await context.supabase.rpc("can_edit_project",{_project:data.projectId});if(r.error||r.data!==true)throw Error("Only current project owners and editors may review named waters.");};
  await canEdit();
  const store=await import("./atlas-guided-draft.server"),scope={projectId:data.projectId,userId:context.userId};
  const row=await store.readGuidedRevision(scope);
  if(!row||row.revision!==data.expected||!row.draft.physical||row.draft.approved.length!==4||!row.draft.namedGeography?.approved||row.draft.planning)throw Error("Approve named geography and physical layers first. Refresh if the draft changed.");
  const draft=row.draft,plan=row.draft.physical,g=row.draft.namedGeography,coast=draft.request.approvedCoastlines;
  const catalog=await readNamedCatalog(context.supabase,data.projectId,g.worldEntryId,coast),named=materializeNamedGeography(g,coast,catalog);
  if(!named)throw Error("Reviewed named world geography is unavailable.");
  const {targets,unassigned}=await readNamedWaterCatalogue(context.supabase,data.projectId,named);
  const statusFor=(water:typeof draft.namedWater)=>({...namedWaterChanges(water,targets,plan),unassigned,eligibleIds:targets.map(t=>t.entry.id),candidates:targets.map(t=>({entryId:t.entry.id,multipart:t.multipart,items:waterCandidates(t,plan).map(({geometry:_,...c})=>c)}))});
  if(data.action.kind==="status")return {ok:true as const,status:statusFor(draft.namedWater),current:null};
  let water=draft.namedWater;
  if(data.action.kind==="refresh")water=refreshNamedWater(plan,named.realmId,targets,water);
  else{
   if(!water)throw Error("Match the named water catalogue first.");
   if(data.action.kind==="reopen")water={...water,approved:false};
   else{
    validateNamedWaterLore(water,named.realmId,plan,targets);
    if(data.action.kind==="assign")water=reviseNamedWater(water,targets,plan,data.action.entryId,data.action.indices);
    else{
     const missing=water.items.filter(i=>!i.shapes.length).length;
     if(missing&&!data.action.allowUnresolved)throw Error(missing+" named waters are unresolved. Explicitly defer them before approval.");
     water={...water,approved:true};
     assertNoDuplicateWaterBindings(water,draft.namedSites,materializeLoreBindings(draft));
    }
   }
  }
  const next=guidedDraftSchema.parse({...draft,namedWater:water,error:null});
  if(regionPayloadBytes(next)>500000)throw Error("The named water catalogue exceeds the remaining saved-draft storage budget. Existing geometry and identities are unchanged.");
  await canEdit();
  const current=await store.appendGuidedRevision(scope,row.revision,next);
  return {ok:true as const,status:statusFor(water),current};
 }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not review named waters."};}
});
