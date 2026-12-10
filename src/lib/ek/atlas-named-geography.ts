import polygonClipping from "polygon-clipping";
import {bbox,type Pt} from "./geometry";
import {polygonArea} from "./landmass";
import {loreBoundary} from "./lore-drafts";
import {regionBoundaryWithin,regionPayloadBytes} from "./atlas-region-vectors";
import {clipBiomeProposalToDryLand} from "./map-biome-clipping";
import {effectiveAtlasLore,atlasGeographicScope,resolveGeographicRealms,type GeographicEntry,type LocationEdge} from "./geographic-realm";
import {landmassRole} from "./atlas-silhouette-lore";
import type {ApprovedCoastlines} from "./approved-coastlines";
import {namedGeographyExportSchema,namedGeographySchema,type NamedGeography,type NamedGeographyExport,type NamedRegion,type NamedRegionKind} from "./atlas-named-geography-schema";

export type NamedRegionTarget={entry:GeographicEntry;kind:NamedRegionKind;parentEntryId:string|null;parentIds:string[];group:string|null};
export type NamedCatalog={world:GeographicEntry;continents:GeographicEntry[];regions:NamedRegionTarget[]};
const whole:Pt[]=[[0,0],[1,0],[1,1],[0,1]];
const close=(p:Pt[]):Pt[]=>[...p,p[0]];
const area=(p:Pt[][][])=>p.reduce((sum,poly)=>sum+polygonArea(poly[0])-poly.slice(1).reduce((n,h)=>n+polygonArea(h),0),0);
export function namedRegionKind(entry:GeographicEntry):NamedRegionKind{
 const props=Array.isArray(entry.properties)?entry.properties:[];
 const explicit=String(props.find(p=>p&&typeof p.key==="string"&&/^(region type|geographic kind|region kind)$/i.test(p.key.trim()))?.value??"").trim().toLowerCase();
 if(/^(marine|ocean|sea|strait|gulf|water)$/.test(explicit))return "marine";
 if(/^(subsurface|underground|subterranean)$/.test(explicit))return "subsurface";
 if(/^(land|terrestrial|surface)$/.test(explicit))return "land";
 // Use an explicit feature heading, not an incidental mention of a sea.
 const summary=(entry.summary??"").trim(),heading=summary.split(/[—:]/)[0].trim();
 if(/\b(sea|ocean|strait|gulf|channel)\b$/i.test(heading)||/\b(sea|ocean|strait|gulf)\b$/i.test(entry.name))return "marine";
 if(/\b(subsurface|underground|subterranean)\b/i.test(summary)||/\bunder[- ]road\b/i.test(heading))return "subsurface";
 return "land";
}
export function namedCatalog(entries:readonly GeographicEntry[],edges:readonly LocationEdge[],worldId:string|null,coast:ApprovedCoastlines):NamedCatalog|null{
 if(!worldId)return null;
 const scoped=atlasGeographicScope(effectiveAtlasLore(entries,edges),worldId),world=scoped.find(e=>e.id===worldId&&e.type==="world");
 if(!world?.realm_id)return null;
 const allContinents=scoped.filter(e=>e.type==="continent"),continentIds=new Set(allContinents.map(e=>e.id));
 const continents=allContinents.filter(e=>{
  const role=landmassRole(e);
  return role==="northPole"?coast.poles.north==="land":role==="southPole"?coast.poles.south==="land":true;
 }).sort((a,b)=>a.name.localeCompare(b.name));
 const eligible=new Set(continents.map(e=>e.id)),resolved=resolveGeographicRealms(entries,edges);
 const regions=scoped.filter(e=>e.type==="region").sort((a,b)=>a.name.localeCompare(b.name)).map(entry=>{
  const kind=namedRegionKind(entry),parentIds=[...(resolved.get(entry.id)?.ancestors??[])].filter(id=>continentIds.has(id)).sort();
  const parentEntryId=parentIds.length===1?parentIds[0]:null;
  // Shared or absent terrestrial parents must be corrected in lore.
  // Water bodies may be linked directly to the world.
  const group=kind==="marine"?(parentIds.length===0||parentEntryId&&eligible.has(parentEntryId)?"marine":null):(parentEntryId&&eligible.has(parentEntryId)?parentEntryId:null);
  return {entry,kind,parentEntryId,parentIds,group};
 });
 return {world,continents,regions};
}
export function validNamedContinentAnchor(entry:GeographicEntry,anchor:number,coast:ApprovedCoastlines){
 const ring=coast.rings[anchor];if(!ring)return false;const role=landmassRole(entry);
 return role==="northPole"?ring.some(p=>p[1]===0):role==="southPole"?ring.some(p=>p[1]===1):true;
}
export function namedParentRings(g:NamedGeography,parentId:string|null,coast:ApprovedCoastlines){
 return parentId?g.assignments.filter(a=>a.entryId===parentId).map(a=>coast.rings[a.anchor]).filter(Boolean):[];
}
export function waterOnly(geometry:Pt[],coast:ApprovedCoastlines){
 try{for(const ring of coast.rings){
  const a=bbox(geometry),b=bbox(ring);if(a.x0>=b.x1||a.x1<=b.x0||a.y0>=b.y1||a.y1<=b.y0)continue;
  if(area(polygonClipping.intersection([close(geometry)],[close(ring)]))>Math.min(1e-10,polygonArea(geometry)*1e-8))return false;
 }return true;}catch{return false;}
}
function nearParent(geometry:Pt[],parents:Pt[][]){
 const a=bbox(geometry);
 return parents.some(p=>{const b=bbox(p),margin=.025;return a.x0<=b.x1+margin&&a.x1>=b.x0-margin&&a.y0<=b.y1+margin&&a.y1>=b.y0-margin;});
}
/** This validation runs for saved drafts and final import. Overlap between
 * named region entries is intentional; the source is not a colour partition. */
