import polygonClipping from "polygon-clipping";
import {bbox,type Pt} from "./geometry";
import {polygonArea} from "./landmass";
import {loreBoundary} from "./lore-drafts";
import {regionBoundaryWithin,regionPayloadBytes} from "./atlas-region-vectors";
import {clipBiomeProposalToDryLand} from "./map-biome-clipping";
import {effectiveAtlasLore,atlasGeographicScope,resolveGeographicRealms,type GeographicEntry,type LocationEdge} from "./geographic-realm";
import {landmassRole,landmassSizeRank} from "./atlas-silhouette-lore";
import type {ApprovedCoastlines} from "./approved-coastlines";
import {MAX_NAMED_AREAS,MAX_NAMED_AREA_VERTICES,namedAreaLayerSchema,namedGeographyExportSchema,namedGeographySchema,type NamedAreaLayer,type NamedGeography,type NamedGeographyExport,type NamedRegion,type NamedRegionKind} from "./atlas-named-geography-schema";

export type NamedRegionTarget={entry:GeographicEntry;kind:NamedRegionKind;parentEntryId:string|null;parentIds:string[];group:string|null};
export type NamedCatalog={world:GeographicEntry;continents:GeographicEntry[];regions:NamedRegionTarget[];polarIssues?:string[]};
const whole:Pt[]=[[0,0],[1,0],[1,1],[0,1]];
const close=(p:Pt[]):Pt[]=>[...p,p[0]];
const area=(p:Pt[][][])=>p.reduce((sum,poly)=>sum+polygonArea(poly[0])-poly.slice(1).reduce((n,h)=>n+polygonArea(h),0),0);
export function namedRegionKind(entry:GeographicEntry):NamedRegionKind{
 const props=Array.isArray(entry.properties)?entry.properties:[];
 const explicit=String(props.find(p=>p&&typeof p.key==="string"&&/^(region type|geographic kind|region kind)$/i.test(p.key.trim()))?.value??"").trim().toLowerCase();
 if(/^(marine|ocean|sea|strait|gulf|water)$/.test(explicit))return "marine";
 if(/^(subsurface|underground|subterranean)$/.test(explicit))return "subsurface";
 if(/^(land|terrestrial|surface)$/.test(explicit))return "land";
 if(props.some(p=>p&&typeof p.key==="string"&&p.key.trim().toLowerCase()==="atlas layer"&&String(p.value??"").trim().toLowerCase()==="ocean"))return "marine";
 // Use an explicit feature heading, not an incidental mention of a sea.
 const summary=(entry.summary??"").trim(),heading=summary.split(/[—:]/)[0].trim();
 if(/\b(sea|ocean|strait|gulf|channel)\b$/i.test(heading)||/\b(sea|ocean|strait|gulf)\b$/i.test(entry.name))return "marine";
 if(/\b(subsurface|underground|subterranean)\b/i.test(summary)||/\bunder[- ]road\b/i.test(heading))return "subsurface";
 return "land";
}
/** Purpose and physical environment are independent. Old entries stay
 * unclassified rather than being silently promoted to exclusive regions. */
