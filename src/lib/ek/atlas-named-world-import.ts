import {worldPlanInputSchema,type WorldPlan} from "./world-plan";
import type {Pt} from "./geometry";
import type {SiteEntry} from "./atlas-named-sites";
import {namedSiteTargets,validateNamedSiteLore,assertNoDuplicateSiteBindings} from "./atlas-named-sites";
import {namedRouteTargets,validateNamedRouteLore,assertNoDuplicateRouteBindings} from "./atlas-named-routes";
import {namedWaterTargets,validateNamedWaterLore,assertNoDuplicateWaterBindings} from "./atlas-named-water";
import {namedCatalog,validateNamedExport,largestMainlandReviewIssue,namedLayerForArea,namedAreaLayer} from "./atlas-named-geography";
import type {NamedAreaLayer} from "./atlas-named-geography-schema";
import {landmassRole} from "./atlas-silhouette-lore";
import {effectiveAtlasLore,type LocationEdge} from "./geographic-realm";
import {inspectWorldGraph} from "./atlas-world-inspector";
import {loreOverlayKinds,loreOverlayDefinitions,validateLorePlacements,type BindableLore} from "./atlas-lore-bindings";
import {regionBoundaryWithin} from "./atlas-region-vectors";
import {polygonArea} from "./landmass";
import polygonClipping from "polygon-clipping";
import {clipBiomeProposalToDryLand,MAX_BIOME_ZONE_TOTAL} from "./map-biome-clipping";

type Definition={key:string;name:string;category:string;color:string};
export type ImportFeature={entryId:string|null;kind:"area"|"marker"|"line";geometry:Pt[];label:string|null;note:string;from:number|null;to:number|null;style:Record<string,unknown>};
export type ImportLayer=Definition&{features:ImportFeature[]};
const layer=(key:string,category:string,name:string,color:string):Definition=>({key,category,name,color});
const coastLayer=layer("continent","landmass","Lore continents","#a08c5b");
const unnamedLayer=layer("unassigned-coast","landmass","Unassigned land outlines","#a08c5b");
const areaLayers:Record<NamedAreaLayer,Definition>={
 unclassified:layer("unclassified","natural","Lore named regions","#73956b"),
 region:layer("region","natural","Lore principal regions","#73956b"),
 landform:layer("landform","natural","Lore landforms","#99734c"),
 coast:layer("coast","natural","Lore coastal features","#bfa273"),
 hydrology:layer("hydrology","natural","Lore river basins","#427c9c"),
 corridor:layer("corridor","infrastructure","Lore transport corridors","#b07a3c"),
 frontier:layer("frontier","influence","Lore frontier areas","#bd9552"),
 ocean:layer("ocean","natural","Lore ocean basins","#285fa0"),
 marine:layer("marine","natural","Lore seas & straits","#368db9"),
 subsurface:layer("subsurface","natural","Lore subsurface regions","#9270ba"),
 state:layer("state","political","Lore sovereign states","#c0504d"),
 political:layer("political","political","Lore political jurisdictions","#a65c65"),
 administrative:layer("administrative","political","Lore administrative territories","#d58d55"),
 disputed:layer("disputed","influence","Lore disputed claims","#a0566f"),
 historical:layer("historical","influence","Lore historical borders","#8b8480")
};
const period=(e:SiteEntry)=>({from:e.start_year??null,to:e.end_year??null});
const overlaps=(a:ImportFeature,b:ImportFeature)=>(a.from??-Infinity)<=(b.to??Infinity)&&(b.from??-Infinity)<=(a.to??Infinity);
const pointsEqual=(a:Pt[],b:Pt[])=>JSON.stringify(a)===JSON.stringify(b);
function dryBiome(zone:Pt[],rings:Pt[][],lakes:Pt[][]){
 if(!rings.some(r=>regionBoundaryWithin(zone,r)))return false;
 try{
  const close=(r:Pt[])=>[[...r,r[0]]];
  return lakes.every(l=>polygonClipping.intersection(close(zone),close(l)).every(p=>polygonArea(p[0])-p.slice(1).reduce((n,h)=>n+polygonArea(h),0)<1e-9));
 }catch{return false;}
}
/** Reconcile only authored biome geometry against live canonical parent land.
 * Never relocate a zone into an unrelated continent or change its lore identity.
 * Keep all other physical layers and valid geometry exactly as reviewed. */
