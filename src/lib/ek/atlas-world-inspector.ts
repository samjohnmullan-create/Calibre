import type {WorldPlan} from "./world-plan";
import type {ApprovedCoastlines} from "./approved-coastlines";
import type {NamedGeography,NamedGeographyExport} from "./atlas-named-geography-schema";
import type {NamedSites} from "./atlas-named-sites-schema";
import type {NamedRoutes} from "./atlas-named-routes-schema";
import type {NamedWater} from "./atlas-named-water-schema";
import type {LorePlacementSet,BindableLore} from "./atlas-lore-binding-schema";
import {isGeographicLore,publicCanonical,permanentLocation,resolveGeographicRealms,type LocationEdge} from "./geographic-realm";
import {namedCatalog,namedAreaLayer,namedAreaLayerLabels,namedRegionKind,materializeNamedGeography,validNamedContinentAnchor,largestMainlandReviewIssue,primaryRegionConflicts} from "./atlas-named-geography";
import {landmassRole,landmassSizeRank} from "./atlas-silhouette-lore";
import {namedSiteTargets,namedSiteChanges,assertNoDuplicateSiteBindings,type SiteEntry} from "./atlas-named-sites";
import {namedRouteTargets,namedRouteChanges,assertNoDuplicateRouteBindings} from "./atlas-named-routes";
import {waterFeatureKind,namedWaterTargets,namedWaterChanges,assertNoDuplicateWaterBindings} from "./atlas-named-water";
import {physicalConsistencyReport} from "./atlas-physical-consistency";
import {buildLivingGeography,guidedLivingAnchors} from "./atlas-living-geography";
import {validateLorePlacements} from "./atlas-lore-bindings";
import {regionBoundaryWithin} from "./atlas-region-vectors";

export const inspectorStates=["reviewed","proposed","missing","stale","conflict","deferred","waiting","not-required"] as const;
export type InspectorState=typeof inspectorStates[number];
export type InspectorStage="geography"|"terrain"|"water"|"sites"|"routes"|"living"|"bindings"|"lore";
export type InspectorRow={entryId:string;name:string;category:string;groupId:string;groupName:string;state:InspectorState;detail:string;stage:InspectorStage};
export type InspectorIssue={key:string;entryId?:string;name?:string;severity:"conflict"|"review"|"info";stage:InspectorStage;detail:string};
export type InspectorInput={worldId:string;coast:ApprovedCoastlines;coastlineLocked:boolean;physical:WorldPlan|null;physicalApproved:boolean;geography?:NamedGeography;sites?:NamedSites;routes?:NamedRoutes;water?:NamedWater;bindings?:LorePlacementSet;bindingsApproved?:boolean};
const norm=(s:unknown)=>String(s??"").trim().toLowerCase().replace(/\s+/g," ");
const prop=(e:SiteEntry,key:string)=>String((Array.isArray(e.properties)?e.properties:[]).find(p=>p&&norm(p.key)===norm(key))?.value??"").trim();
const overlapsYears=(a:SiteEntry,b:SiteEntry)=>(a.start_year??-Infinity)<=(b.end_year??Infinity)&&(b.start_year??-Infinity)<=(a.end_year??Infinity);
const areaTypes=new Set(["region","kingdom","territory"]);
const groupBy=<T,>(items:readonly T[],key:(v:T)=>string)=>{const result=new Map<string,T[]>();for(const item of items){const k=key(item),list=result.get(k)??[];list.push(item);result.set(k,list);}return result;};
/** Inspect the authored graph before generating any physical layers.
 * An explicit world assignment alone does not prove containment.
 * Cycle detection is iterative and only traverses public canonical
 * geographic entries, with worlds treated as roots. */
