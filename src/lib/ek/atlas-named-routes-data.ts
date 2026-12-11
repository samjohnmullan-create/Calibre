import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import type {NamedGeographyExport} from "./atlas-named-geography-schema";
import type {NamedSites} from "./atlas-named-sites-schema";
import type {WorldPlan} from "./world-plan";
import {readGeographicRealmData} from "./geographic-realm-data";
import {readNamedSiteCatalogue} from "./atlas-named-sites-data";
import {validateNamedSiteLore} from "./atlas-named-sites";
import {namedRouteTargets} from "./atlas-named-routes";
import {readAllPages} from "./pagination";
import {publicCanonical,resolveGeographicRealms} from "./geographic-realm";
/** Read fresh caller-authorized route relationships, including dated
 * ones so that an unresolved historical route cannot become an
 * unrestricted timeless route. */
export async function readNamedRouteCatalogue(db:SupabaseClient<Database>,projectId:string,named:NamedGeographyExport,sites:NamedSites,plan:WorldPlan){
 if(!sites.approved)throw Error("Approve the current named site review before calculating routes.");
 const {targets:siteTargets}=await readNamedSiteCatalogue(db,projectId,named);
 validateNamedSiteLore(sites,named,plan,siteTargets);
 const [{entries,edges},connections]=await Promise.all([
  readGeographicRealmData(db,projectId,true),
  readAllPages(async(offset,size)=>{
   const r=await db.from("entity_relationships").select("source_id,target_id,rel_type,valid_from,valid_to").eq("project_id",projectId).eq("rel_type","connects").order("id").range(offset,offset+size-1);
   if(r.error)throw Error("Could not read current named route connections.");
   return r.data??[];
  })
 ]);
 const resolved=resolveGeographicRealms(entries,edges);
 const unassigned=entries.filter(e=>e.type==="road"&&publicCanonical(e)&&!e.realm_id&&resolved.get(e.id)?.status==="unassigned").length;
 return {targets:namedRouteTargets(entries,[...edges,...connections],named,sites),unassigned};
}