export function namedAreaLayer(entry:GeographicEntry):NamedAreaLayer{
 const props=Array.isArray(entry.properties)?entry.properties:[];
 const explicit=namedAreaLayerSchema.safeParse(String(props.find(p=>p&&typeof p.key==="string"&&p.key.trim().toLowerCase()==="atlas layer")?.value??"").trim().toLowerCase());
 if(explicit.success)return explicit.data;
 if(namedRegionKind(entry)==="marine"&&props.some(p=>p&&typeof p.key==="string"&&/^(marine feature|waterbody type)$/i.test(p.key.trim())&&/^ocean(?: basin)?$/i.test(String(p.value??"").trim())))return "ocean";
 if(entry.type==="kingdom")return "state";
 if(entry.type==="territory")return "political";
 const kind=namedRegionKind(entry);
 return kind==="land"?"unclassified":kind;
}
export const namedAreaLayerLabels:Record<NamedAreaLayer,string>={unclassified:"Unclassified areas",region:"Principal surface regions",landform:"Landforms & mountains",coast:"Coastal features",hydrology:"River basins & watersheds",corridor:"Transport corridors",frontier:"Frontier areas",ocean:"Ocean basins",marine:"Seas & straits",subsurface:"Underground geography",state:"Sovereign states",political:"Political jurisdictions",administrative:"Administrative territories",disputed:"Disputed claims",historical:"Historical borders"};
export function namedLayerForArea(a:NamedRegion,catalog?:NamedCatalog|null):NamedAreaLayer{
 const target=catalog?.regions.find(t=>t.entry.id===a.entryId);
 return target?namedAreaLayer(target.entry):a.layer??(a.kind==="land"?"unclassified":a.kind);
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
 const regions=scoped.filter(e=>["region","kingdom","territory"].includes(e.type)&&namedAreaLayer(e)!=="historical").sort((a,b)=>a.name.localeCompare(b.name)).map(entry=>{
  const kind=namedRegionKind(entry),parentIds=[...(resolved.get(entry.id)?.ancestors??[])].filter(id=>continentIds.has(id)).sort();
  const parentEntryId=parentIds.length===1?parentIds[0]:null;
  // Shared or absent terrestrial parents must be corrected in lore.
  // Water bodies may be linked directly to the world.
  const group=kind==="marine"?(parentIds.length===0||parentEntryId&&eligible.has(parentEntryId)?"marine":null):(parentEntryId&&eligible.has(parentEntryId)?parentEntryId:null);
  return {entry,kind,parentEntryId,parentIds,group};
 });
 const polarIssues=allContinents.flatMap(e=>{
  const role=landmassRole(e);if(role!=="northPole"&&role!=="southPole")return [];
  const authored=String((Array.isArray(e.properties)?e.properties:[]).find(p=>p&&typeof p.key==="string"&&p.key.trim().toLowerCase()==="polar surface")?.value??"").trim().toLowerCase();
  if(!["land","ice","ocean"].includes(authored))return [];
  const pole=role==="northPole"?"north":"south",selected=coast.poles[pole];
  if(authored===selected||selected==="lore")return [];
  const label=(v:string)=>v==="ice"?"floating sea ice":v==="land"?"permanent land":"open ocean";
  return [e.name+" lore specifies "+label(authored)+", but this saved coastline uses "+label(selected)+". Review the silhouette settings; changing an identity cannot change land into water."];
 });
 return {world,continents,regions,polarIssues};
}
export function validNamedContinentAnchor(entry:GeographicEntry,anchor:number,coast:ApprovedCoastlines){
 const ring=coast.rings[anchor];if(!ring)return false;const role=landmassRole(entry);
 const north=coast.poles.north==="land"&&ring.some(p=>p[1]===0),south=coast.poles.south==="land"&&ring.some(p=>p[1]===1);
 // A permanent polar outline is not an ordinary mainland or island.
 // Keep this rule in the identity validator as well as the AI matcher.
 return role==="northPole"?north&&!south:role==="southPole"?south&&!north:!north&&!south;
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
/** Physical containment applies to every outline. Legacy drafts and independent
 * layers may overlap; explicit principal-region conflicts are reviewed separately. */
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
 for(const a of g.assignments)if(!validNamedContinentAnchor(catalog.continents.find(e=>e.id===a.entryId)!,a.anchor,coast))throw Error("A continent identity does not match its selected polar or non-polar outline. Repair required identities in the continent review.");
 for(const r of g.areas){
  const target=regions.get(r.entryId);
  if(!target||!target.group||r.kind!==target.kind||r.parentEntryId!==target.parentEntryId)throw Error("A named region's lore or parent continent has changed. Review the region placement again.");
 }
 if(g.approved&&primaryRegionConflicts(g,catalog).length)throw Error("Principal surface regions overlap. Reopen the region review and refine their boundaries before approval.");
 return validateNamedGeometry(g,coast);
}
function overlapsPrincipal(a:NamedRegion,b:NamedRegion){
 if(a.parentEntryId!==b.parentEntryId||a.kind!=="land"||b.kind!=="land")return false;
 const x=bbox(a.geometry),y=bbox(b.geometry);
 if(x.x0>=y.x1||x.x1<=y.x0||x.y0>=y.y1||x.y1<=y.y0)return false;
 try{return area(polygonClipping.intersection([close(a.geometry)],[close(b.geometry)]))>Math.min(1e-10,Math.min(polygonArea(a.geometry),polygonArea(b.geometry))*1e-8);}catch{return true;}
}
export function primaryRegionConflicts(g:NamedGeography,catalog:NamedCatalog){
 const primary=g.areas.filter(a=>namedLayerForArea(a,catalog)==="region");
 return primary.flatMap((a,i)=>primary.slice(i+1).filter(b=>overlapsPrincipal(a,b)).map(b=>({a,b})));
}
/** Free review-only refinement. Protect smaller, more local candidates first,
 * subtract only genuine same-layer intersections, never expand an outline or
 * move a location. Unsupported fragments stay unresolved, with old revisions
 * intact. Political/cultural/physical overlay geometry is never cut here. */
