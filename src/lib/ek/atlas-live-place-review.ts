import {isGeographicLore,publicCanonical,resolveGeographicRealms,type GeographicEntry,type LocationEdge} from "./geographic-realm";
import {landmassRole} from "./atlas-silhouette-lore";
import {namedRegionKind} from "./atlas-named-geography";
import {pointInPolygon,type Pt} from "./geometry";
type MapFeature={lore_entry_id:string|null;kind:string;geometry:Pt[];is_secret?:boolean|null};
/** Read-only inbox for existing imported world maps. The current lore
 * graph is authoritative, and existing marker geometry is never moved.
 * No inferred ownership or foreign-world entries are introduced. */
export function liveWorldPlaceReview(entries:readonly GeographicEntry[],edges:readonly LocationEdge[],features:readonly MapFeature[],worldId:string|null,realmId:string|null){
 const result={newSites:[] as GeographicEntry[],newAreas:[] as GeographicEntry[],needsHome:[] as GeographicEntry[],review:[] as {entry:GeographicEntry;reason:string}[]};
 if(!worldId||!realmId||!entries.some(e=>e.id===worldId&&e.type==="world"&&e.realm_id===realmId&&publicCanonical(e)))return result;
 const resolved=resolveGeographicRealms(entries,edges),byId=new Map(entries.filter(publicCanonical).map(e=>[e.id,e]));
 const mapped=new Map<string,MapFeature[]>();
 for(const f of features){if(!f.lore_entry_id||f.is_secret)continue;const list=mapped.get(f.lore_entry_id)??[];list.push(f);mapped.set(f.lore_entry_id,list);}
 const areaTypes=["continent","region","kingdom","territory","biome"];
 for(const e of byId.values()){
  if(e.id===worldId||!isGeographicLore(e.type)||(!areaTypes.includes(e.type)&&!["settlement","landmark"].includes(e.type)))continue;
  const r=resolved.get(e.id);
  if(e.realm_id!==realmId&&r?.realmId!==realmId)continue;
  const ancestors=[...(r?.ancestors??[])].filter(id=>id!==e.id).map(id=>byId.get(id)).filter((p):p is GeographicEntry=>!!p);
  if(r?.realmId!==realmId||!r.ancestors.has(worldId)){result.needsHome.push(e);continue;}
  const continents=ancestors.filter(p=>p.type==="continent");
  const isSite=e.type==="settlement"||e.type==="landmark";
  if((isSite||e.type!=="continent"&&namedRegionKind(e)!=="marine")&&continents.length!==1){result.needsHome.push(e);continue;}
  // A floating pole may intentionally have no land outline; the imported
  // map has no authoritative polar setting here, so do not invent one.
  if(e.type==="continent"&&["northPole","southPole"].includes(landmassRole(e))&&!mapped.has(e.id))continue;
  const featuresForEntry=mapped.get(e.id)??[];
  if(!featuresForEntry.length){(isSite?result.newSites:result.newAreas).push(e);continue;}
  if(!isSite)continue;
  const parents=ancestors.filter(p=>["continent","region","kingdom","territory"].includes(p.type));
  const known=parents.map(p=>({p,areas:(mapped.get(p.id)??[]).filter(f=>f.kind==="area"&&f.geometry.length>=3)})).filter(p=>p.areas.length);
  const missing=parents.filter(p=>!known.some(k=>k.p.id===p.id));
  if(missing.length){result.review.push({entry:e,reason:"Parent outline not mapped: "+missing.map(p=>p.name).join(", ")});continue;}
  if(featuresForEntry.some(f=>f.kind==="marker"&&f.geometry.length===1&&known.some(k=>!k.areas.some(a=>pointInPolygon(f.geometry[0],a.geometry)))))result.review.push({entry:e,reason:"A recorded marker is outside its current lore parent. Review rather than automatically moving it."});
 }
 result.newSites.sort((a,b)=>a.name.localeCompare(b.name));result.newAreas.sort((a,b)=>a.name.localeCompare(b.name));result.needsHome.sort((a,b)=>a.name.localeCompare(b.name));result.review.sort((a,b)=>a.entry.name.localeCompare(b.entry.name));
 return result;
}
