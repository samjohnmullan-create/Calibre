// @vitest-environment node
import {describe,it,expect} from "vitest";
import {makeWorldPlan,type WorldPlan} from "@/lib/ek/world-plan";
import type {Pt} from "@/lib/ek/geometry";
import {namedGeographyExportSchema} from "@/lib/ek/atlas-named-geography-schema";
import {namedSitesSchema,type NamedSite} from "@/lib/ek/atlas-named-sites-schema";
import type {SiteEntry} from "@/lib/ek/atlas-named-sites";
import {namedRouteTargets,proposeNamedRoutes,validateNamedRouteLore,namedRouteChanges,routeLineFits,deferNamedRoute,namedRouteLength} from "@/lib/ek/atlas-named-routes";
import {atlasSurvey,mappedRoadLegs,recordedJourney} from "@/lib/ek/atlas-survey";
import {crossMapNetwork,crossMapJourney} from "@/lib/ek/atlas-network";
import type {Feature} from "@/lib/ek/api";
const uid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const world=uid(1),realm=uid(2),land=uid(3),other=uid(4),state=uid(5),a=uid(10),b=uid(11),c=uid(12),port1=uid(13),port2=uid(14),road=uid(20),ferry=uid(21),mixed=uid(22),tunnel=uid(23);
const box=(x:number,y:number,w:number,h:number):Pt[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const rings=[box(.1,.18,.36,.54),box(.55,.18,.30,.54)];
const named=namedGeographyExportSchema.parse({worldEntryId:world,realmId:realm,continents:[{entryId:land,anchor:0,name:"Mainland",geometry:rings[0]},{entryId:other,anchor:1,name:"Island",geometry:rings[1]}],areas:[{entryId:state,parentEntryId:land,name:"State",kind:"land",layer:"state",geometry:box(.11,.2,.34,.48),note:"Reviewed"}]});
const plan:WorldPlan={...makeWorldPlan({lowlandM:100,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),landmasses:rings,lakes:[{name:"Lake",pts:box(.26,.37,.05,.09)}],rivers:[],polarSettings:{north:"ice",south:"ice"}};
const e=(id:string,type:string,name:string,extra:Partial<SiteEntry>={}):SiteEntry=>({id,type,name,summary:"",properties:[],realm_id:realm,is_secret:false,...extra});
const entries=[e(world,"world","World",{summary:"Surface and subsurface layers"}),e(land,"continent","Mainland"),e(other,"continent","Island"),e(state,"kingdom","State"),e(a,"settlement","A"),e(b,"settlement","B"),e(c,"settlement","C"),e(port1,"settlement","Port One"),e(port2,"settlement","Port Two"),e(road,"road","Long Road",{properties:[{key:"Route stop order",value:"A; B; C"}]}),e(ferry,"road","Island Ferry Route"),e(mixed,"road","Marsh Passage",{summary:"Seasonal causeways and pilot-guided channels"}),e(tunnel,"road","Under-Road",{properties:[{key:"Route kind",value:"Underground route"}]})];
const link=(source_id:string,target_id:string,rel_type="located_within")=>({source_id,target_id,rel_type,valid_from:null,valid_to:null});
const edges=[link(land,world),link(other,world),link(state,land),...[a,b,c,port1].map(id=>link(id,land)),link(port2,other),link(road,state),link(ferry,world),link(mixed,state),link(tunnel,state),...[a,b,c].map(id=>link(road,id,"connects")),link(ferry,port1,"connects"),link(ferry,port2,"connects"),link(mixed,a,"connects"),link(mixed,b,"connects"),link(tunnel,a,"connects"),link(tunnel,b,"connects")];
const site=(id:string,name:string,point:Pt,continentId=land):NamedSite=>({entryId:id,name,continentId,type:"settlement",environment:"surface",point,method:"manual",reason:"Reviewed",from:null,to:null});
const sites=namedSitesSchema.parse({realmId:realm,approved:true,items:[site(a,"A",[.17,.30]),site(b,"B",[.35,.30]),site(c,"C",[.39,.58]),site(port1,"Port One",[.458,.40]),site(port2,"Port Two",[.552,.40],other)]});
describe("named route placement",()=>{
 it("uses linked stops, keeps land roads and sea routes within their environments, and preserves physical geography",()=>{
  const targets=namedRouteTargets(entries,edges,named,sites),before=JSON.stringify(plan);
  const routes=proposeNamedRoutes(plan,named,targets);
  const r=routes.items.find(r=>r.entryId===road)!,s=routes.items.find(r=>r.entryId===ferry)!;
  expect(r.geometry).not.toBeNull();expect(r.stopIds).toEqual([a,b,c]);expect(r.stopIndices.map(i=>r.geometry![i])).toEqual([[.17,.30],[.35,.30],[.39,.58]]);
  expect(routeLineFits(plan,r.geometry!,"land",rings.slice(0,1))).toBe(true);
  expect(s.geometry).not.toBeNull();expect(routeLineFits(plan,s.geometry!,"sea")).toBe(true);
  expect(routes.items.find(r=>r.entryId===mixed)?.geometry).toBeNull();expect(routes.items.find(r=>r.entryId===tunnel)?.geometry).toBeNull();
  expect(validateNamedRouteLore({...routes,approved:true},named,plan,targets)).toBeTruthy();
  expect(JSON.stringify(plan)).toBe(before);
 },30000);
 it("rejects thin lakes, open-water road shortcuts, and tiny islands on a shipping line independently of the raster",()=>{
  const thin={...plan,lakes:[{name:"Thin lake",pts:box(.24,.28,.001,.06)}]};
  expect(routeLineFits(thin,[[.20,.30],[.28,.30]],"land",rings.slice(0,1))).toBe(false);
  expect(routeLineFits(plan,[[.42,.40],[.58,.40]],"land")).toBe(false);
  const island={...plan,landmasses:[...rings,box(.50,.39,.0005,.02)]};
  expect(routeLineFits(island,[[.47,.40],[.54,.40]],"sea")).toBe(false);
  expect(routeLineFits(plan,[[.47,.40],[.54,.40]],"sea")).toBe(true);
 });
 it("detects a moved site or new road without shuffling unrelated routes; never imports a road with an unavailable stop",()=>{
  const targets=namedRouteTargets(entries,edges,named,sites),routes=proposeNamedRoutes(plan,named,targets);
  const moved={...sites,items:sites.items.map(s=>s.entryId===b?{...s,point:[.36,.32] as Pt}:s)};
  const next=namedRouteTargets(entries,edges,named,moved);
  // Deferred routes still depend on their linked towns. All affected records
  // become stale; the independent ferry must retain its exact geometry.
  expect(new Set(namedRouteChanges(routes,next,plan).changed.map(r=>r.entryId))).toEqual(new Set([road,mixed,tunnel]));
  expect(()=>validateNamedRouteLore(routes,named,plan,next)).toThrow(/changed/);
  const refreshed=proposeNamedRoutes(plan,named,next,routes);
  expect(refreshed.items.find(r=>r.entryId===ferry)).toEqual(routes.items.find(r=>r.entryId===ferry));
  const missing=namedRouteTargets(entries.map(e=>e.id===b?{...e,is_secret:true}:e),edges,named,sites).find(t=>t.entry.id===road)!;
  expect(missing.issue).toMatch(/unavailable/);expect(missing.stopIds).not.toContain(b);
  expect(deferNamedRoute(routes,road).items.find(r=>r.entryId===road)?.geometry).toBeNull();
 },30000);
});
describe("reviewed multi-stop roads in journey tools",()=>{
 const p="project",m="map",rs=[a,b,c],positions:Pt[]=[[.1,.5],[.2,.5],[.3,.5]];
 const entry=(id:string,type:string,name:string)=>({id,project_id:p,type,name,is_secret:false,properties:[],start_year:null,end_year:null});
 const ents=[...rs.map((id,i)=>entry(id,"settlement",String(i))),entry(road,"road","Road")];
 const feature=(id:string,lore_entry_id:string,kind:string,geometry:Pt[],style:Feature["style"]={})=>({id,project_id:p,map_id:m,lore_entry_id,kind,geometry,style,layer_id:null,valid_from:null,valid_to:null}) as Feature;
 const features=[...rs.map((id,i)=>feature(id,id,"marker",[positions[i]])),feature(road,road,"line",positions,{route:"road",named_route_version:1,route_stop_ids:rs,route_stop_indices:[0,1,2]})];
 const links=rs.map(id=>({...link(road,id,"connects"),project_id:p}));
 it("measures each approved globe route leg using the stored stop indices",()=>{
  const graph=mappedRoadLegs(atlasSurvey(p,m,ents,features,links),40000,.5,true);
  expect(graph.incomplete).toBe(0);expect(graph.legs).toHaveLength(2);expect(recordedJourney(graph.legs,a,c,"foot")?.km).toBeCloseTo(8000,4);
  const map={id:m,name:"World",project_id:p,parent_map_id:null,realm_id:realm,lore_entry_id:null,scale:"world",span_km:40000,width:2000,height:1000,transform:null,calibration_status:"uncalibrated"};
  const network=crossMapNetwork({projectId:p,rootId:m,mapIds:[m],maps:[map],entries:ents,features,edges:links,layers:[],year:null});
  expect(crossMapJourney(network.legs,a,c,"foot")?.km).toBeCloseTo(namedRouteLength(positions,40000),4);
 });
 it("refuses stale explicit metadata instead of reverting to proximity guesses",()=>{
  const moved=features.map(f=>f.id===b?{...f,geometry:[[.2,.52]] as Pt[]}:f);
  expect(mappedRoadLegs(atlasSurvey(p,m,ents,moved,links),40000,.5,true).legs).toEqual([]);
 });
});