export function reconcileNamedRegions(g:NamedGeography,catalog:NamedCatalog,coast:ApprovedCoastlines,maxBytes:number){
 if(g.approved||!g.continentsApproved)throw Error("Open the named geography review first.");
 validateNamedLore(g,catalog,coast);
 const classified=g.areas.map(a=>({...a,layer:namedLayerForArea(a,catalog)})),primary=classified.filter(a=>a.layer==="region").sort((a,b)=>polygonArea(a.geometry)-polygonArea(b.geometry)||a.entryId.localeCompare(b.entryId));
 const retained:NamedRegion[]=[],issues=new Map(g.issues.map(i=>[i.entryId,i.reason]));let refined=0,unresolved=0;
 for(const a of primary){
  const blockers=retained.filter(b=>overlapsPrincipal(a,b));
  if(!blockers.length){retained.push(a);continue;}
  const geometry=clipBiomeProposalToDryLand(a.geometry,[a.geometry],blockers.map(b=>b.geometry));
  const candidate=geometry?{...a,geometry,note:(a.note.slice(0,185)+" Refined to avoid overlapping principal surface regions; approximate review outline.").slice(0,320)}:null;
  if(!candidate||polygonArea(candidate.geometry)<polygonArea(a.geometry)*.35||!regionBoundaryWithin(candidate.geometry,a.geometry)||retained.some(b=>overlapsPrincipal(candidate,b))){
   issues.set(a.entryId,"The old extent conflicts with neighbouring principal regions and has no substantial simple remainder. Refine this location separately.");unresolved++;continue;
  }
  retained.push(candidate);issues.delete(a.entryId);refined++;
 }
 const byId=new Map(retained.map(a=>[a.entryId,a]));
 const areas=classified.flatMap(a=>a.layer==="region"?(byId.has(a.entryId)?[byId.get(a.entryId)!]:[]):[a]);
 if(areas.reduce((n,a)=>n+a.geometry.length,0)>MAX_NAMED_AREA_VERTICES||regionPayloadBytes(areas)>maxBytes)throw Error("Refined outlines exceed the saved geometry budget. Review smaller candidates individually.");
 const next=namedGeographySchema.parse({...g,areas,issues:[...issues].map(([entryId,reason])=>({entryId,reason})).slice(0,MAX_NAMED_AREAS),approved:false});
 validateNamedLore(next,catalog,coast);
 if(primaryRegionConflicts(next,catalog).length)throw Error("Some principal region intersections could not be resolved.");
 return {next,refined,unresolved};
}
export function missingNamedContinents(g:NamedGeography,catalog:NamedCatalog){return catalog.continents.filter(e=>!g.assignments.some(a=>a.entryId===e.id));}
export function missingNamedRegions(g:NamedGeography,catalog:NamedCatalog){return catalog.regions.filter(r=>!g.areas.some(a=>a.entryId===r.entry.id));}
export function eligibleNamedTarget(g:NamedGeography,t:NamedRegionTarget,coast:ApprovedCoastlines){
 return !!t.group&&(!t.parentEntryId||namedParentRings(g,t.parentEntryId,coast).length>0);
}
export function recoverNamedRegion(target:NamedRegionTarget,geometry:Pt[],reason:string,g:NamedGeography,coast:ApprovedCoastlines,maxVertices=40):NamedRegion|null{
 if(!eligibleNamedTarget(g,target,coast)||!loreBoundary("region",geometry,maxVertices))return null;
 const parents=namedParentRings(g,target.parentEntryId,coast);
 const clipped=target.kind==="marine"?clipBiomeProposalToDryLand(geometry,[whole],coast.rings):clipBiomeProposalToDryLand(geometry,parents);
 if(!clipped||polygonArea(clipped)<Math.max(1e-6,polygonArea(geometry)*.35))return null;
 const region:NamedRegion={entryId:target.entry.id,name:target.entry.name.slice(0,120),parentEntryId:target.parentEntryId,kind:target.kind,layer:namedAreaLayer(target.entry),geometry:clipped,note:(reason+(polygonArea(clipped)<polygonArea(geometry)*.999?" · Clipped to permitted geography.":"")).slice(0,320)};
 try{validateNamedGeometry({...g,areas:[region]},coast);return region;}catch{return null;}
}
/** Merge only the requested batch. Never erase successful other batches,
 * or replace an existing successful area with an omitted/invalid proposal. */