export function inspectWorldGraph(entries:readonly SiteEntry[],edges:readonly LocationEdge[],worldId:string,realmId:string){
 const safe=entries.filter(publicCanonical),byId=new Map(safe.map(e=>[e.id,e])),geo=safe.filter(e=>isGeographicLore(e.type)),resolved=resolveGeographicRealms(entries,edges);
 const scoped=geo.filter(e=>e.realm_id===realmId||e.realm_id===null&&resolved.get(e.id)?.realms.includes(realmId));
 const parents=new Map<string,string[]>();
 for(const l of edges){
  const a=byId.get(l.source_id),b=byId.get(l.target_id);
  if(!a||!b||a.type==="world"||!isGeographicLore(a.type)||!isGeographicLore(b.type)||!permanentLocation(l))continue;
  const list=parents.get(a.id)??[];list.push(b.id);parents.set(a.id,list);
 }
 const cycles=new Set<string>();
 for(const e of scoped){
  const stack=[...(parents.get(e.id)??[])],seen=new Set<string>();
  while(stack.length){const id=stack.pop()!;if(id===e.id){cycles.add(id);break;}if(seen.has(id))continue;seen.add(id);stack.push(...(parents.get(id)??[]));}
 }
 const issues:InspectorIssue[]=[],conflicts=new Set<string>();
 const issue=(e:SiteEntry,code:string,detail:string,severity:InspectorIssue["severity"]="conflict")=>{
  issues.push({key:code+":"+e.id,entryId:e.id,name:e.name,severity,stage:"lore",detail});if(severity==="conflict")conflicts.add(e.id);
 };
 for(const e of scoped){
  const r=resolved.get(e.id);
  if(e.id===worldId)continue;
  if(e.type==="world"){issue(e,"same-realm-world","Another canonical world uses the selected world's realm. Separate the world identities before mapping.");continue;}
  if(r?.realmId!==realmId){issue(e,"realm-conflict","Permanent geography points to conflicting worlds. Review the containment links.");continue;}
  if(cycles.has(e.id)||[...(r?.ancestors??[])].some(id=>cycles.has(id))){issue(e,"containment-cycle","A circular permanent location path prevents a reliable geographic home.");continue;}
  if(!r?.ancestors.has(worldId)){issue(e,"missing-root","No permanent located-within path reaches the selected world. Review its geographic home.");continue;}
  const continents=[...r.ancestors].filter(id=>id!==e.id&&byId.get(id)?.type==="continent");
  if(e.type==="continent"&&continents.length){issue(e,"nested-continent","A continent is contained by another continent. Review whether this is instead an island or a region.");continue;}
  const needsOne=e.type==="settlement"||e.type==="biome"||e.type==="landmark"||areaTypes.has(e.type)&&namedRegionKind(e)!=="marine";
  if(needsOne&&continents.length!==1)issue(e,"continent-parent",continents.length?"More than one parent continent. Review permanent location links.":"No unique parent continent; assign a geographic home.");
 }
 const ids=groupBy(scoped.filter(e=>!!prop(e,"Atlas ID")),e=>norm(prop(e,"Atlas ID")));
 for(const same of ids.values())if(same.length>1)for(const e of same)issue(e,"duplicate-id","The Atlas ID "+prop(e,"Atlas ID").slice(0,80)+" is shared by "+same.length+" geographic records. Use unique stable identities.");
 // Similar display names are not automatically duplicates. Flag only
 // exact normalized names of the same type with the same direct parents
 // and overlapping lifetimes, and never delete them.
 const names=groupBy(scoped.filter(e=>e.id!==worldId),e=>e.type+"|"+norm(e.name)+"|"+[...new Set(parents.get(e.id)??[])].sort().join(","));
 for(const same of names.values())if(same.length>1)for(const e of same)if(same.some(other=>other.id!==e.id&&overlapsYears(e,other)))issue(e,"duplicate-name","Another same-type record with this name and geographic parent overlaps its recorded era. Check whether they are distinct places.","review");
 return {scoped,resolved,byId,issues,conflicts,unassigned:geo.filter(e=>e.type!=="world"&&resolved.get(e.id)?.status==="unassigned").length};
}
const coverage=(rows:readonly InspectorRow[])=>{
 const counts=Object.fromEntries(inspectorStates.map(s=>[s,rows.filter(r=>r.state===s).length])) as Record<InspectorState,number>;
 const total=rows.length-counts["not-required"];
 return {total,counts,reviewed:counts.reviewed};
};
export function buildWorldInspector(input:InspectorInput,entries:readonly SiteEntry[],edges:readonly LocationEdge[],bodies:ReadonlyMap<string,string>){
 const world=entries.find(e=>e.id===input.worldId&&e.type==="world"&&publicCanonical(e)&&e.realm_id);
 if(!world?.realm_id)throw Error("Select a canonical world with an explicit realm before inspecting geography.");
 const realmId=world.realm_id,graph=inspectWorldGraph(entries,edges,world.id,realmId),catalog=namedCatalog(entries,edges,world.id,input.coast);
 if(!catalog)throw Error("The selected world's geographic catalogue is unavailable.");
 const g=input.geography,plan=input.physical,issues=[...graph.issues],rows:InspectorRow[]=[];
 for(const [index,detail] of (catalog.polarIssues??[]).entries())issues.push({key:"polar-surface:"+index,severity:"review",stage:"geography",detail});
 const add=(key:string,stage:InspectorStage,detail:string,severity:InspectorIssue["severity"]="review")=>issues.push({key,stage,detail,severity});
 const groupFor=(e:SiteEntry)=>{
  const parentIds=[...(graph.resolved.get(e.id)?.ancestors??[])].filter(id=>graph.byId.get(id)?.type==="continent");
  if(parentIds.length===1)return {groupId:parentIds[0],groupName:graph.byId.get(parentIds[0])!.name};
  if(parentIds.length>1)return {groupId:"shared",groupName:"Shared / conflicting continents"};
  if(areaTypes.has(e.type)&&namedRegionKind(e)==="marine")return {groupId:"marine",groupName:"World waters"};
  return {groupId:"world",groupName:"World-level / no continent"};
 };
 const row=(e:SiteEntry,category:string,stage:InspectorStage,state:InspectorState,detail:string)=>{
  const conflict=graph.conflicts.has(e.id);
  rows.push({entryId:e.id,name:e.name,category,stage:conflict?"lore":stage,...groupFor(e),state:conflict?"conflict":state,detail:conflict?"Resolve geographic identity or containment conflicts in lore.":detail});
 };
 const geoScoped=graph.scoped.filter(e=>e.type!=="world");
 const continents=new Map(catalog.continents.map(e=>[e.id,e])),areas=new Map(catalog.regions.map(t=>[t.entry.id,t]));
 const assignments=g?.assignments??[],savedAreas=new Map(g?.areas.map(a=>[a.entryId,a])??[]);
 const matchedCoasts=new Set<number>(),eligibleGeo=g?.worldEntryId===world.id&&g.realmId===realmId,overlapIds=new Set<string>();
 let rankIssue:string|null=null;
 let named:NamedGeographyExport|undefined;
 if(g&&!eligibleGeo)add("geography-world","geography","Saved named identities belong to a different world. Review the named geography.","conflict");
 if(g&&eligibleGeo){
  rankIssue=largestMainlandReviewIssue(catalog,input.coast,g.assignments);
  if(rankIssue)add("mainland-size","geography",rankIssue);
  const overlap=primaryRegionConflicts(g,catalog);
  if(overlap.length){for(const p of overlap){overlapIds.add(p.a.entryId);overlapIds.add(p.b.entryId);}add("principal-overlap","geography",overlap.length+" pair(s) of principal surface regions overlap. Refine those outlines; independent physical and political layers may overlap.","conflict");}
  if(g.approved){try{named=materializeNamedGeography(g,input.coast,catalog);}catch{add("named-geography-stale","geography","Saved named geography no longer validates against current lore. Reconcile its identities or parent outlines before trusting dependent placements.","conflict");}}
 }
 const ready=!!named&&!!plan&&input.physicalApproved;
 const phaseWaiting=!input.coastlineLocked?"Lock the coastlines first.":!named?"Approve current named geography first.":"Approve elevation, hydrology, climate and biomes first.";
 for(const e of geoScoped){
  if(e.type==="continent"){
   const target=continents.get(e.id),matches=eligibleGeo?assignments.filter(a=>a.entryId===e.id):[];
   if(!target){
    const role=landmassRole(e),polar=role==="northPole"&&input.coast.poles.north!=="land"||role==="southPole"&&input.coast.poles.south!=="land";
    row(e,"Continents","geography",polar?"not-required":"conflict",polar?"Selected pole is water or floating ice, not permanent land.":"Not currently eligible for this world's continent catalogue.");continue;
   }
   const rankConflict=!!rankIssue&&landmassRole(e)==="major"&&landmassSizeRank(e)===1;
   const valid=matches.length>0&&matches.every(a=>validNamedContinentAnchor(target,a.anchor,input.coast));
   if(valid&&!graph.conflicts.has(e.id))for(const m of matches)matchedCoasts.add(m.anchor);
   row(e,"Continents","geography",!input.coastlineLocked?"waiting":!matches.length?"missing":rankConflict?"conflict":!valid?"stale":g?.continentsApproved?"reviewed":"proposed",!input.coastlineLocked?phaseWaiting:!matches.length?"No assigned permanent landmass outline.":rankConflict?"Assigned identity does not satisfy the authored largest-mainland rule.":!valid?"The assigned coastline no longer matches the continent's geographic role.":matches.length+" matching coastline outline(s).");
   continue;
  }
  if(areaTypes.has(e.type)){
   const layer=namedAreaLayer(e),category=namedAreaLayerLabels[layer],target=areas.get(e.id),saved=eligibleGeo?savedAreas.get(e.id):undefined;
   if(layer==="historical"){row(e,category,"geography","deferred","Historical border requires its own dated geography review.");continue;}
   if(!target?.group){row(e,category,"geography","conflict","This area has no eligible geographic parent or marine group.");continue;}
   if(!input.coastlineLocked||!g?.continentsApproved){row(e,category,"geography","waiting",!input.coastlineLocked?phaseWaiting:"Approve continent identities before reviewing their regions.");continue;}
   if(!saved){row(e,category,"geography","missing",g.issues.find(i=>i.entryId===e.id)?.reason??"No reviewed outline for this named area.");continue;}
   const stale=saved.kind!==target.kind||saved.parentEntryId!==target.parentEntryId||saved.layer!==undefined&&saved.layer!==layer||saved.name!==e.name.slice(0,120);
   row(e,category,"geography",overlapIds.has(e.id)?"conflict":stale?"stale":g.approved?"reviewed":"proposed",overlapIds.has(e.id)?"Principal surface region overlaps another principal surface region. Refine its outline.":stale?"Area name, classification or parent changed. Reconcile named geography.":"Existing named outline; independent layers retain their own boundaries.");
   continue;
  }
  if(e.type==="biome"){
   const custom=plan?.customBiomes?.find(b=>b.entryId===e.id),zones=custom?plan!.biomes.filter(z=>z.kind===custom.id):[];
   const rings=named?.continents.filter(c=>c.entryId===groupFor(e).groupId).map(c=>c.geometry)??[];
   const fits=zones.length>0&&zones.every(z=>rings.some(r=>regionBoundaryWithin(z.pts,r)));
   row(e,"Named biomes","terrain",!ready?"waiting":!zones.length?"missing":!fits?"stale":"reviewed",!ready?phaseWaiting:!zones.length?"No accepted authored biome zone. Climate classes alone do not establish a named forest or habitat.":!fits?"A named biome zone does not fit its current parent continent.":"Accepted authored biome zone(s) linked by lore identity.");
  }
 }
 if(g&&eligibleGeo){
  const removed=g.assignments.filter(a=>!continents.has(a.entryId)).length+g.areas.filter(a=>!areas.has(a.entryId)).length;
  if(removed)add("removed-areas","geography",removed+" saved geographic assignment(s) are no longer eligible. Reconcile them without exposing unavailable names.");
 }
 // Only use accepted current geo + physical layers for downstream checks.
 // Report every eligible entry even if the detailed validator cannot run.
 const siteRows=geoScoped.filter(e=>e.type==="settlement"||e.type==="landmark"&&!waterFeatureKind(e));
 const waterRows=geoScoped.filter(e=>!!waterFeatureKind(e)),routeRows=geoScoped.filter(e=>e.type==="road");
 let usableSites:NamedSites|undefined,usableWater:NamedWater|undefined,usableRoutes:NamedRoutes|undefined;
 const absent=(list:SiteEntry[],stage:InspectorStage,category:(e:SiteEntry)=>string,detail:string)=>{for(const e of list)row(e,category(e),stage,"waiting",detail);};
 const siteCategory=(e:SiteEntry)=>e.type==="settlement"?"Settlements":"Landmarks";
 const waterCategory=(e:SiteEntry)=>waterFeatureKind(e)==="lake"?"Named lakes":"Named rivers";
 if(ready&&plan&&named){
  try{
   const targets=namedSiteTargets(entries,edges,named,bodies),targetById=new Map(targets.map(t=>[t.entry.id,t])),old=new Map(input.sites?.items.map(i=>[i.entryId,i])??[]);
   const diff=namedSiteChanges(input.sites,targets,plan),changed=new Set(diff.changed.map(e=>e.entryId));
   if(diff.removed)add("removed-sites","sites",diff.removed+" saved site record(s) are no longer eligible. Refresh the site catalogue.");
   for(const e of siteRows){
    const t=targetById.get(e.id),s=old.get(e.id);
    const state=!t?"conflict":changed.has(e.id)?"stale":!s?"missing":!s.point?(input.sites?.approved||s.reason.startsWith("Deferred by the author")?"deferred":"missing"):input.sites?.approved?"reviewed":"proposed";
    row(e,siteCategory(e),"sites",state,!t?"No eligible current site target.":changed.has(e.id)?"Current lore or reviewed parent geometry changed; refresh this placement.":s?.point?"Compatible saved site; "+s.reason:t.issue??s?.reason??"Not yet proposed on the accepted geography.");
   }
   if(input.sites?.approved&&input.sites.realmId===realmId){
    usableSites={...input.sites,items:input.sites.items.filter(s=>targetById.has(s.entryId)&&!changed.has(s.entryId)&&!graph.conflicts.has(s.entryId))};
   }
  }catch{add("site-check-unavailable","sites","Site catalogue inspection could not complete. Check placement capacity and review current lore; no sites were marked ready.");absent(siteRows,"sites",siteCategory,"Site catalogue needs review.");}
  try{
   const targets=namedWaterTargets(entries,edges,named,bodies),targetById=new Map(targets.map(t=>[t.entry.id,t])),old=new Map(input.water?.items.map(i=>[i.entryId,i])??[]);
   const diff=namedWaterChanges(input.water,targets,plan),changed=new Set(diff.changed.map(e=>e.entryId));
   if(diff.removed)add("removed-water","water",diff.removed+" saved water record(s) are no longer eligible. Refresh named water identities.");
   for(const e of waterRows){
    const t=targetById.get(e.id),s=old.get(e.id);
    const state=!t?"conflict":changed.has(e.id)?"stale":!s?"missing":!s.shapes.length?(input.water?.approved||s.method==="deferred"?"deferred":"missing"):input.water?.approved?"reviewed":"proposed";
    row(e,waterCategory(e),"water",state,!t?"No eligible current water target.":changed.has(e.id)?"Water identity or compatible geometry changed; refresh named water review.":s?.shapes.length?s.shapes.length+" accepted water shape(s) with this identity.":t.issue??s?.reason??"Not yet matched to an accepted physical water shape.");
   }
   if(input.water?.approved&&input.water.realmId===realmId)usableWater={...input.water,items:input.water.items.filter(s=>targetById.has(s.entryId)&&!changed.has(s.entryId)&&!graph.conflicts.has(s.entryId))};
  }catch{add("water-check-unavailable","water","Named water catalogue inspection could not complete. Review the water identity catalogue.");absent(waterRows,"water",waterCategory,"Named water catalogue needs review.");}
  if(usableSites){
   try{
    const targets=namedRouteTargets(entries,edges,named,usableSites),targetById=new Map(targets.map(t=>[t.entry.id,t])),old=new Map(input.routes?.items.map(i=>[i.entryId,i])??[]);
    const diff=namedRouteChanges(input.routes,targets,plan),changed=new Set(diff.changed.map(e=>e.entryId));
    if(diff.removed)add("removed-routes","routes",diff.removed+" saved route record(s) are no longer eligible. Refresh named routes.");
    for(const e of routeRows){
     const t=targetById.get(e.id),s=old.get(e.id);
     const state=!t?"conflict":changed.has(e.id)?"stale":!s?"missing":!s.geometry?(input.routes?.approved||s.reason.startsWith("Deferred by the author")?"deferred":"missing"):input.routes?.approved?"reviewed":"proposed";
     row(e,"Named routes","routes",state,!t?"No eligible current route target.":changed.has(e.id)?"Route lore, linked stops or physical geometry changed; review dependent routes.":s?.geometry?"Compatible route line and linked stops.":t.issue??s?.reason??"No route proposal yet.");
    }
    if(input.routes?.approved&&input.routes.realmId===realmId)usableRoutes={...input.routes,items:input.routes.items.filter(s=>targetById.has(s.entryId)&&!changed.has(s.entryId)&&!graph.conflicts.has(s.entryId))};
   }catch{add("route-check-unavailable","routes","Named route inspection could not complete. Review the route catalogue.");absent(routeRows,"routes",()=>"Named routes","Route catalogue needs review.");}
  }else absent(routeRows,"routes",()=>"Named routes","Approve current named sites before reviewing their route connections.");
 }else{absent(siteRows,"sites",siteCategory,phaseWaiting);absent(waterRows,"water",waterCategory,phaseWaiting);absent(routeRows,"routes",()=>"Named routes",phaseWaiting);}
 if(input.bindings){
  try{
   if(input.bindings.realmId!==realmId)throw Error("Wrong world");
   const current:BindableLore[]=entries.map(e=>({...e,is_secret:!!e.is_secret,start_year:e.start_year??null,end_year:e.end_year??null}));
   const valid=validateLorePlacements(input.bindings,current,plan??undefined);
   assertNoDuplicateSiteBindings(usableSites,valid);assertNoDuplicateRouteBindings(usableRoutes,valid);assertNoDuplicateWaterBindings(usableWater,usableSites,valid);
   if(valid.items.length&&!input.bindingsApproved)add("optional-unapproved","bindings",valid.items.length+" optional lore placements are awaiting approval.","info");
  }catch{add("optional-bindings","bindings","Optional lore placements need review for identity, dates, geometry or duplicate named bindings.","conflict");}
 }
 let physical:ReturnType<typeof physicalConsistencyReport>|null=null;
 if(ready&&named&&plan){try{physical=physicalConsistencyReport(plan,named,usableWater,entries,edges);}catch{add("physical-check-unavailable","terrain","Physical consistency checks could not complete. Review accepted physical layers before relying on relief or drainage evidence.");}}
 const anchors=ready&&plan&&named?guidedLivingAnchors(plan,named,usableSites,usableRoutes,usableWater).filter(a=>!graph.conflicts.has(a.entryId)):[];
 const living=buildLivingGeography(entries,edges,anchors,world.id,realmId);
 const localities=living.subjects.flatMap(s=>s.associations);
 const livingSummary={subjects:living.subjects.length,mapped:localities.filter(a=>a.status==="mapped").length,world:localities.filter(a=>a.status==="world").length,unmapped:localities.filter(a=>a.status==="unmapped").length,review:localities.filter(a=>a.status==="review").length,noLocality:living.subjects.filter(s=>!s.associations.length).length,unassigned:living.unassigned};
 const livingReview=living.subjects.flatMap(s=>s.associations.filter(a=>a.status==="review"||a.status==="unmapped").map(a=>({entryId:s.entryId,name:s.name,locality:a.name,detail:a.reason})));
 const sorted=rows.sort((a,b)=>a.category.localeCompare(b.category)||a.groupName.localeCompare(b.groupName)||a.name.localeCompare(b.name)||a.entryId.localeCompare(b.entryId));
 const groups=[...groupBy(sorted,r=>r.groupId)].map(([id,rs])=>({id,name:rs[0].groupName,...coverage(rs)})).sort((a,b)=>a.name.localeCompare(b.name));
 const layers=[...groupBy(sorted,r=>r.category)].map(([name,rs])=>({name,...coverage(rs)})).sort((a,b)=>a.name.localeCompare(b.name));
 return {world:{entryId:world.id,name:world.name,realmId},rows:sorted,groups,layers,issues,coverage:coverage(sorted),unassigned:graph.unassigned,physical,livingSummary,livingReview,coastlines:{total:input.coast.rings.length,assigned:matchedCoasts.size},physicalApproved:input.physicalApproved};
}
export type WorldInspectorReport=ReturnType<typeof buildWorldInspector>;
