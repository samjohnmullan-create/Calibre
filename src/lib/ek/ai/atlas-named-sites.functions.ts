import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {guidedDraftSchema} from "../atlas-guided-draft";
import {materializeNamedGeography} from "../atlas-named-geography";
import {readNamedCatalog} from "../atlas-named-geography-data";
import {readNamedSiteCatalogue} from "../atlas-named-sites-data";
import {namedSiteChanges,proposeNamedSites,reviseNamedSite,validateNamedSiteLore} from "../atlas-named-sites";
import {regionPayloadBytes} from "../atlas-region-vectors";
const point=z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)]);
const input=z.object({projectId:z.string().uuid(),expected:z.number().int().positive(),action:z.discriminatedUnion("kind",[
 z.object({kind:z.literal("status")}),z.object({kind:z.literal("refresh")}),
 z.object({kind:z.literal("approve"),allowUnresolved:z.boolean()}),z.object({kind:z.literal("reopen")}),
 z.object({kind:z.literal("position"),entryId:z.string().uuid(),point:point.nullable()})
])});
/** All site operations are local calculations using the caller's project
 * permissions and immutable revision checks. No Spark or coin charge.
 * Geographic pin edits do not invalidate the label-free base artwork. */
export const reviewNamedAtlasSites=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(input).handler(async({data,context})=>{
 try{
  const role=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
  if(role.error||role.data!==true)throw Error("Only current project owners and editors may review named sites.");
  const store=await import("./atlas-guided-draft.server"),scope={projectId:data.projectId,userId:context.userId};
  const row=await store.readGuidedRevision(scope);
  if(!row||row.revision!==data.expected||!row.draft.physical||row.draft.approved.length!==4||!row.draft.namedGeography?.approved||row.draft.planning)throw Error("Review the saved named geography and physical layers first. Refresh if the draft changed.");
  const draft=row.draft,physical=row.draft.physical,g=row.draft.namedGeography,coast=draft.request.approvedCoastlines;
  const catalog=await readNamedCatalog(context.supabase,data.projectId,g.worldEntryId,coast);
  const named=materializeNamedGeography(g,coast,catalog);
  if(!named||!catalog)throw Error("Named world geography is unavailable.");
  const {targets,unassigned}=await readNamedSiteCatalogue(context.supabase,data.projectId,named);
  const changes=namedSiteChanges(draft.namedSites,targets,physical);
  const missingContinents=catalog.continents.filter(c=>!named.continents.some(a=>a.entryId===c.id)).map(c=>c.name);
  const missingAreas=catalog.regions.filter(r=>!named.areas.some(a=>a.entryId===r.entry.id)).map(r=>r.entry.name);
  const eligibleIds=targets.map(t=>t.entry.id);
  const status={...changes,unassigned,missingContinents,missingAreas,eligibleIds};
  if(data.action.kind==="status")return {ok:true as const,status,current:null};
  let sites=draft.namedSites;
  if(data.action.kind==="refresh"){
   sites=proposeNamedSites(physical,named,targets,sites);
  }else{
   if(!sites)throw Error("Generate the live site review first.");
   if(data.action.kind==="reopen")sites={...sites,approved:false};
   else{
    validateNamedSiteLore(sites,named,physical,targets);
    if(data.action.kind==="position")sites=reviseNamedSite(sites,targets,physical,data.action.entryId,data.action.point);
    else{
     const missing=sites.items.filter(s=>!s.point).length;
     if(missing&&!data.action.allowUnresolved)throw Error(missing+" locations remain unresolved. Explicitly review and defer them before approval.");
     sites={...sites,approved:true};
    }
   }
  }
  const next=guidedDraftSchema.parse({...draft,namedSites:sites,...(draft.namedRoutes&&data.action.kind!=="approve"?{namedRoutes:{...draft.namedRoutes,approved:false}}:{}),error:null});
  if(regionPayloadBytes(next)>500000)throw Error("This named-site catalogue exceeds the remaining saved-draft storage budget. Existing geography and positions are unchanged.");
  const confirm=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
  if(confirm.error||confirm.data!==true)throw Error("Your project editing permission changed.");
  const current=await store.appendGuidedRevision(scope,row.revision,next);
  return {ok:true as const,status:{...namedSiteChanges(sites,targets,physical),unassigned,missingContinents,missingAreas,eligibleIds},current};
 }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not review named geographic sites."};}
});
