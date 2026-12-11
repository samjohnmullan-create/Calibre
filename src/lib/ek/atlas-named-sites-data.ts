import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import type {NamedGeographyExport} from "./atlas-named-geography-schema";
import {readGeographicRealmData} from "./geographic-realm-data";
import {readNamedBodies} from "./atlas-named-geography-data";
import {resolveGeographicRealms,publicCanonical} from "./geographic-realm";
import {namedSiteTargets} from "./atlas-named-sites";
/** Read current caller-visible geography, not a cached initial import.
 * Body queries are bounded and only include this world's public canonical
 * entries and relevant ancestors. No description bodies leave this reader. */
export async function readNamedSiteCatalogue(db:SupabaseClient<Database>,projectId:string,named:NamedGeographyExport){
 const {entries,edges}=await readGeographicRealmData(db,projectId);
 const resolved=resolveGeographicRealms(entries,edges);
 const scoped=entries.filter(e=>publicCanonical(e)&&(e.realm_id===named.realmId||resolved.get(e.id)?.realmId===named.realmId));
 const ids=new Set(scoped.map(e=>e.id));
 const bodies=await readNamedBodies(db,projectId,[...ids]);
 const targets=namedSiteTargets(entries,edges,named,bodies);
 const unassigned=entries.filter(e=>publicCanonical(e)&&(e.type==="settlement"||e.type==="landmark")&&!e.realm_id&&resolved.get(e.id)?.status==="unassigned").length;
 return {targets,unassigned};
}
