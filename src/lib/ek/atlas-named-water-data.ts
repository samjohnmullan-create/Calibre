import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import type {NamedGeographyExport} from "./atlas-named-geography-schema";
import {readGeographicRealmData} from "./geographic-realm-data";
import {readNamedBodies} from "./atlas-named-geography-data";
import {publicCanonical,resolveGeographicRealms} from "./geographic-realm";
import {namedWaterTargets,waterFeatureKind} from "./atlas-named-water";
export async function readNamedWaterCatalogue(db:SupabaseClient<Database>,projectId:string,named:NamedGeographyExport){
 const {entries,edges}=await readGeographicRealmData(db,projectId);
 const resolved=resolveGeographicRealms(entries,edges),ids=new Set<string>();
 const waters=entries.filter(e=>publicCanonical(e)&&waterFeatureKind(e));
 for(const e of waters)if(e.realm_id===named.realmId||resolved.get(e.id)?.realmId===named.realmId){
  ids.add(e.id);for(const id of resolved.get(e.id)?.ancestors??[])ids.add(id);
 }
 const bodies=await readNamedBodies(db,projectId,[...ids]);
 const targets=namedWaterTargets(entries,edges,named,bodies);
 const unassigned=waters.filter(e=>!e.realm_id&&resolved.get(e.id)?.status==="unassigned").length;
 return {targets,unassigned};
}