export function repairNamedBiomeZones(plan:WorldPlan,named:NonNullable<NonNullable<WorldPlan["generationOverlays"]>["namedGeography"]>,entries:readonly SiteEntry[],edges:readonly LocationEdge[]):WorldPlan{
 const graph=inspectWorldGraph(entries,edges,named.worldEntryId,named.realmId);
 const lakes=plan.lakes.map(l=>l.pts),zones:WorldPlan["biomes"]=[],adjusted:string[]=[],omitted:NonNullable<WorldPlan["biomeZoneReview"]>["omitted"]=[];
 let vertices=plan.biomes.reduce((n,z)=>n+z.pts.length,0);
 for(const zone of plan.biomes){
  const custom=plan.customBiomes?.find(c=>c.id===zone.kind);
  if(!custom){zones.push(zone);continue;}
  const e=graph.byId.get(custom.entryId),r=graph.resolved.get(custom.entryId);
  if(!e||graph.conflicts.has(e.id)||e.type!=="biome"||r?.realmId!==named.realmId||!r.ancestors.has(named.worldEntryId))throw Error("A named biome has a missing or conflicting world home. Reconcile its lore in the World Inspector.");
  const rings=named.continents.filter(c=>r.ancestors.has(c.entryId)).map(c=>c.geometry),name=e.name.slice(0,80);
  if(dryBiome(zone.pts,rings,lakes)){zones.push(zone);continue;}
  const clipped=clipBiomeProposalToDryLand(zone.pts,rings,lakes);
  vertices-=zone.pts.length;
  if(!clipped||polygonArea(clipped)<Math.max(.00004,polygonArea(zone.pts)*.30)||!dryBiome(clipped,rings,lakes)){
   omitted.push({kind:name,reason:"outside-parent-continent"});continue;
  }
  if(vertices+clipped.length>MAX_BIOME_ZONE_TOTAL){omitted.push({kind:name,reason:"geometry-budget"});continue;}
  vertices+=clipped.length;adjusted.push(name);zones.push({...zone,pts:clipped});
 }
 if(!adjusted.length&&!omitted.length)return plan;
 const previous=plan.biomeZoneReview;
 const customBiomes=plan.customBiomes?.filter(c=>zones.some(z=>z.kind===c.id));
 return worldPlanInputSchema.parse({...plan,biomes:zones,customBiomes:customBiomes?.length?customBiomes:undefined,biomeZoneReview:{accepted:zones.length,adjusted:[...adjusted,...(previous?.adjusted??[])].slice(0,40),omitted:[...omitted,...(previous?.omitted??[])].slice(0,40)}});
}
export function assertNamedWorldTarget(plan:WorldPlan,target:{realmId:string|null;worldEntryId:string|null;scale:string;parentId:string|null;editing:boolean}){
 const named=plan.generationOverlays?.namedGeography;if(!named)return;
 if(target.editing||target.realmId!==named.realmId||target.worldEntryId!==named.worldEntryId||target.scale!=="world"||target.parentId!==null)throw Error("Named geography must import as a new top-level map linked to its exact reviewed world. Do not create a second world identity or replace an existing map.");
}
/** One pure manifest for the final import. Only current reviewed identities,
 * exact accepted shapes, and separately approved proposals become rows.
 * Omitted lore remains visible in the report instead of gaining fake pins. */
