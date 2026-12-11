import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {guidedDraftSchema} from "../atlas-guided-draft";
import {materializeNamedGeography} from "../atlas-named-geography";
import {readNamedCatalog} from "../atlas-named-geography-data";
import {readNamedRouteCatalogue} from "../atlas-named-routes-data";
import {namedRouteChanges,proposeNamedRoutes,deferNamedRoute,validateNamedRouteLore,assertNoDuplicateRouteBindings} from "../atlas-named-routes";
import {materializeLoreBindings} from "../atlas-lore-bindings";
import {regionPayloadBytes} from "../atlas-region-vectors";
const input=z.object({projectId:z.string().uuid(),expected:z.number().int().positive(),action:z.discriminatedUnion("kind",[
 z.object({kind:z.literal("status")}),z.object({kind:z.literal("refresh")}),
 z.object({kind:z.literal("approve"),allowUnresolved:z.boolean()}),z.object({kind:z.literal("reopen")}),
 z.object({kind:z.literal("defer"),entryId:z.string().uuid()})
])});
/** Reviewable, deterministic route proposals. No paid model, automatic
 * lore mutation, or change to the accepted artwork or physical geometry. */
export const reviewNamedAtlasRoutes=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(input).handler(async({data,context})=>{
 try{
  const canEdit=async()=>{const r=await context.supabase.rpc("can_edit_project",{_project:data.projectId});if(r.error||r.data!==true)throw Error("Only current project owners and editors may review named routes.");};
  await canEdit();
  const store=await import("./atlas-guided-draft.server"),scope={projectId:data.projectId,userId:context.userId};
  const row=await store.readGuidedRevision(scope);
  if(!row||row.revision!==data.expected||!row.draft.physical||row.draft.approved.length!==4||!row.draft.namedGeography?.approved||!row.draft.namedSites?.approved||row.draft.planning)throw Error("Approve the current named geography and site review first. Refresh if the draft changed.");
  const draft=row.draft,plan=row.draft.physical,g=row.draft.namedGeography,sites=row.draft.namedSites,coast=draft.request.approvedCoastlines;
  const catalog=await readNamedCatalog(context.supabase,data.projectId,g.worldEntryId,coast),named=materializeNamedGeography(g,coast,catalog);
  if(!named)throw Error("Reviewed named world geography is unavailable.");
  const {targets,unassigned}=await readNamedRouteCatalogue(context.supabase,data.projectId,named,sites,plan);
  const statusFor=(routes:typeof draft.namedRoutes)=>({...namedRouteChanges(routes,targets,plan),unassigned,eligibleIds:targets.map(t=>t.entry.id)});
  if(data.action.kind==="status")return {ok:true as const,status:statusFor(draft.namedRoutes),current:null};
  let routes=draft.namedRoutes;
  if(data.action.kind==="refresh")routes=proposeNamedRoutes(plan,named,targets,routes);
  else{
   if(!routes)throw Error("Calculate the named route proposals first.");
   if(data.action.kind==="reopen")routes={...routes,approved:false};
   else{
    validateNamedRouteLore(routes,named,plan,targets);
    if(data.action.kind==="defer")routes=deferNamedRoute(routes,data.action.entryId);
    else{
     const missing=routes.items.filter(r=>!r.geometry).length;
     if(missing&&!data.action.allowUnresolved)throw Error(missing+" named routes are unresolved. Explicitly defer them before approval.");
     routes={...routes,approved:true};
     assertNoDuplicateRouteBindings(routes,materializeLoreBindings(draft));
    }
   }
  }
  const next=guidedDraftSchema.parse({...draft,namedRoutes:routes,error:null});
  if(regionPayloadBytes(next)>500000)throw Error("The route catalogue exceeds the remaining saved-draft storage budget. Existing routes are unchanged.");
  await canEdit();
  const current=await store.appendGuidedRevision(scope,row.revision,next);
  return {ok:true as const,status:statusFor(routes),current};
 }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not review named routes."};}
});
