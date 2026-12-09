import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import type {ApprovedCoastlines} from "./approved-coastlines";
import {readGeographicRealmData} from "./geographic-realm-data";
import {namedCatalog} from "./atlas-named-geography";
export async function readNamedCatalog(db:SupabaseClient<Database>,projectId:string,worldId:string|null,coast:ApprovedCoastlines){
 const {entries,edges}=await readGeographicRealmData(db,projectId);
 return namedCatalog(entries,edges,worldId,coast);
}