export function validateNamedGeometry(g:NamedGeography,coast:ApprovedCoastlines){
 if(g.assignments.some(a=>!coast.rings[a.anchor]))throw Error("A named continent has no approved landmass.");
 for(const r of g.areas){
  if(!loreBoundary("region",r.geometry,400))throw Error("A named region has an invalid outline.");
  const parents=namedParentRings(g,r.parentEntryId,coast);
  if(r.kind==="marine"){
   if(!waterOnly(r.geometry,coast)||r.parentEntryId&&(!parents.length||!nearParent(r.geometry,parents)))throw Error("A marine region is not in eligible water near its parent.");
  }else if(!r.parentEntryId||!parents.some(p=>regionBoundaryWithin(r.geometry,p)))throw Error("A named land region extends outside its approved parent continent.");
 }
 return g;
}
export function validateNamedLore(g:NamedGeography,catalog:NamedCatalog|null,coast:ApprovedCoastlines){
 if(!catalog||catalog.world.id!==g.worldEntryId||catalog.world.realm_id!==g.realmId)throw Error("The selected world or its lore has changed.");
 const continents=new Set(catalog.continents.map(e=>e.id)),regions=new Map(catalog.regions.map(r=>[r.entry.id,r]));
 if(g.assignments.some(a=>!continents.has(a.entryId)))throw Error("A continent identity is no longer eligible in this world.");
 for(const a of g.assignments)if(!validNamedContinentAnchor(catalog.continents.find(e=>e.id===a.entryId)!,a.anchor,coast))throw Error("A permanent polar continent must match an outline touching its selected pole.");
 for(const r of g.areas){
  const target=regions.get(r.entryId);
  if(!target||!target.group||r.kind!==target.kind||r.parentEntryId!==target.parentEntryId)throw Error("A named region's lore or parent continent has changed. Review the region placement again.");
 }
 return validateNamedGeometry(g,coast);
}
export function missingNamedContinents(g:NamedGeography,catalog:NamedCatalog){return catalog.continents.filter(e=>!g.assignments.some(a=>a.entryId===e.id));}
export function missingNamedRegions(g:NamedGeography,catalog:NamedCatalog){return catalog.regions.filter(r=>!g.areas.some(a=>a.entryId===r.entry.id));}
export function eligibleNamedTarget(g:NamedGeography,t:NamedRegionTarget,coast:ApprovedCoastlines){
 return !!t.group&&(!t.parentEntryId||namedParentRings(g,t.parentEntryId,coast).length>0);
}
export function recoverNamedRegion(target:NamedRegionTarget,geometry:Pt[],reason:string,g:NamedGeography,coast:ApprovedCoastlines):NamedRegion|null{
 if(!eligibleNamedTarget(g,target,coast)||!loreBoundary("region",geometry,40))return null;
 const parents=namedParentRings(g,target.parentEntryId,coast);
 const clipped=target.kind==="marine"?clipBiomeProposalToDryLand(geometry,[whole],coast.rings):clipBiomeProposalToDryLand(geometry,parents);
 if(!clipped||polygonArea(clipped)<Math.max(1e-6,polygonArea(geometry)*.35))return null;
 const region:NamedRegion={entryId:target.entry.id,name:target.entry.name.slice(0,120),parentEntryId:target.parentEntryId,kind:target.kind,geometry:clipped,note:(reason+(polygonArea(clipped)<polygonArea(geometry)*.999?" · Clipped to permitted geography.":"")).slice(0,320)};
 try{validateNamedGeometry({...g,areas:[region]},coast);return region;}catch{return null;}
}
/** Merge only the requested batch. Never erase successful other batches,
 * or replace an existing successful area with an omitted/invalid proposal. */
