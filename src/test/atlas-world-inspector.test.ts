// @vitest-environment node
import {describe,it,expect} from "vitest";
import type {Pt} from "@/lib/ek/geometry";
import type {SiteEntry} from "@/lib/ek/atlas-named-sites";
import type {LocationEdge} from "@/lib/ek/geographic-realm";
import {approvedCoastlinesSchema} from "@/lib/ek/approved-coastlines";
import {namedGeographySchema} from "@/lib/ek/atlas-named-geography-schema";
import {materializeNamedGeography,namedCatalog} from "@/lib/ek/atlas-named-geography";
import {namedSiteTargets} from "@/lib/ek/atlas-named-sites";
import {namedSitesSchema} from "@/lib/ek/atlas-named-sites-schema";
import {namedRouteTargets,namedRouteLength} from "@/lib/ek/atlas-named-routes";
import {namedRoutesSchema} from "@/lib/ek/atlas-named-routes-schema";
import {namedWaterTargets,refreshNamedWater} from "@/lib/ek/atlas-named-water";
import {makeWorldPlan,type WorldPlan} from "@/lib/ek/world-plan";
import {buildWorldInspector,inspectWorldGraph,type InspectorInput} from "@/lib/ek/atlas-world-inspector";
const uid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const world=uid(1),realm=uid(2),otherWorld=uid(3),otherRealm=uid(4),main=uid(5),island=uid(6),north=uid(7),region=uid(8),state=uid(9),lake=uid(10),a=uid(11),b=uid(12),road=uid(13),forest=uid(14),species=uid(15),secret=uid(16);
const box=(x:number,y:number,w:number,h:number):Pt[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const rings=[box(.10,.18,.36,.56),box(.65,.24,.24,.40)],regionRing=box(.13,.23,.30,.44);
const coast=approvedCoastlinesSchema.parse({version:1,rings,poles:{north:"ice",south:"ocean"}});
const e=(id:string,type:string,name:string,properties:Record<string,string>={},extra:Partial<SiteEntry>={}):SiteEntry=>({id,type,name,realm_id:realm,summary:"",is_secret:false,properties:Object.entries(properties).map(([key,value])=>({key,value})),...extra});
const link=(source_id:string,target_id:string,rel_type="located_within"):LocationEdge=>({source_id,target_id,rel_type,valid_from:null,valid_to:null});
const entries=[e(world,"world","Annwn"),e(otherWorld,"world","Earth",{},{realm_id:otherRealm}),e(main,"continent","Mainland",{"Landmass size rank":"1"}),e(island,"continent","Island"),e(north,"continent","North Pole",{"Landmass type":"north pole"}),e(region,"region","Woodland",{"Atlas layer":"region"}),e(state,"kingdom","Crown",{"Atlas layer":"state"}),e(lake,"landmark","Lake",{"Feature type":"Lake"}),e(a,"settlement","Town A"),e(b,"settlement","Town B"),e(road,"road","Road",{"Route stop order":"Town A; Town B"}),e(forest,"biome","Named Forest"),e(species,"species","Forest species"),e(secret,"landmark","Hidden Record",{},{is_secret:true})];
const edges=[link(main,world),link(island,world),link(north,world),link(region,main),link(state,main),link(lake,region),link(a,region),link(b,region),link(road,main),link(forest,main),link(species,region,"inhabits"),link(road,a,"connects"),link(road,b,"connects"),link(secret,main)];
const area=(entryId:string,name:string,layer:"region"|"state")=>({entryId,name,parentEntryId:main,kind:"land" as const,layer,geometry:regionRing,note:"Reviewed"});
const g=namedGeographySchema.parse({worldEntryId:world,realmId:realm,assignments:[{entryId:main,anchor:0},{entryId:island,anchor:1}],continentsApproved:true,areas:[area(region,"Woodland","region"),area(state,"Crown","state")],issues:[],approved:true});
const named=materializeNamedGeography(g,coast,namedCatalog(entries,edges,world,coast))!;
const plan:WorldPlan={...makeWorldPlan({lowlandM:100,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),landmasses:rings,polarSettings:coast.poles,lakes:[{name:"Lake",pts:box(.27,.50,.025,.04)}]};
const bodies=new Map<string,string>();
const base:InspectorInput={worldId:world,coast,coastlineLocked:true,physical:null,physicalApproved:false};
const by=(r:ReturnType<typeof buildWorldInspector>,id:string)=>r.rows.find(x=>x.entryId===id)!;
function reviewed(){
 const ts=namedSiteTargets(entries,edges,named,bodies);
 const points=new Map<string,Pt>([[a,[.18,.32]],[b,[.32,.32]]]);
 const sites=namedSitesSchema.parse({realmId:realm,approved:true,items:ts.map(t=>({entryId:t.entry.id,name:t.entry.name,type:t.entry.type,continentId:t.continentId,environment:t.environment,basis:t.basis,point:points.get(t.entry.id)??null,method:points.has(t.entry.id)?"manual":"unresolved",reason:points.has(t.entry.id)?"Reviewed":"Physical water handled separately",from:null,to:null}))});
 const water={...refreshNamedWater(plan,realm,namedWaterTargets(entries,edges,named,bodies)),approved:true};
 const target=namedRouteTargets(entries,edges,named,sites).find(t=>t.entry.id===road)!;
 const geometry=target.stops.map(s=>s.point);
 const routes=namedRoutesSchema.parse({realmId:realm,approved:true,items:[{entryId:road,name:"Road",basis:target.basis,mode:"land",stopIds:target.stopIds,geometry,stopIndices:[0,1],km:namedRouteLength(geometry,plan.spanKm!),days:5,from:null,to:null,reason:"Reviewed route"}]});
 return {...base,geography:g,physical:plan,physicalApproved:true,sites,water,routes};
}
describe("world inspector",()=>{
 it("works before physical generation and separates water identities from landmark pins and floating polar records",()=>{
  const r=buildWorldInspector(base,entries,edges,bodies);
  expect(by(r,main).state).toBe("missing");expect(by(r,north).state).toBe("not-required");
  expect(by(r,a).state).toBe("waiting");expect(by(r,lake).category).toBe("Named lakes");
  expect(r.rows.filter(x=>x.entryId===lake)).toHaveLength(1);
  expect(r.rows.some(x=>x.name==="Hidden Record"||x.name==="Earth")).toBe(false);
  expect(r.coverage.total).toBe(r.rows.length-1);
  expect(r.groups.find(x=>x.id===main)?.total).toBeGreaterThan(5);
 });
 it("recognizes compatible approved sites, water, regions and routes without rejecting independent layer overlap",()=>{
  const input=reviewed(),before=JSON.stringify(input);
  const r=buildWorldInspector(input,entries,edges,bodies);
  for(const id of [main,island,region,state,lake,a,b,road])expect(by(r,id).state).toBe("reviewed");
  expect(by(r,forest).state).toBe("missing");
  expect(r.issues.some(i=>i.key==="principal-overlap")).toBe(false);
  expect(r.livingSummary.mapped).toBe(1);
  expect(r.physicalApproved).toBe(true);
  expect(JSON.stringify(input)).toBe(before);
 });
 it("detects a new place and changed site, flags only dependent route geometry, and does not expose removed hidden names",()=>{
  const input=reviewed(),extra=e(uid(90),"settlement","New Town");
  const expanded=[...entries,extra],expandedLinks=[...edges,link(extra.id,island)];
  const fresh=buildWorldInspector(input,expanded,expandedLinks,bodies);
  expect(by(fresh,extra.id).state).toBe("missing");
  expect(by(fresh,a).state).toBe("reviewed");expect(by(fresh,road).state).toBe("reviewed");
  const changed=expanded.map(x=>x.id===b?{...x,name:"Changed Town"}:x);
  const stale=buildWorldInspector(input,changed,expandedLinks,bodies);
  expect(by(stale,b).state).toBe("stale");expect(by(stale,road).state).toBe("stale");
  expect(by(stale,lake).state).toBe("reviewed");
  const hidden=buildWorldInspector(input,entries.map(x=>x.id===b?{...x,is_secret:true}:x),edges,bodies);
  expect(hidden.rows.some(x=>x.entryId===b)).toBe(false);
  expect(hidden.issues.some(i=>i.key==="removed-sites")).toBe(true);
  expect(JSON.stringify(hidden)).not.toContain("Town B");
 });
 it("flags cycles, duplicated stable IDs, conflicting parents and overlapping same-era sibling names, not legitimate independent names",()=>{
  const c=e(uid(91),"region","Cyclic A",{"Atlas ID":"DUP"}),d=e(uid(92),"region","Cyclic B",{"Atlas ID":"DUP"});
  const orphan=e(uid(93),"settlement","No Home"),dup=e(uid(94),"settlement","Town A"),other=e(uid(95),"settlement","Town A");
  const extra=[c,d,orphan,dup,other],links=[...edges,link(c.id,d.id),link(d.id,c.id),link(c.id,main),link(dup.id,region),link(other.id,island),link(a,island)];
  const r=inspectWorldGraph([...entries,...extra],links,world,realm);
  expect(r.issues.some(i=>i.key==="containment-cycle:"+c.id)).toBe(true);
  expect(r.issues.some(i=>i.key==="duplicate-id:"+d.id)).toBe(true);
  expect(r.issues.some(i=>i.key==="missing-root:"+orphan.id)).toBe(true);
  expect(r.issues.some(i=>i.key==="continent-parent:"+a)).toBe(true);
  expect(r.issues.some(i=>i.key==="duplicate-name:"+dup.id)).toBe(false); // A's second direct parent distinguishes it.
  const duplicate=inspectWorldGraph([...entries,dup,other],[...edges,link(dup.id,region),link(other.id,island)],world,realm);
  expect(duplicate.issues.some(i=>i.key==="duplicate-name:"+dup.id)).toBe(true);
  expect(duplicate.issues.some(i=>i.key==="duplicate-name:"+other.id)).toBe(false);
 });
 it("reports a real same-layer region intersection and a wrong rank-one landmass mapping without silently moving either",()=>{
  const second=e(uid(96),"region","Adjacent Region",{"Atlas layer":"region"}),es=[...entries,second],ls=[...edges,link(second.id,main)];
  const overlap=namedGeographySchema.parse({...g,approved:false,areas:[...g.areas,area(second.id,second.name,"region")]});
  const r=buildWorldInspector({...base,geography:overlap},es,ls,bodies);
  expect(by(r,second.id).state).toBe("conflict");expect(by(r,state).state).toBe("proposed");
  const wrong=namedGeographySchema.parse({...g,approved:false,areas:[],assignments:[{entryId:main,anchor:1},{entryId:island,anchor:0}]});
  const rank=buildWorldInspector({...base,geography:wrong},entries,edges,bodies);
  expect(by(rank,main).state).toBe("conflict");expect(rank.issues.some(i=>i.key==="mainland-size")).toBe(true);
 });
 it("does not silently truncate a large live catalogue before any placement pass",()=>{
  const more=Array.from({length:430},(_,i)=>e(uid(1000+i),"settlement","Extra "+i));
  const r=buildWorldInspector(base,[...entries,...more],[...edges,...more.map(e=>link(e.id,island))],bodies);
  expect(r.rows.filter(x=>x.category==="Settlements")).toHaveLength(432);
  expect(r.groups.find(g=>g.id===island)?.counts.waiting).toBe(430);
 });
});