export function mergeNamedRegionBatch(g:NamedGeography,targets:NamedRegionTarget[],proposals:{entryId:string;geometry:Pt[];reason:string}[],coast:ApprovedCoastlines,maxBytes:number,maxVertices=40){
 const areas=[...g.areas],issues=g.issues.filter(i=>!targets.some(t=>t.entry.id===i.entryId));let recovered=0;
 for(const target of targets){
  const rows=proposals.filter(p=>p.entryId===target.entry.id),candidate=rows.length===1?recoverNamedRegion(target,rows[0].geometry,rows[0].reason,g,coast,maxVertices):null;
  if(!candidate){issues.push({entryId:target.entry.id,reason:rows.length===1?"Proposed outline did not fit its permitted parent/water geometry.":rows.length?"Duplicate proposals; review again.":"Spark omitted this region."});continue;}
  const next=[...areas.filter(a=>a.entryId!==candidate.entryId),candidate];
  if(next.length>MAX_NAMED_AREAS||next.reduce((n,a)=>n+a.geometry.length,0)>MAX_NAMED_AREA_VERTICES||regionPayloadBytes(next)>maxBytes){issues.push({entryId:target.entry.id,reason:"Saved geometry budget reached. Remove an unnecessary proposal or use a smaller outline."});continue;}
  areas.splice(0,areas.length,...next);recovered++;
 }
 return {next:namedGeographySchema.parse({...g,areas,issues:issues.slice(0,MAX_NAMED_AREAS),approved:false}),recovered};
}
export function materializeNamedGeography(g:NamedGeography|undefined,coast:ApprovedCoastlines,catalog:NamedCatalog|null):NamedGeographyExport|undefined{
 if(!g?.approved)return undefined;
 validateNamedLore(g,catalog,coast);
 const names=new Map(catalog!.continents.map(e=>[e.id,e.name]));
 return namedGeographyExportSchema.parse({worldEntryId:g.worldEntryId,realmId:g.realmId,continents:g.assignments.map(a=>({...a,name:names.get(a.entryId)!.slice(0,120),geometry:coast.rings[a.anchor]})),areas:g.areas.map(a=>({...a,name:catalog!.regions.find(t=>t.entry.id===a.entryId)!.entry.name.slice(0,120),layer:namedLayerForArea(a,catalog)}))});
}
export function validateNamedExport(value:NamedGeographyExport,coast:ApprovedCoastlines,catalog:NamedCatalog|null){
 const v=namedGeographyExportSchema.parse(value);
 if(v.continents.some(c=>JSON.stringify(c.geometry)!==JSON.stringify(coast.rings[c.anchor])))throw Error("Named continent outlines no longer match the world plan.");
 if(v.areas.some(a=>a.layer!==undefined&&a.layer!==namedLayerForArea(a,catalog)))throw Error("A named area classification changed. Review its placement again.");
 validateNamedLore({worldEntryId:v.worldEntryId,realmId:v.realmId,assignments:v.continents.map(({entryId,anchor})=>({entryId,anchor})),continentsApproved:true,areas:v.areas,issues:[],approved:true},catalog,coast);
 return v;
}
export function namedGeographyContext(g:NamedGeography|undefined,coast:ApprovedCoastlines,names:ReadonlyMap<string,string>){
 if(!g?.approved)return "";
 const bounds=(pts:Pt[])=>{const b=bbox(pts);return [b.x0,b.y0,b.x1,b.y1].map(v=>v.toFixed(3)).join(",");};
 return "\nReviewed named geography; global normalized bounding boxes [west,north,east,south]. Layers distinguish landscape, physical features and political claims; a bounding box is not a surveyed border. Preserve the reviewed positions. "+g.assignments.map(a=>(names.get(a.entryId)??a.entryId)+" landmass "+(a.anchor+1)+" ["+bounds(coast.rings[a.anchor])+"]").join("; ")+". Regions: "+g.areas.map(a=>a.name+" ("+(a.layer??a.kind)+") ["+bounds(a.geometry)+"]").join("; ")+". Do not render region labels or boundaries into base artwork.";
}