export function mergeNamedRegionBatch(g:NamedGeography,targets:NamedRegionTarget[],proposals:{entryId:string;geometry:Pt[];reason:string}[],coast:ApprovedCoastlines,maxBytes:number){
 const areas=[...g.areas],issues=g.issues.filter(i=>!targets.some(t=>t.entry.id===i.entryId));let recovered=0;
 for(const target of targets){
  const rows=proposals.filter(p=>p.entryId===target.entry.id),candidate=rows.length===1?recoverNamedRegion(target,rows[0].geometry,rows[0].reason,g,coast):null;
  if(!candidate){issues.push({entryId:target.entry.id,reason:rows.length===1?"Proposed outline did not fit its permitted parent/water geometry.":rows.length?"Duplicate proposals; review again.":"Spark omitted this region."});continue;}
  const next=[...areas.filter(a=>a.entryId!==candidate.entryId),candidate];
  if(next.length>80||next.reduce((n,a)=>n+a.geometry.length,0)>4000||regionPayloadBytes(next)>maxBytes){issues.push({entryId:target.entry.id,reason:"Saved geometry budget reached. Remove an unnecessary proposal or use a smaller outline."});continue;}
  areas.splice(0,areas.length,...next);recovered++;
 }
 return {next:namedGeographySchema.parse({...g,areas,issues:issues.slice(0,80),approved:false}),recovered};
}
export function materializeNamedGeography(g:NamedGeography|undefined,coast:ApprovedCoastlines,catalog:NamedCatalog|null):NamedGeographyExport|undefined{
 if(!g?.approved)return undefined;
 validateNamedLore(g,catalog,coast);
 const names=new Map(catalog!.continents.map(e=>[e.id,e.name]));
 return namedGeographyExportSchema.parse({worldEntryId:g.worldEntryId,realmId:g.realmId,continents:g.assignments.map(a=>({...a,name:names.get(a.entryId)!.slice(0,120),geometry:coast.rings[a.anchor]})),areas:g.areas});
}
export function validateNamedExport(value:NamedGeographyExport,coast:ApprovedCoastlines,catalog:NamedCatalog|null){
 const v=namedGeographyExportSchema.parse(value);
 if(v.continents.some(c=>JSON.stringify(c.geometry)!==JSON.stringify(coast.rings[c.anchor])))throw Error("Named continent outlines no longer match the world plan.");
 validateNamedLore({worldEntryId:v.worldEntryId,realmId:v.realmId,assignments:v.continents.map(({entryId,anchor})=>({entryId,anchor})),continentsApproved:true,areas:v.areas,issues:[],approved:true},catalog,coast);
 return v;
}
export function namedGeographyContext(g:NamedGeography|undefined,coast:ApprovedCoastlines,names:ReadonlyMap<string,string>){
 if(!g?.approved)return "";
 const bounds=(pts:Pt[])=>{const b=bbox(pts);return [b.x0,b.y0,b.x1,b.y1].map(v=>v.toFixed(3)).join(",");};
 return "\nReviewed named geography; global normalized bounding boxes [west,north,east,south], not political borders. Preserve the recorded placements. "+g.assignments.map(a=>(names.get(a.entryId)??a.entryId)+" landmass "+(a.anchor+1)+" ["+bounds(coast.rings[a.anchor])+"]").join("; ")+". Regions: "+g.areas.map(a=>a.name+" ("+a.kind+") ["+bounds(a.geometry)+"]").join("; ")+". Do not render region labels or boundaries into base artwork.";
}

