import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import type {Feature} from "../api";
import {loadAtlasPhysical} from "./atlas-physical-context.server";
import {enrichSpatial,type SeasonalRouteRequest} from "../atlas-terrain-context";
import type {DetailPhysical} from "../atlas-detail-context";
import {atlasMapRealm,projectRecordsToClock,projectRelationshipDates,type ChronologyReference} from "../chronology-context";
import {automaticContextAllowed} from "../world-context";
import {readAllPages} from "../pagination";
import {spatialContext,type SpatialEntry,type SpatialEdge,type SpatialRecord} from "../atlas-spatial-context";
export async function loadSpatialContext(db:SupabaseClient<Database>,input:{projectId:string;entries:readonly SpatialEntry[];edges:readonly SpatialEdge[];seedIds:readonly string[];clock:ChronologyReference;excludedIds:readonly string[];includeJourneys?:boolean;seasonalRequests?:readonly SeasonalRouteRequest[]}):Promise<SpatialRecord[]>{
 const {projectId,clock}=input,excluded=new Set(input.excludedIds);
 const publicEntries=input.entries.filter(e=>automaticContextAllowed(e,projectId)&&!excluded.has(e.id));
 const seedIds=[...new Set(input.seedIds)].filter(id=>publicEntries.some(e=>e.id===id)).slice(0,8);
 if(!seedIds.length)return [];
 const read=async<T>(request:PromiseLike<{data:T|null;error:unknown}>)=>{const result=await request;if(result.error)throw Error("Atlas context unavailable.");return result.data;};
 const maps=await readAllPages(async(offset,size)=>(await read(db.from("maps").select("id,name,project_id,parent_map_id,realm_id,lore_entry_id,scale,span_km,width,height,transform,calibration_status,image_path").eq("project_id",projectId).order("id").range(offset,offset+size-1)))??[]);
 const eligible=maps.filter(m=>{const realm=atlasMapRealm(m,maps,publicEntries,clock.realmIds);return clock.realmIds.length<=1||!!realm&&(!clock.realmId||realm===clock.realmId);});
 const mapById=new Map(eligible.map(m=>[m.id,m]));
 const seeds=await readAllPages(async(offset,size)=>(await read(db.from("map_features").select("map_id").eq("project_id",projectId).in("lore_entry_id",seedIds).eq("is_secret",false).order("id").range(offset,offset+size-1)))??[]);
 const wanted=new Set<string>();for(const s of seeds){let m=mapById.get(s.map_id);const seen=new Set<string>();while(m&&!seen.has(m.id)){seen.add(m.id);wanted.add(m.id);m=m.parent_map_id?mapById.get(m.parent_map_id):undefined;}}
 if(!wanted.size)return [];
 // Read maps sharing the relevant ancestry, bounded to prevent massive
 // world uploads. Missing maps cannot supply invented travel legs.
 const roots=new Set(eligible.filter(m=>wanted.has(m.id)&&!m.parent_map_id).map(m=>m.id));
 function belongs(id:string){let m=mapById.get(id);const seen=new Set<string>();while(m&&!seen.has(m.id)){if(roots.has(m.id))return true;seen.add(m.id);m=m.parent_map_id?mapById.get(m.parent_map_id):undefined;}return false;}
 const scoped=eligible.filter(m=>wanted.has(m.id)||input.includeJourneys!==false&&belongs(m.id)).sort((a,b)=>Number(wanted.has(b.id))-Number(wanted.has(a.id))||a.id.localeCompare(b.id)).slice(0,24);
 if(!scoped.length)return [];
 const [rawFeatures,layers]=await Promise.all([
  readAllPages(async(offset,size)=>(await read(db.from("map_features").select("*").eq("project_id",projectId).in("map_id",scoped.map(m=>m.id)).eq("is_secret",false).order("id").range(offset,offset+size-1)))??[]),
  readAllPages(async(offset,size)=>(await read(db.from("overlay_layers").select("id,project_id,visible,category").eq("project_id",projectId).order("id").range(offset,offset+size-1)))??[])
 ]);
 const projected=clock.year==null?publicEntries:projectRecordsToClock(publicEntries,clock);
 const features=(rawFeatures as unknown as Feature[]).flatMap(f=>{
  if(clock.year==null||f.valid_from==null&&f.valid_to==null)return [f];
  const map=mapById.get(f.map_id);if(!map)return [];
  const p=projectRecordsToClock([{realm_id:atlasMapRealm(map,maps,publicEntries,clock.realmIds),start_year:f.valid_from,end_year:f.valid_to}],clock)[0];
  return p?[{...f,valid_from:p.start_year,valid_to:p.end_year}]:[];
 });
 const edges=projectRelationshipDates(input.edges,publicEntries,clock);
 const records=spatialContext({projectId,maps:scoped,entries:projected,edges,features,layers,seedIds,year:clock.year??null,includeJourneys:input.includeJourneys});
 const needed=[...new Set(records.map(r=>r.mapId).filter((v):v is string=>!!v))].slice(0,4),physical=new Map<string,DetailPhysical>();
 await Promise.all(needed.map(async id=>{const m=mapById.get(id);if(!m)return;try{const data=await loadAtlasPhysical(db,m);if(data)physical.set(id,data);}catch{/* Optional physical facts unavailable. */}}));
 return enrichSpatial(records,physical,input.seasonalRequests);
}

export async function loadAtlasSubjects(db:SupabaseClient<Database>,projectId:string,seedIds:readonly string[],clock:ChronologyReference,includeJourneys=false,seasonalRequests?:readonly SeasonalRouteRequest[]){
 if(!seedIds.length)return [];
 const entries=await readAllPages(async(offset,size)=>{const r=await db.from("lore_entries").select("id,project_id,name,type,is_secret,properties,start_year,end_year,realm_id").eq("project_id",projectId).eq("is_secret",false).order("id").range(offset,offset+size-1);if(r.error)throw Error("Location lore unavailable.");return r.data??[];});
 const edges=includeJourneys?await readAllPages(async(offset,size)=>{const r=await db.from("entity_relationships").select("project_id,source_id,target_id,rel_type,valid_from,valid_to").eq("project_id",projectId).eq("rel_type","connects").order("id").range(offset,offset+size-1);if(r.error)throw Error("Atlas route relationships unavailable.");return r.data??[];}):[];
 const records=await loadSpatialContext(db,{projectId,entries,edges,seedIds,clock,excludedIds:[],seasonalRequests,includeJourneys});return includeJourneys?records:records.filter(r=>r.kind==="location");
}
export async function sceneSpatialContext(db:SupabaseClient<Database>,projectId:string,locationId:string|null,clock:ChronologyReference){return locationId?loadAtlasSubjects(db,projectId,[locationId],clock):[];}