/** Exact surface-area integral for straight edges in the accepted
 * equirectangular frame. Longitude edges are not wrapped: the saved
 * rings already split at the seam. Avoid mistaking a wide polar band
 * for the largest physical mainland. Returns a fraction of a sphere. */
export function sphericalOutlineArea(ring:Pt[]){
 let sum=0;
 for(let i=0;i<ring.length;i++){
  const [x,y]=ring[i],[u,v]=ring[(i+1)%ring.length],dy=v-y;
  const mean=Math.abs(dy)<1e-10?Math.cos(Math.PI*(y+v)/2):(Math.sin(Math.PI*v)-Math.sin(Math.PI*y))/(Math.PI*dy);
  sum+=(u-x)*mean;
 }
 return Math.min(1,Math.abs(sum)/2);
}
function requiredLargest(catalog:NamedCatalog,coast:ApprovedCoastlines){
 const ranked=catalog.continents.filter(e=>landmassRole(e)==="major"&&landmassSizeRank(e)===1);
 if(ranked.length!==1)return null;
 const eligible=coast.rings.flatMap((ring,anchor)=>{
  const polar=(coast.poles.north==="land"&&ring.some(p=>p[1]===0))||(coast.poles.south==="land"&&ring.some(p=>p[1]===1));
  return polar?[]:[{anchor,area:sphericalOutlineArea(ring)}];
 }).sort((a,b)=>b.area-a.area||a.anchor-b.anchor);
 const largest=eligible[0]?.area??0;
 return {entry:ranked[0],anchors:eligible.filter(r=>largest>0&&largest-r.area<=1e-10).map(r=>r.anchor)};
}
/** Only check at new continent approval. Existing approved revisions
 * are still readable, and manual assignments are never silently moved. */
export function largestMainlandReviewIssue(catalog:NamedCatalog,coast:ApprovedCoastlines,assignments:NamedGeography["assignments"]){
 const rule=requiredLargest(catalog,coast);if(!rule)return null;
 if(assignments.some(a=>a.entryId===rule.entry.id&&rule.anchors.includes(a.anchor)))return null;
 if(!rule.anchors.length)return rule.entry.name+" requires a non-polar mainland, but none is available.";
 return rule.entry.name+" must include the largest non-polar mainland (outline "+rule.anchors.map(i=>"#"+(i+1)).join(" or ")+"). Adjust the saved identity before approving; no coastline will move.";
}

/** Explicit user-invoked repair of identities only. Never move coastlines,
 * guess the identity of a displaced continent, or discard compatible
 * manual assignments. Ambiguous pole outlines remain unassigned. */
