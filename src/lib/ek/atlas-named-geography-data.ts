import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import type {ApprovedCoastlines} from "./approved-coastlines";
import {readGeographicRealmData} from "./geographic-realm-data";
import {namedCatalog,type NamedCatalog} from "./atlas-named-geography";
import {proposeAuthoredRegions} from "./atlas-authored-region-frames";
import type {NamedGeography} from "./atlas-named-geography-schema";
export async function readNamedCatalog(db:SupabaseClient<Database>,projectId:string,worldId:string|null,coast:ApprovedCoastlines){
 const {entries,edges}=await readGeographicRealmData(db,projectId);
 return namedCatalog(entries,edges,worldId,coast);
}

export async function readNamedBodies(db:SupabaseClient<Database>,projectId:string,ids:readonly string[]){
 const unique=[...new Set(ids)],bodies=new Map<string,string>();
 for(let i=0;i<unique.length;i+=40){
  const r=await db.from("lore_entries").select("id,body_text").eq("project_id",projectId).eq("is_secret",false).in("id",unique.slice(i,i+40));
  if(r.error)throw Error("Could not read geographic coordinate descriptions.");
  for(const e of r.data??[])bodies.set(e.id,e.body_text??"");
 }
 return bodies;
}
export async function recoverAuthoredNamedRegions(db:SupabaseClient<Database>,projectId:string,g:NamedGeography,catalog:NamedCatalog,coast:ApprovedCoastlines,maxBytes:number){
 const ids=[...g.assignments.map(a=>a.entryId),...catalog.regions.filter(t=>t.parentEntryId&&t.kind!=="marine"&&!g.areas.some(a=>a.entryId===t.entry.id)).map(t=>t.entry.id)];
 return proposeAuthoredRegions(g,catalog,coast,await readNamedBodies(db,projectId,ids),maxBytes);
}
