// @vitest-environment node
import {describe,it,expect} from "vitest";
import {makeWorldPlan,type WorldPlan} from "@/lib/ek/world-plan";
import type {Pt} from "@/lib/ek/geometry";
import {pointInPolygon} from "@/lib/ek/geometry";
import type {GeographicEntry,LocationEdge} from "@/lib/ek/geographic-realm";
import {namedGeographyExportSchema,namedGeographySchema} from "@/lib/ek/atlas-named-geography-schema";
import {namedWaterSchema} from "@/lib/ek/atlas-named-water-schema";
import {waterGeometryKey} from "@/lib/ek/atlas-named-water";
import {terrainTargets,terrainForm,namedReliefContext,inspectNamedRelief,inspectNamedDrainage,physicalConsistencyReport} from "@/lib/ek/atlas-physical-consistency";
import {proposeDevelopment} from "@/lib/ek/atlas-development-proposals";
const uid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const world=uid(1),realm=uid(2),land=uid(3),isle=uid(4),mountains=uid(5),hills=uid(6),valleys=uid(7),lake=uid(8),tributary=uid(9),main=uid(10),sea=uid(11);
const box=(x:number,y:number,w:number,h:number):Pt[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const coast=box(.10,.18,.46,.56),island=box(.72,.24,.20,.40);
const area=(entryId:string,name:string,geometry:Pt[],kind:"land"|"marine"="land")=>({entryId,name,geometry,parentEntryId:kind==="land"?land:null,kind,layer:kind==="land"?"landform" as const:"marine" as const,note:"Reviewed"});
const named=namedGeographyExportSchema.parse({worldEntryId:world,realmId:realm,continents:[{entryId:land,name:"Mainland",anchor:0,geometry:coast},{entryId:isle,name:"Island",anchor:1,geometry:island}],areas:[area(mountains,"Black Ridge",box(.13,.25,.15,.15)),area(hills,"Hills",box(.35,.21,.12,.10)),area(valleys,"Valleys",box(.32,.46,.15,.18)),area(sea,"East Sea",box(.56,.29,.12,.28),"marine")]});
const e=(id:string,type:string,name:string,props:Record<string,string>={},extra:Partial<GeographicEntry>={}):GeographicEntry=>({id,type,name,realm_id:realm,summary:"",properties:Object.entries(props).map(([key,value])=>({key,value})),is_secret:false,...extra});
const entries=[e(world,"world","World"),e(land,"continent","Mainland"),e(isle,"continent","Island"),e(mountains,"region","Black Ridge",{"Terrain form":"mountain range","Atlas layer":"landform","Atlas ID":"M01"}),e(hills,"region","Hills",{"Terrain form":"hills","Atlas layer":"landform"}),e(valleys,"region","Valleys",{"Terrain form":"valleys","Atlas layer":"landform"}),e(lake,"landmark","Narrow Lake",{"Feature type":"Lake","Atlas ID":"L01"}),e(tributary,"landmark","Tributary",{"Feature type":"River","Atlas ID":"W01","Hydrology source":"M01","Hydrology via":"L01","Hydrology outlet":"W02"}),e(main,"landmark","Main River",{"Feature type":"River","Atlas ID":"W02","Hydrology outlet":"S01"}),e(sea,"region","East Sea",{"Atlas ID":"S01","Region kind":"marine","Atlas layer":"marine"})];
const link=(source_id:string,target_id:string):LocationEdge=>({source_id,target_id,rel_type:"located_within",valid_from:null,valid_to:null});
const links=[link(land,world),link(isle,world),link(sea,world),...[mountains,hills,valleys,lake,tributary,main].map(id=>link(id,land))];
const plan:WorldPlan={...makeWorldPlan({lowlandM:100,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),landmasses:[coast,island],polarSettings:{north:"ice",south:"ice"},elevation:{version:1,lowlandM:100,notes:"",peaks:[{name:"Ridge summit",x:.18,y:.30,m:1800,r:.015}],ridges:[{pts:[[.12,.30],[.30,.30]],m:1700,w:.018}],plateaus:[]},rivers:[{name:"R1",pts:[[.18,.30],[.35,.45]]},{name:"R2",pts:[[.35,.33],[.35,.45],[.559,.45]]}],lakes:[{name:"L1",pts:box(.255,.363,.001,.01)}]};
function waterFor(p:WorldPlan){
 return namedWaterSchema.parse({realmId:realm,approved:true,items:[[lake,"Narrow Lake","lake",0],[tributary,"Tributary","river",0],[main,"Main River","river",1]].map(([entryId,name,kind,index])=>({entryId,name,kind,basis:"0123456789abcdef",multipart:false,shapes:[{index,key:waterGeometryKey(kind as "lake"|"river",(kind==="lake"?p.lakes:p.rivers)[index as number].pts)}],method:"manual",reason:"Reviewed",from:null,to:null}))});
}
describe("physical consistency inspector",()=>{
 it("distinguishes mountain belts, hills and valleys, uses their approved envelopes and finds missing relief",()=>{
  const foreign=e(uid(90),"region","Foreign Mountains",{"Atlas layer":"landform"},{realm_id:uid(91)});
  const ts=terrainTargets([...entries,foreign],links,named);
  expect(ts).toHaveLength(3);expect(terrainForm(e(uid(92),"region","Forest",{"Atlas layer":"landform"},{summary:"Near a mountain range"}))).toBeNull();
  const checks=inspectNamedRelief(plan,ts);
  expect(checks.find(c=>c.entryId===mountains)?.status).toBe("compatible");
  expect(checks.find(c=>c.entryId===hills)?.status).toBe("review");
  expect(checks.find(c=>c.entryId===valleys)?.detail).toMatch(/local-scale review/);
  const prompt=namedReliefContext(ts);
  expect(prompt).toContain("Black Ridge (coherent mountain belts)");
  expect(prompt).toContain("gentle hills");expect(prompt).toContain("valleys and gaps");expect(prompt).not.toContain("Foreign Mountains");
  expect(inspectNamedRelief({...plan,elevation:{...plan.elevation,ridges:[]}},ts).find(c=>c.entryId===mountains)?.status).toBe("review");
 });
 it("checks a river's declared source, exact narrow lake crossing, and downstream river without changing geometry",()=>{
  const before=JSON.stringify(plan),rows=inspectNamedDrainage(plan,named,waterFor(plan),entries,links);
  const r=rows.find(c=>c.entryId===tributary)!;
  expect(r.detail).toContain("Source: Black Ridge is compatible");
  expect(r.detail).toContain("Reaches Narrow Lake");
  expect(r.detail).toContain("Mouth reaches Main River");
  expect(JSON.stringify(plan)).toBe(before);
 });
 it("flags missing onward flow, stale water identities and explicit downstream cycles",()=>{
  const endsAtLake={...plan,rivers:[{name:"R1",pts:[[.18,.30],[.2555,.368]] as Pt[]},plan.rivers[1]]};
  const rows=inspectNamedDrainage(endsAtLake,named,waterFor(endsAtLake),entries,links);
  expect(rows.find(c=>c.entryId===tributary)?.detail).toContain("onward connection to Main River is not shown");
  expect(inspectNamedDrainage(endsAtLake,named,waterFor(plan),entries,links).every(c=>c.status==="unplaced")).toBe(true);
  const changed=entries.map(v=>v.id===main?{...v,properties:[{key:"Feature type",value:"River"},{key:"Atlas ID",value:"W02"},{key:"Hydrology outlet",value:"W01"}]}:v);
  expect(inspectNamedDrainage(plan,named,waterFor(plan),changed,links).find(c=>c.entryId===tributary)?.detail).toContain("contain a cycle");
 });
 it("never interprets generic connects edges as a directed flow expectation",()=>{
  const changed=entries.map(v=>v.id===tributary?{...v,properties:[{key:"Feature type",value:"River"}]}:v);
  const rows=inspectNamedDrainage(plan,named,waterFor(plan),changed,[...links,{...link(tributary,main),rel_type:"connects"}]);
  expect(rows.find(c=>c.entryId===tributary)?.detail).toContain("No explicit downstream outlet recorded");
  const report=physicalConsistencyReport(plan,named,undefined,entries,links);
  expect(report.total).toBe(5);expect(report.unplaced).toBe(2);
 });
 it("reserves resource suggestions across both named landmasses even with similar biomes",()=>{
  const geography=namedGeographySchema.parse({worldEntryId:world,realmId:realm,assignments:named.continents.map(({entryId,anchor})=>({entryId,anchor})),continentsApproved:true,areas:[],issues:[],approved:true});
  const before=JSON.stringify(plan),proposals=proposeDevelopment(plan,"resources",{approved:[]},geography);
  expect(proposals.some(p=>pointInPolygon(p.geometry[0],coast))).toBe(true);
  expect(proposals.some(p=>pointInPolygon(p.geometry[0],island))).toBe(true);
  expect(proposals.every(p=>p.note.includes("Not confirmed")||p.note.includes("not established"))).toBe(true);
  expect(proposals.length).toBeLessThanOrEqual(40);expect(JSON.stringify(plan)).toBe(before);
 },30000);
});
