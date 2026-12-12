import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {readAllPages} from "../pagination";
import {readNamedBodies} from "../atlas-named-geography-data";
import {isGeographicLore,publicCanonical,resolveGeographicRealms} from "../geographic-realm";
import {materializeLoreBindings} from "../atlas-lore-bindings";
import {buildWorldInspector} from "../atlas-world-inspector";
const input=z.object({projectId:z.string().uuid(),expected:z.number().int().positive()});
/** Inspect the current caller-owned draft at any stage. Read the live
 * catalogue once, including all pages, and run deterministic checks.
 * No generation request, persistence, or automatic geometry edits. */
export const inspectAtlasWorld=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(input).handler(async({data,context})=>{
 try{
  const access=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
  if(access.error||access.data!==true)throw Error("Only current project owners and editors may inspect this draft.");
  const store=await import("./atlas-guided-draft.server"),scope={projectId:data.projectId,userId:context.userId},row=await store.readGuidedRevision(scope);
  if(!row||row.revision!==data.expected||row.draft.planning)throw Error("Refresh the saved draft before inspecting current geography.");
  const draft=row.draft,worldId=draft.request.focusEntryId;
  if(!worldId)throw Error("Choose a world from lore to inspect its geographic catalogue.");
  const [entries,edges]=await Promise.all([
   readAllPages(async(offset,size)=>{
    const r=await context.supabase.from("lore_entries").select("id,name,type,realm_id,summary,properties,is_secret,start_year,end_year").eq("project_id",data.projectId).order("id").range(offset,offset+size-1);
    if(r.error)throw Error("Could not read the complete current lore catalogue.");return r.data??[];
   }),
   readAllPages(async(offset,size)=>{
    const r=await context.supabase.from("entity_relationships").select("source_id,target_id,rel_type,valid_from,valid_to").eq("project_id",data.projectId).in("rel_type",["located_within","connects","inhabits","resides_in","migrates_along"]).order("id").range(offset,offset+size-1);
    if(r.error)throw Error("Could not read the complete current geographic relationships.");return r.data??[];
   })
  ]);
  const world=entries.find(e=>e.id===worldId&&e.type==="world"&&publicCanonical(e));
  if(!world?.realm_id)throw Error("The selected world needs a canonical public identity and an explicit realm.");
  const resolved=resolveGeographicRealms(entries,edges);
  const bodies=draft.physical&&draft.namedGeography?.approved&&draft.approved.length===4?await readNamedBodies(context.supabase,data.projectId,entries.filter(e=>isGeographicLore(e.type)&&publicCanonical(e)&&(e.realm_id===world.realm_id||resolved.get(e.id)?.realmId===world.realm_id)).map(e=>e.id)):new Map<string,string>();
  const report=buildWorldInspector({worldId,coast:draft.request.approvedCoastlines,coastlineLocked:draft.coastlineLocked,physical:draft.physical,physicalApproved:draft.approved.length===4,geography:draft.namedGeography,sites:draft.namedSites,routes:draft.namedRoutes,water:draft.namedWater,bindings:materializeLoreBindings(draft,true),bindingsApproved:draft.loreBindings?.approved},entries,edges,bodies);
  // Do not present a report for a draft superseded during the reads.
  const latest=await store.readGuidedRevision(scope);
  if(latest?.revision!==row.revision)throw Error("The saved draft changed during inspection. Refresh the report.");
  return {ok:true as const,revision:row.revision,report};
 }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not inspect this world."};}
});
