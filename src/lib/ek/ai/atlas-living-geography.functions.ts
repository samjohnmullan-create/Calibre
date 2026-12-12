import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {readNamedCatalog} from "../atlas-named-geography-data";
import {materializeNamedGeography} from "../atlas-named-geography";
import {readGeographicRealmData} from "../geographic-realm-data";
import {readAllPages} from "../pagination";
import {readNamedSiteCatalogue} from "../atlas-named-sites-data";
import {validateNamedSiteLore} from "../atlas-named-sites";
import {readNamedRouteCatalogue} from "../atlas-named-routes-data";
import {validateNamedRouteLore} from "../atlas-named-routes";
import {readNamedWaterCatalogue} from "../atlas-named-water-data";
import {validateNamedWaterLore} from "../atlas-named-water";
import {buildLivingGeography,guidedLivingAnchors} from "../atlas-living-geography";
const input=z.object({projectId:z.string().uuid(),expected:z.number().int().positive()});
/** Read current public lore and reviewed geometry; no Spark charge, no
 * generated range, new marker, geography revision or lore mutation. */
export const inspectAtlasLivingGeography=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(input).handler(async({data,context})=>{
 try{
  const access=await context.supabase.rpc("can_edit_project",{_project:data.projectId});
  if(access.error||access.data!==true)throw Error("Only current project owners and editors may inspect this draft.");
  const store=await import("./atlas-guided-draft.server"),row=await store.readGuidedRevision({projectId:data.projectId,userId:context.userId});
  if(!row||row.revision!==data.expected||!row.draft.physical||row.draft.approved.length!==4||!row.draft.namedGeography?.approved||row.draft.planning)throw Error("Approve named geography and physical layers first. Refresh if the draft changed.");
  const draft=row.draft,plan=row.draft.physical,g=row.draft.namedGeography,coast=draft.request.approvedCoastlines;
  const [catalog,geo,links]=await Promise.all([
   readNamedCatalog(context.supabase,data.projectId,g.worldEntryId,coast),
   readGeographicRealmData(context.supabase,data.projectId,true),
   readAllPages(async(offset,size)=>{
    const r=await context.supabase.from("entity_relationships").select("source_id,target_id,rel_type,valid_from,valid_to").eq("project_id",data.projectId).in("rel_type",["inhabits","resides_in","located_within","migrates_along"]).order("id").range(offset,offset+size-1);
    if(r.error)throw Error("Could not read living geography relationships.");return r.data??[];
   })
  ]);
  const named=materializeNamedGeography(g,coast,catalog);
  if(!named)throw Error("Reviewed named geography is unavailable.");
  let sites=draft.namedSites,routes=draft.namedRoutes,water=draft.namedWater;const notices:string[]=[];
  if(sites?.approved){try{const {targets}=await readNamedSiteCatalogue(context.supabase,data.projectId,named);validateNamedSiteLore(sites,named,plan,targets);}catch{sites=undefined;notices.push("Some reviewed site identities are stale or unavailable; refresh the site review.");}}
  if(routes?.approved){try{if(!sites?.approved)throw Error("Sites need review.");const {targets}=await readNamedRouteCatalogue(context.supabase,data.projectId,named,sites,plan);validateNamedRouteLore(routes,named,plan,targets);}catch{routes=undefined;notices.push("Some route identities need review before they can supply migration references.");}}
  if(water?.approved){try{const {targets}=await readNamedWaterCatalogue(context.supabase,data.projectId,named);validateNamedWaterLore(water,named.realmId,plan,targets);}catch{water=undefined;notices.push("Some water identities need review before they can supply habitat references.");}}
  const report=buildLivingGeography(geo.entries,[...geo.edges,...links],guidedLivingAnchors(plan,named,sites,routes,water),named.worldEntryId,named.realmId);
  return {ok:true as const,report,notices};
 }catch(e){return {ok:false as const,error:e instanceof Error?e.message:"Could not inspect living geography."};}
});