// The user owns all saved identities. Clear deterministic polar proposals
// can be added, but the AI only receives unmatched lore as writable targets.
export function prepareContinentMatches(catalog:NamedCatalog,coast:ApprovedCoastlines,existing:NamedGeography["assignments"]){
 const fixed=[...existing],occupied=new Set(existing.map(a=>a.anchor)),assigned=new Set(existing.map(a=>a.entryId));
 for(const pole of ["northPole","southPole"] as const){
  const candidates=catalog.continents.filter(e=>landmassRole(e)===pole&&!assigned.has(e.id));
  if(candidates.length!==1)continue;
  const e=candidates[0],anchors=coast.rings.map((_,i)=>i).filter(i=>!occupied.has(i)&&validNamedContinentAnchor(e,i,coast));
  if(anchors.length!==1)continue;
  fixed.push({entryId:e.id,anchor:anchors[0]});occupied.add(anchors[0]);assigned.add(e.id);
 }
 const missing=catalog.continents.flatMap((entry,lore)=>assigned.has(entry.id)?[]:[{entry,lore}]);
 const summary=coast.rings.map((ring,anchor)=>{
  const b=bbox(ring),owner=fixed.find(a=>a.anchor===anchor),round=(n:number)=>Math.round(n*10000)/10000;
  return {anchor,mapNumber:anchor+1,area:round(polygonArea(ring)),bounds:[b.x0,b.y0,b.x1,b.y1].map(round),northPole:ring.some(p=>p[1]===0),southPole:ring.some(p=>p[1]===1),fixedLore:owner?catalog.continents.findIndex(e=>e.id===owner.entryId):null};
 });
 return {fixed,missing,summary};
}
export function mergeContinentMatches(catalog:NamedCatalog,coast:ApprovedCoastlines,plan:ReturnType<typeof prepareContinentMatches>,matches:readonly {lore:number;anchor:number}[]){
 const fixed=[...plan.fixed],occupied=new Set(fixed.map(a=>a.anchor)),assigned=new Set(fixed.map(a=>a.entryId)),allowed=new Set(plan.missing.map(m=>m.lore));
 const usedNew=new Set<number>();
 for(const m of matches){
  const e=catalog.continents[m.lore];
  if(!allowed.has(m.lore)||!e||occupied.has(m.anchor)||!validNamedContinentAnchor(e,m.anchor,coast))continue;
  const role=landmassRole(e);
  // Only a named island chain may acquire multiple new outlines in one
  // automated match. Existing manual multi-outline choices remain intact.
  if(assigned.has(e.id)&&(role!=="islands"||!usedNew.has(m.lore)))continue;
  // A distinct named permanent pole has priority over ordinary landmasses.
  const ring=coast.rings[m.anchor];
  if(role!=="northPole"&&catalog.continents.some(c=>landmassRole(c)==="northPole")&&ring.some(p=>p[1]===0))continue;
  if(role!=="southPole"&&catalog.continents.some(c=>landmassRole(c)==="southPole")&&ring.some(p=>p[1]===1))continue;
  fixed.push({entryId:e.id,anchor:m.anchor});occupied.add(m.anchor);assigned.add(e.id);usedNew.add(m.lore);
 }
 return fixed;
}
