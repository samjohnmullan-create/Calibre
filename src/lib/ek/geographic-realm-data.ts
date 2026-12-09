import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import {readAllPages} from "./pagination";
import {effectiveAtlasLore,geographicLoreTypes,permanentLocation,publicCanonical,resolveGeographicRealms,type LocationEdge} from "./geographic-realm";
type DB=SupabaseClient<Database>;
/** Read all caller-visible pages before resolving world assignments. */
export async function readGeographicRealmData(db:DB,projectId:string,includeOtherTypes=false){
 const [entries,edges]=await Promise.all([
  readAllPages(async(offset,size)=>{
   let query=db.from("lore_entries").select("id,type,name,realm_id,summary,is_secret,properties,start_year,end_year").eq("project_id",projectId);
   if(!includeOtherTypes)query=query.in("type",[...geographicLoreTypes]);
   const r=await query.order("id").range(offset,offset+size-1);if(r.error)throw Error("Could not read geographic lore.");return r.data??[];
  }),
  readAllPages(async(offset,size)=>{
   const r=await db.from("entity_relationships").select("source_id,target_id,rel_type,valid_from,valid_to").eq("project_id",projectId).eq("rel_type","located_within").is("valid_from",null).is("valid_to",null).order("id").range(offset,offset+size-1);
   if(r.error)throw Error("Could not read world relationships.");return r.data??[];
  })
 ]);
 return {entries,edges};
}
export async function readResolvedAtlasLore(db:DB,projectId:string,includeOtherTypes=false){
 const {entries,edges}=await readGeographicRealmData(db,projectId,includeOtherTypes);
 return effectiveAtlasLore(entries,edges);
}
/** Fill only missing realms of a newly connected source and its
 * descendants. Keep existing assignments and report review cases.
 * A synchronization error never misreports the saved link as failed. */
export async function syncGeographicLocation(db:DB,projectId:string,edge:LocationEdge){
 if(!permanentLocation(edge))return {updated:0,needsReview:false,failed:false};
 let updated=0;
 try{
  const {entries,edges}=await readGeographicRealmData(db,projectId);
  const source=entries.find(e=>e.id===edge.source_id);
  if(!source||!publicCanonical(source)||source.type==="world")return {updated:0,needsReview:false,failed:false};
  const resolved=resolveGeographicRealms(entries,edges),groups=new Map<string,string[]>();
  let needsReview=false;
  for(const entry of entries){
   const r=resolved.get(entry.id);
   if(!r||!r.ancestors.has(source.id)||entry.type==="world")continue;
   if(r.status==="ambiguous"||r.status==="conflict"||r.status==="unassigned")needsReview=true;
   if(r.status!=="inherited"||!r.realmId||entry.realm_id!==null)continue;
   const ids=groups.get(r.realmId)??[];ids.push(entry.id);groups.set(r.realmId,ids);
  }
  for(const [realmId,ids] of groups)for(let offset=0;offset<ids.length;offset+=100){
   const r=await db.from("lore_entries").update({realm_id:realmId}).eq("project_id",projectId).is("realm_id",null).in("id",ids.slice(offset,offset+100)).eq("is_secret",false).select("id");
   if(r.error)throw Error("Could not synchronize geographic world assignments.");
   updated+=r.data?.length??0;
  }
  return {updated,needsReview,failed:false};
 }catch{return {updated,needsReview:true,failed:true};}
}