export function compileNamedWorldImport(plan:WorldPlan,entries:readonly SiteEntry[],edges:readonly LocationEdge[],bodies:ReadonlyMap<string,string>){
 const parsed=worldPlanInputSchema.safeParse(plan);
 if(!parsed.success)throw Error("The reviewed world transfer exceeds its supported geometry or data limits, or contains invalid data. No map was written.");
 const overlay=plan.generationOverlays,named=overlay?.namedGeography;
 if(!named||!plan.landmasses?.length||!plan.polarSettings||!plan.spanKm||plan.latitudes.north!==90||plan.latitudes.south!==-90)throw Error("A calibrated named world and its accepted physical plan are required.");
 const coast={version:1 as const,rings:plan.landmasses,poles:plan.polarSettings},catalog=namedCatalog(entries,edges,named.worldEntryId,coast);
 if(!catalog||catalog.world.realm_id!==named.realmId)throw Error("The reviewed world identity is no longer eligible.");
 validateNamedExport(named,coast,catalog);
 const rank=largestMainlandReviewIssue(catalog,coast,named.continents.map(({entryId,anchor})=>({entryId,anchor})));
 if(rank)throw Error(rank);
 const graph=inspectWorldGraph(entries,edges,named.worldEntryId,named.realmId);
 const safe=graph.byId,layers=new Map<string,ImportLayer>(),linked:ImportFeature[]=[];
 const checked=(id:string)=>{
  const e=safe.get(id);if(!e||graph.conflicts.has(id))throw Error("A reviewed geographic identity has a missing or conflicting world home. Reconcile the World Inspector before importing.");
  return e;
 };
 const add=(def:Definition,f:ImportFeature)=>{
  if(f.entryId){checked(f.entryId);linked.push(f);}
  if(f.geometry.length<(f.kind==="area"?3:f.kind==="line"?2:1)||f.kind==="marker"&&f.geometry.length!==1||f.geometry.some(p=>p.length!==2||p.some(v=>!Number.isFinite(v)||v<0||v>1))||f.from!==null&&f.to!==null&&f.from>f.to)throw Error("A reviewed feature has invalid geometry or dates.");
  // Legacy optional definitions may name the same layer as named geography.
  // Share that layer deterministically, not another identically named layer.
  const key=def.category+"|"+def.name;
  const group=layers.get(key)??{...def,key,features:[]};
  group.features.push(f);layers.set(key,group);
 };
 const area=(def:Definition,entryId:string,geometry:Pt[],note:string,style:Record<string,unknown>)=>add(def,{entryId,kind:"area",geometry,label:null,note,...period(checked(entryId)),style});
 for(const c of named.continents)area(coastLayer,c.entryId,c.geometry,"Reviewed named continent outline. Existing lore identity retained.",{fill:.04});
 const assigned=new Set(named.continents.map(c=>c.anchor));
 for(const [index,geometry] of plan.landmasses.entries())if(!assigned.has(index))add(unnamedLayer,{entryId:null,kind:"area",geometry,label:null,note:"Accepted physical coastline "+(index+1)+" has no reviewed named continent identity.",from:null,to:null,style:{fill:.04}});
 for(const a of named.areas){
  const e=checked(a.entryId),kind=namedLayerForArea(a,catalog);
  if(a.name!==e.name.slice(0,120))throw Error("A named region was renamed. Refresh its named geography review before importing.");
  area(areaLayers[kind],a.entryId,a.geometry,"Reviewed named area; existing lore relationship retained.",{fill:.12,border:["subsurface","disputed","frontier","historical","corridor"].includes(kind)?"dashed":"solid"});
 }
 const sites=overlay.namedSites,routes=overlay.namedRoutes,water=overlay.namedWater,placements=overlay.lorePlacements;
 if(sites){
  if(!sites.approved||sites.realmId!==named.realmId)throw Error("Approve current named sites in the reviewed world.");
  validateNamedSiteLore(sites,named,plan,namedSiteTargets(entries,edges,named,bodies));assertNoDuplicateSiteBindings(sites,placements);
 }
 if(routes){
  if(!sites?.approved||!routes.approved||routes.realmId!==named.realmId)throw Error("Approve named routes and their underlying site catalogue.");
  validateNamedRouteLore(routes,named,plan,namedRouteTargets(entries,edges,named,sites));assertNoDuplicateRouteBindings(routes,placements);
 }
 if(water){
  if(!water.approved||water.realmId!==named.realmId)throw Error("Approve current named waters in the reviewed world.");
  validateNamedWaterLore(water,named.realmId,plan,namedWaterTargets(entries,edges,named,bodies));assertNoDuplicateWaterBindings(water,sites,placements);
  for(const i of water.items)for(const s of i.shapes){
   const lake=i.kind==="lake",shape=(lake?plan.lakes:plan.rivers)[s.index];
   add(layer(i.kind,"natural",lake?"Lore named lakes":"Lore named rivers","#368db9"),{entryId:i.entryId,kind:lake?"area":"line",geometry:shape.pts,label:null,note:"Reviewed identity of an accepted physical water shape. "+i.reason,from:i.from,to:i.to,style:lake?{fill:.12}:{color:"#368db9",width:1.5}});
  }
 }
 for(const s of sites?.items??[])if(s.point){
  const def=s.environment==="subsurface"?layer("underground-sites","settlements","Lore underground sites","#9270ba"):s.type==="settlement"?layer("settlements","settlements","Lore named settlements","#d4a24c"):layer("landmarks","settlements","Lore named landmarks","#8c9c6c");
  add(def,{entryId:s.entryId,kind:"marker",geometry:[s.point],label:null,note:s.reason,from:s.from,to:s.to,style:{}});
 }
 for(const r of routes?.items??[])if(r.geometry){
  const sea=r.mode==="sea";
  add(layer(sea?"sea-routes":"roads","infrastructure",sea?"Lore named sea routes":"Lore named roads",sea?"#4a8fd1":"#b08850"),{entryId:r.entryId,kind:"line",geometry:r.geometry,label:null,note:r.reason+" Approximate "+Math.round(r.km!)+" km; "+r.days!.toFixed(1)+" travel days by "+(sea?"ship":"caravan")+".",from:r.from,to:r.to,style:{route:sea?"shipping":"road",named_route_version:1,route_stop_ids:r.stopIds,route_stop_indices:r.stopIndices}});
 }
 // Natural climate colours are not named lore. Only explicit accepted
 // custom biome zones receive a lore-linked polygon.
 for(const zone of plan.biomes){
  const custom=plan.customBiomes?.find(c=>c.id===zone.kind);if(!custom)continue;
  const e=checked(custom.entryId),r=graph.resolved.get(e.id);
  if(e.type!=="biome"||r?.realmId!==named.realmId||!r.ancestors.has(named.worldEntryId))throw Error("A named biome's lore identity or world changed.");
  const parentRings=named.continents.filter(c=>r.ancestors.has(c.entryId)).map(c=>c.geometry);
  if(!dryBiome(zone.pts,parentRings,plan.lakes.map(l=>l.pts)))throw Error(e.name+" no longer fits approved dry land in its parent continent. Use Repair named biomes · free in Artwork & import, then retry.");
  area(layer("named-biomes","biomes","Lore named biomes","#73956b"),e.id,zone.pts,"Accepted authored biome zone; exact physical geometry retained.",{fill:.12});
 }
 if(placements?.items.length){
  if(placements.realmId!==named.realmId)throw Error("Optional placements belong to a different world.");
  const eligible:BindableLore[]=effectiveAtlasLore(entries,edges).map(e=>({...e,is_secret:!!e.is_secret,start_year:e.start_year??null,end_year:e.end_year??null}));
  const validated=validateLorePlacements(placements,eligible,plan);
  for(const kind of loreOverlayKinds){
   const d=loreOverlayDefinitions[kind];
   for(const item of validated.items.filter(i=>i.kind===kind)){
    const candidate:ImportFeature={entryId:item.entryId,kind:d.shape,geometry:item.geometry,label:null,note:"Reviewed optional Atlas lore placement.",from:item.from,to:item.to,style:d.shape==="area"?{fill:.16,border:kind==="culture"?"dashed":"solid"}:d.shape==="line"?{route:"road"}:{}};
    const duplicates=linked.filter(f=>f.entryId===candidate.entryId&&f.kind===candidate.kind&&overlaps(f,candidate));
    if(duplicates.some(f=>pointsEqual(f.geometry,candidate.geometry)&&f.from===candidate.from&&f.to===candidate.to))continue;
    if(duplicates.length)throw Error("An optional lore placement overlaps a named identity for the same era. Review the duplicate before importing.");
    add(layer("optional:"+kind,d.category,d.name,d.color),candidate);
   }
  }
 }
 for(const r of overlay.regions??[])add(layer("proposed-regions","natural","Proposed regions","#d5b875"),{entryId:null,kind:"area",geometry:r.geometry,label:r.label,note:r.note,from:null,to:null,style:{border:"dashed",fill:.04,region_proposal:true}});
 const development={resources:layer("proposed-resources","economy","Proposed resources","#c9a227"),settlements:layer("proposed-settlements","settlements","Proposed settlement sites","#d4a24c"),infrastructure:layer("proposed-infrastructure","infrastructure","Proposed trade routes","#b07a3c")};
 for(const f of overlay.development??[]){
  if(linked.some(i=>i.kind===f.kind&&pointsEqual(i.geometry,f.geometry)))continue;
  add(development[f.layer],{entryId:null,kind:f.kind,geometry:f.geometry,label:f.label,note:f.note,from:null,to:null,style:{border:"dashed",development_proposal:true}});
 }
 const covered=new Set(linked.map(f=>f.entryId)),omitted=graph.scoped.filter(e=>e.id!==named.worldEntryId&&e.type!=="world"&&!covered.has(e.id)&&!(e.type==="continent"&&(landmassRole(e)==="northPole"&&coast.poles.north!=="land"||landmassRole(e)==="southPole"&&coast.poles.south!=="land"))).map(e=>({entryId:e.id,name:e.name,type:e.type,reason:graph.conflicts.has(e.id)?"Conflicting geographic home":namedAreaLayer(e)==="historical"?"Historical geography requires separate review":"No imported reviewed geometry"}));
 const result=[...layers.values()],featureCount=result.reduce((n,l)=>n+l.features.length,0);
 if(featureCount>1200)throw Error("The complete reviewed feature manifest exceeds the supported import capacity. No map was written.");
 return {worldEntryId:named.worldEntryId,realmId:named.realmId,worldName:catalog.world.name,layers:result,featureCount,linkedFeatures:linked.length,linkedIdentities:covered.size,omitted,unassignedOutlines:plan.landmasses.length-assigned.size};
}
export type NamedWorldImport=ReturnType<typeof compileNamedWorldImport>;
/** Verify the actual returned database geometry, linked identity, layer,
 * time and route stop metadata. Match a multiset rather than relying on
 * insertion order or a count-only check. Postgres JSON object key order
 * is not significant. */