export function repairRequiredContinentMatches(catalog:NamedCatalog,coast:ApprovedCoastlines,existing:NamedGeography["assignments"]){
 const entries=new Map(catalog.continents.map(e=>[e.id,e]));
 const largest=requiredLargest(catalog,coast);
 const required:NamedGeography["assignments"]=[];
 for(const role of ["northPole","southPole"] as const){
  const candidates=catalog.continents.filter(e=>landmassRole(e)===role);
  if(candidates.length!==1)continue;
  const entry=candidates[0],anchors=coast.rings.map((_,i)=>i).filter(i=>validNamedContinentAnchor(entry,i,coast));
  if(anchors.length===1)required.push({entryId:entry.id,anchor:anchors[0]});
 }
 if(largest?.anchors.length){
  const retained=existing.find(a=>a.entryId===largest.entry.id&&largest.anchors.includes(a.anchor));
  if(retained||largest.anchors.length===1)required.push(retained??{entryId:largest.entry.id,anchor:largest.anchors[0]});
 }
 const byAnchor=new Map(required.map(a=>[a.anchor,a.entryId]));
 const byEntry=new Map(required.map(a=>[a.entryId,a.anchor]));
 const retained=existing.filter(a=>{
  const entry=entries.get(a.entryId);
  return !!entry&&validNamedContinentAnchor(entry,a.anchor,coast)&&
    (!byAnchor.has(a.anchor)||byAnchor.get(a.anchor)===a.entryId)&&
    (!byEntry.has(a.entryId)||byEntry.get(a.entryId)===a.anchor||
      (a.entryId===largest?.entry.id&&existing.some(x=>x.entryId===a.entryId&&largest.anchors.includes(x.anchor))));
 });
 const next=[...retained,...required.filter(a=>!retained.some(r=>r.anchor===a.anchor&&r.entryId===a.entryId))];
 const removed=existing.filter(a=>!next.some(n=>n.anchor===a.anchor&&n.entryId===a.entryId));
 const added=next.filter(a=>!existing.some(n=>n.anchor===a.anchor&&n.entryId===a.entryId));
 return {next,removed,added};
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
 // Reserve the explicit rank-one mainland before asking a model. If an
 // author already assigned it or occupied its outline, keep the saved
 // matches and let the review explain the conflict instead of remapping.
 const largest=requiredLargest(catalog,coast);
 if(largest&&!assigned.has(largest.entry.id)){
  const anchor=largest.anchors.find(i=>!occupied.has(i));
  if(anchor!==undefined){fixed.push({entryId:largest.entry.id,anchor});occupied.add(anchor);assigned.add(largest.entry.id);}
 }
 const missing=catalog.continents.flatMap((entry,lore)=>assigned.has(entry.id)?[]:[{entry,lore}]);
 const summary=coast.rings.map((ring,anchor)=>{
  const b=bbox(ring),owner=fixed.find(a=>a.anchor===anchor),round=(n:number)=>Math.round(n*10000)/10000;
  return {anchor,mapNumber:anchor+1,area:round(polygonArea(ring)),surfaceArea:round(sphericalOutlineArea(ring)),bounds:[b.x0,b.y0,b.x1,b.y1].map(round),northPole:ring.some(p=>p[1]===0),southPole:ring.some(p=>p[1]===1),fixedLore:owner?catalog.continents.findIndex(e=>e.id===owner.entryId):null};
 });
 return {fixed,missing,summary};
}
export function mergeContinentMatches(catalog:NamedCatalog,coast:ApprovedCoastlines,plan:ReturnType<typeof prepareContinentMatches>,matches:readonly {lore:number;anchor:number}[]){
 const fixed=[...plan.fixed],occupied=new Set(fixed.map(a=>a.anchor)),assigned=new Set(fixed.map(a=>a.entryId)),allowed=new Set(plan.missing.map(m=>m.lore));
 const usedNew=new Set<number>(),largest=requiredLargest(catalog,coast);
 for(const m of matches){
  const e=catalog.continents[m.lore];
  if(!allowed.has(m.lore)||!e||occupied.has(m.anchor)||!validNamedContinentAnchor(e,m.anchor,coast))continue;
  const role=landmassRole(e);
  if(largest&&(e.id===largest.entry.id?!largest.anchors.includes(m.anchor):!assigned.has(largest.entry.id)&&largest.anchors.includes(m.anchor)))continue;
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
