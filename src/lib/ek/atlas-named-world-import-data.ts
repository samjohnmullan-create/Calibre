import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import type {WorldPlan} from "./world-plan";
import {readGeographicRealmData} from "./geographic-realm-data";
import {readNamedBodies} from "./atlas-named-geography-data";
import {readAllPages} from "./pagination";
import {isGeographicLore,publicCanonical,resolveGeographicRealms} from "./geographic-realm";
import {compileNamedWorldImport,verifyNamedImportFeatures,type NamedWorldImport} from "./atlas-named-world-import";
type DB=SupabaseClient<Database>;
/** Fresh, complete lore and relationships for the final transfer.
 * Never trust the cached catalogue from the initial artwork review. */
export async function readNamedWorldImport(db:DB,projectId:string,plan:WorldPlan){
 const named=plan.generationOverlays?.namedGeography;
 if(!named)throw Error("No reviewed named geography to import.");
 const [{entries,edges},connections]=await Promise.all([
  readGeographicRealmData(db,projectId,true),
  readAllPages(async(offset,size)=>{
   const r=await db.from("entity_relationships").select("source_id,target_id,rel_type,valid_from,valid_to").eq("project_id",projectId).eq("rel_type","connects").order("id").range(offset,offset+size-1);
   if(r.error)throw Error("Could not read the current route connections.");return r.data??[];
  })
 ]);
 const resolved=resolveGeographicRealms(entries,edges);
 const bodies=await readNamedBodies(db,projectId,entries.filter(e=>isGeographicLore(e.type)&&publicCanonical(e)&&(e.realm_id===named.realmId||resolved.get(e.id)?.realmId===named.realmId)).map(e=>e.id));
 return compileNamedWorldImport(plan,entries,[...edges,...connections],bodies);
}
/** Resolve all required layers before creating a map. Never unlock,
 * rename, or modify an existing project layer to get an import through. */
export async function prepareNamedImportLayers(db:DB,projectId:string,manifest:NamedWorldImport){
 const ids=new Map<string,string>();
 const existing=await readAllPages(async(offset,size)=>{
  const r=await db.from("overlay_layers").select("id,category,name,locked").eq("project_id",projectId).order("id").range(offset,offset+size-1);
  if(r.error)throw Error("Could not check the required map layers.");return r.data??[];
 });
 const locked:string[]=[];
 for(const def of manifest.layers){
  const candidates=existing.filter(l=>l.category===def.category&&l.name===def.name);
  if(candidates.length>1)throw Error("Several project layers are named "+def.name+". Resolve the duplicate layers before importing.");
  const found=candidates[0];
  if(found?.locked)locked.push(def.name);
  else if(found)ids.set(def.key,found.id);
 }
 if(locked.length)throw Error("Unlock these required layers before importing: "+locked.join(", ")+". No map was created.");
 for(const def of manifest.layers){
  if(ids.has(def.key))continue;
  const r=await db.from("overlay_layers").insert({project_id:projectId,category:def.category,name:def.name,color:def.color}).select("id,locked").single();
  if(r.error||!r.data||r.data.locked)throw Error("Could not prepare the "+def.name+" layer. No map was created.");
  ids.set(def.key,r.data.id);
 }
 return ids;
}
/** All reviewed features are inserted in one Postgres statement. A
 * failed row cannot silently leave half the named overlays saved. */
export async function saveNamedWorldFeatures(db:DB,projectId:string,mapId:string,manifest:NamedWorldImport,layers:ReadonlyMap<string,string>){
 const rows=manifest.layers.flatMap(def=>{
  const id=layers.get(def.key);if(!id)throw Error("A required map layer is missing.");
  return def.features.map((f,sort)=>({project_id:projectId,map_id:mapId,layer_id:id,lore_entry_id:f.entryId,kind:f.kind,geometry:f.geometry as never,label:f.label,note:f.note,valid_from:f.from,valid_to:f.to,style:f.style as never,sort}));
 });
 if(rows.length!==manifest.featureCount)throw Error("The reviewed feature manifest changed.");
 if(!rows.length)return;
 const layerIds=[...new Set(layers.values())];
 const current=await db.from("overlay_layers").select("id,locked").eq("project_id",projectId).in("id",layerIds);
 if(current.error||current.data?.length!==layerIds.length||current.data.some(l=>l.locked))throw Error("A required layer was locked or removed during import.");
 const saved=await db.from("map_features").insert(rows);
 if(saved.error)throw Error("Could not save the complete reviewed map features: "+saved.error.message);
 const verified=await readAllPages(async(offset,size)=>{
  const r=await db.from("map_features").select("layer_id,lore_entry_id,kind,geometry,label,note,valid_from,valid_to,style").eq("project_id",projectId).eq("map_id",mapId).order("id").range(offset,offset+size-1);
  if(r.error)throw Error("Could not read back the imported map features.");return r.data??[];
 });
 if(!verifyNamedImportFeatures(manifest,layers,verified))throw Error("Could not verify every reviewed feature, geometry and route stop in the imported map.");
}
