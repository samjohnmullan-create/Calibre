import type {Pt} from "./geometry";
import type {WorldPlan} from "./world-plan";
import type {NamedGeographyExport} from "./atlas-named-geography-schema";
import type {NamedSites} from "./atlas-named-sites-schema";
import type {NamedRoutes} from "./atlas-named-routes-schema";
import type {NamedWater} from "./atlas-named-water-schema";
import {validateNamedWaterGeometry} from "./atlas-named-water";
import {isGeographicLore,publicCanonical,resolveGeographicRealms,type GeographicEntry,type LocationEdge} from "./geographic-realm";
import {namedRegionKind} from "./atlas-named-geography";
export type LivingEntry=GeographicEntry&{start_year?:number|null;end_year?:number|null};
export type LivingKind="habitat"|"culture";
export type LivingAnchor={id:string;entryId:string;kind:"area"|"line"|"marker";geometry:Pt[];environment?:"surface"|"marine"|"subsurface";from?:number|null;to?:number|null;featureId?:string};
export type LivingAssociation={targetId:string;name:string;relations:string[];from:number|null;to:number|null;anchorIds:string[];status:"mapped"|"world"|"unmapped"|"review";reason:string};
export type LivingSubject={entryId:string;name:string;kind:LivingKind;associations:LivingAssociation[]};
export type LivingGeography={subjects:LivingSubject[];anchors:LivingAnchor[];unassigned:number;worldReady:boolean};
const ecology=new Set(["species","race","subspecies","flora","fauna"]),culture=new Set(["civilisation","culture","language","religion","faction"]);
const relations=new Set(["inhabits","resides_in","located_within","migrates_along"]);
const norm=(s:unknown)=>String(s??"").trim().toLowerCase();
const prop=(e:LivingEntry,key:string)=>norm((Array.isArray(e.properties)?e.properties:[]).find(p=>p&&norm(p.key)===norm(key))?.value);
const hasDates=(from?:number|null,to?:number|null)=>from!=null||to!=null;
const active=(from:number|null,to:number|null,year:number|null)=>year===null||(from===null||year>=from)&&(to===null||year<=to);
function interval(...periods:{from?:number|null;to?:number|null}[]){
 const from=Math.max(-Infinity,...periods.map(p=>p.from??-Infinity)),to=Math.min(Infinity,...periods.map(p=>p.to??Infinity));
 return from<=to?{from:Number.isFinite(from)?from:null,to:Number.isFinite(to)?to:null}:null;
}
const validAnchor=(a:LivingAnchor)=>a.geometry.length>=(a.kind==="area"?3:a.kind==="line"?2:1)&&a.geometry.length<=10000&&(a.kind!=="marker"||a.geometry.length===1)&&a.geometry.every(p=>p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
function subjectKind(e:LivingEntry,links:readonly LocationEdge[]):LivingKind|null{
 const explicit=prop(e,"Living geography kind");
 if(explicit==="habitat"||explicit==="culture")return explicit;
 if(ecology.has(e.type))return "habitat";
 if(culture.has(e.type))return "culture";
 // Legacy generic lore can contain ecological strains; only an explicit
 // inhabits relationship is sufficient to classify it as habitat.
 if(e.type==="lore"&&links.some(l=>l.rel_type==="inhabits"))return "habitat";
 return null;
}
/** Dynamic geographic associations. The anchor is evidence of a related
 * place, not a measured species range, exclusive border, migration path
 * between arbitrary points, or a claim that every pixel is occupied.
 * Public same-world records only; historical periods stay separate. */
export function buildLivingGeography(entries:readonly LivingEntry[],edges:readonly LocationEdge[],anchors:readonly LivingAnchor[],worldId:string|null,realmId:string|null,year:number|null=null):LivingGeography{
 const result:LivingGeography={subjects:[],anchors:[],unassigned:0,worldReady:false};
 if(!worldId||!realmId)return result;
 const safe=entries.filter(publicCanonical),byId=new Map(safe.map(e=>[e.id,e])),world=byId.get(worldId);
 if(!world||world.type!=="world"||world.realm_id!==realmId)return result;
 result.worldReady=true;
 const resolved=resolveGeographicRealms(entries,edges),bySubject=new Map<string,LocationEdge[]>(),byAnchor=new Map<string,LivingAnchor[]>(),visible=new Map<string,LivingAnchor>();
 for(const e of edges){
  if(!relations.has(e.rel_type)||!byId.has(e.source_id))continue;
  const target=byId.get(e.target_id);
  if(!target||!isGeographicLore(target.type))continue;
  const list=bySubject.get(e.source_id)??[];list.push(e);bySubject.set(e.source_id,list);
 }
 for(const a of anchors){
  if(!validAnchor(a)||!byId.has(a.entryId))continue;
  const r=resolved.get(a.entryId);
  if(r?.realmId!==realmId||!r.ancestors.has(worldId))continue;
  const list=byAnchor.get(a.entryId)??[];list.push(a);byAnchor.set(a.entryId,list);
 }
 for(const e of safe){
  const links=bySubject.get(e.id)??[],kind=subjectKind(e,links);
  if(!kind||isGeographicLore(e.type))continue;
  if(e.realm_id!==null&&e.realm_id!==realmId)continue;
  if(e.realm_id===null){
   const r=links.map(l=>resolved.get(l.target_id));
   // Only undated non-geographic lore can inherit a temporary viewing
   // scope from consistent explicit locality links. Never rewrite its realm.
   if(!links.length||r.some(x=>x?.realmId!==realmId||!x.ancestors.has(worldId))||hasDates(e.start_year,e.end_year)||links.some(l=>hasDates(l.valid_from,l.valid_to))){if(r.some(x=>x?.realmId===realmId))result.unassigned++;continue;}
  }
  if(!active(e.start_year??null,e.end_year??null,year))continue;
  const rows=new Map<string,LivingAssociation>();
  for(const l of links){
   if(l.rel_type==="migrates_along"&&kind!=="habitat")continue;
   const target=byId.get(l.target_id)!;
   const r=resolved.get(target.id);
   // Do not disclose a different world's locations in this scope.
   if(r?.realmId!==realmId&&target.realm_id!==realmId)continue;
   if(l.rel_type==="migrates_along"&&target.type!=="road")continue;
   const period=interval({from:e.start_year,to:e.end_year},{from:target.start_year,to:target.end_year},{from:l.valid_from,to:l.valid_to});
   if(!period||!active(period.from,period.to,year))continue;
   const migration=l.rel_type==="migrates_along";
   const key=target.id+":"+period.from+":"+period.to+(migration?":migration":"");
   const existing=rows.get(key);
   if(existing){if(!existing.relations.includes(l.rel_type))existing.relations.push(l.rel_type);continue;}
   const row:LivingAssociation={targetId:target.id,name:target.name,relations:[l.rel_type],...period,anchorIds:[],status:"unmapped",reason:"No reviewed or visible geometry for this specific locality."};
   if(r?.realmId!==realmId||!r.ancestors.has(worldId)){
    row.status="review";row.reason="Locality has missing or conflicting permanent world containment.";
   }else if(target.realm_id===null&&hasDates(target.start_year,target.end_year)){
    row.status="review";row.reason="Dated locality needs an explicit calendar world.";
   }else if(target.type==="world"){
    row.status="world";row.reason="World-level association only; no globe-wide habitat is inferred.";
   }else{
    const shapes=(byAnchor.get(target.id)??[]).filter(a=>{const time=interval(period,{from:a.from,to:a.to});return (!migration||a.kind==="line")&&!!time&&active(time.from,time.to,year);});
    row.anchorIds=[...new Set(shapes.map(a=>a.id))];
    if(shapes.length){row.status="mapped";row.reason=migration?"Recorded association to this mapped migration route; timing, direction and movement remain unverified.":"Recorded association to the mapped locality; exact extent and occupancy are not established.";for(const a of shapes)visible.set(a.id,a);}
   }
   rows.set(key,row);
  }
  result.subjects.push({entryId:e.id,name:e.name,kind,associations:[...rows.values()].sort((a,b)=>a.name.localeCompare(b.name)||(a.from??-Infinity)-(b.from??-Infinity))});
 }
 result.subjects.sort((a,b)=>a.name.localeCompare(b.name)||a.entryId.localeCompare(b.entryId));result.anchors=[...visible.values()];
 return result;
}
/** Reuse existing reviewed geometry; never generate duplicate or
 * displaced markers solely because a species is associated with a place. */
export function guidedLivingAnchors(plan:WorldPlan,named:NamedGeographyExport,sites?:NamedSites,routes?:NamedRoutes,water?:NamedWater):LivingAnchor[]{
 const out:LivingAnchor[]=[
  ...named.continents.map(c=>({id:"continent:"+c.anchor,entryId:c.entryId,kind:"area" as const,geometry:c.geometry,environment:"surface" as const})),
  ...named.areas.map(a=>({id:"area:"+a.entryId,entryId:a.entryId,kind:"area" as const,geometry:a.geometry,environment:(a.kind==="marine"?"marine":a.kind==="subsurface"?"subsurface":"surface") as LivingAnchor["environment"]}))
 ];
 if(sites?.approved&&sites.realmId===named.realmId)for(const s of sites.items)if(s.point)out.push({id:"site:"+s.entryId,entryId:s.entryId,kind:"marker",geometry:[s.point],environment:s.environment,from:s.from,to:s.to});
 if(routes?.approved&&routes.realmId===named.realmId)for(const r of routes.items)if(r.geometry)out.push({id:"route:"+r.entryId,entryId:r.entryId,kind:"line",geometry:r.geometry,environment:r.mode==="sea"?"marine":"surface",from:r.from,to:r.to});
 if(water?.approved&&water.realmId===named.realmId){
  try{validateNamedWaterGeometry(water,named.realmId,plan);for(const i of water.items)for(const s of i.shapes){const f=(i.kind==="lake"?plan.lakes:plan.rivers)[s.index];if(f)out.push({id:"water:"+i.kind+":"+s.index,entryId:i.entryId,kind:i.kind==="lake"?"area":"line",geometry:f.pts,from:i.from,to:i.to});}}catch{/* Stale identities are not usable anchors. */}
 }
 // Custom authored biome zones carry an explicit lore ID; ordinary
 // climate classes are not substituted for named forests.
 for(const [index,b] of plan.biomes.entries()){
  const custom=plan.customBiomes?.find(c=>c.id===b.kind);if(custom)out.push({id:"biome:"+index,entryId:custom.entryId,kind:"area",geometry:b.pts,environment:"surface"});
 }
 return out;
}
export function mappedLivingAnchors(entries:readonly LivingEntry[],features:readonly {id:string;lore_entry_id:string|null;kind:string;geometry:Pt[];is_secret?:boolean;valid_from?:number|null;valid_to?:number|null;style?:unknown}[]):LivingAnchor[]{
 const byId=new Map(entries.filter(publicCanonical).map(e=>[e.id,e]));
 return features.flatMap(f=>{
  const e=f.lore_entry_id?byId.get(f.lore_entry_id):null;
  if(!e||f.is_secret||!isGeographicLore(e.type)||!(["area","line","marker"] as string[]).includes(f.kind))return [];
  const kind=namedRegionKind(e);
  const style=f.style as {route?:string}|null;
  return [{id:"mapped:"+f.id,featureId:f.id,entryId:e.id,kind:f.kind as LivingAnchor["kind"],geometry:f.geometry,from:f.valid_from,to:f.valid_to,environment:kind==="marine"||style?.route==="shipping"?"marine":kind==="subsurface"?"subsurface":undefined}];
 });
}
