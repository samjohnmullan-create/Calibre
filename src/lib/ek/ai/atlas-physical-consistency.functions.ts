import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {readNamedCatalog} from "../atlas-named-geography-data";
import {materializeNamedGeography,missingNamedContinents,missingNamedRegions} from "../atlas-named-geography";
import {readGeographicRealmData} from "../geographic-realm-data";
import {readNamedWaterCatalogue} from "../atlas-named-water-data";
import {validateNamedWaterLore} from "../atlas-named-water";
import {physicalConsistencyReport} from "../atlas-physical-consistency";
const input=z.object({projectId:z.string().uuid(),expected:z.number().int().positive()});
/** Free, read-only review of the current saved revision. No physical
 * data, lore, artwork or approved site placements are written. */
export const inspectAtlasPhysicalConsistency=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(input).handler(async({data,context})=>{
 try{
  const access=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
  if(access.error||access.data!==true)throw Error("Only current project owners and editors may inspect this draft.");
  const store=await import("./atlas-guided-draft.server");
  const row=await store.readGuidedRevision({projectId:data.projectId,userId:context.userId});
  if(!row||row.revision!==data.expected||!row.draft.physical||row.draft.approved.length!==4||!row.draft.namedGeography?.approved||row.draft.planning)throw Error("Approve named geography and the physical layers first. Refresh if the draft changed.");
  const draft=row.draft,plan=row.draft.physical,g=row.draft.namedGeography,coast=draft.request.approvedCoastlines;
  const [catalog,geo]=await Promise.all([readNamedCatalog(context.supabase,data.projectId,g.worldEntryId,coast),readGeographicRealmData(context.supabase,data.projectId)]);
  const named=materializeNamedGeography(g,coast,catalog);
  if(!named||!catalog)throw Error("Reviewed named world geography is unavailable.");
  let water=draft.namedWater,waterNotice:string|null=null;
  if(water?.approved){
   try{const {targets}=await readNamedWaterCatalogue(context.supabase,data.projectId,named);validateNamedWaterLore(water,named.realmId,plan,targets);}
   catch{water=undefined;waterNotice="Water identities no longer match current lore or could not be verified. Refresh their review before trusting drainage results.";}
  }else{water=undefined;waterNotice="Review named water identities to check their downstream connections.";}
  const report=physicalConsistencyReport(plan,named,water,geo.entries,geo.edges);
  return {ok:true as const,report:{...report,waterNotice,missingContinents:missingNamedContinents(g,catalog).map(e=>({entryId:e.id,name:e.name})),missingAreas:missingNamedRegions(g,catalog).map(t=>({entryId:t.entry.id,name:t.entry.name}))}};
 }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not inspect the physical geography."};}
});