type StoredFeature={layer_id:string|null;lore_entry_id:string|null;kind:string;geometry:unknown;label:string|null;note?:string|null;valid_from:number|null;valid_to:number|null;style:unknown};
function stable(value:unknown):string{
 if(Array.isArray(value))return "["+value.map(stable).join(",")+"]";
 if(value!==null&&typeof value==="object")return "{"+Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+":"+stable(v)).join(",")+"}";
 return JSON.stringify(value??null);
}
const featureKey=(f:StoredFeature)=>stable([f.layer_id,f.lore_entry_id,f.kind,f.geometry,f.label,f.note??null,f.valid_from,f.valid_to,f.style]);
export function verifyNamedImportFeatures(manifest:NamedWorldImport,layers:ReadonlyMap<string,string>,stored:readonly StoredFeature[]){
 if(stored.length!==manifest.featureCount)return false;
 const counts=new Map<string,number>();
 for(const l of manifest.layers){
  const id=layers.get(l.key);if(!id)return false;
  for(const f of l.features){
   const key=featureKey({layer_id:id,lore_entry_id:f.entryId,kind:f.kind,geometry:f.geometry,label:f.label,note:f.note,valid_from:f.from,valid_to:f.to,style:f.style});
   counts.set(key,(counts.get(key)??0)+1);
  }
 }
 for(const row of stored){const k=featureKey(row),n=counts.get(k)??0;if(n===0)return false;if(n===1)counts.delete(k);else counts.set(k,n-1);}
 return counts.size===0;
}

