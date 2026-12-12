// @vitest-environment node
import {describe,it,expect} from "vitest";
import {buildLivingGeography,guidedLivingAnchors,mappedLivingAnchors,type LivingEntry,type LivingAnchor} from "@/lib/ek/atlas-living-geography";
import type {LocationEdge} from "@/lib/ek/geographic-realm";
import type {Pt} from "@/lib/ek/geometry";
import {namedGeographyExportSchema} from "@/lib/ek/atlas-named-geography-schema";
import {makeWorldPlan,type WorldPlan} from "@/lib/ek/world-plan";
import {namedBasinDiagnostics,seasonalRouteExposure} from "@/lib/ek/atlas-living-environment";
import type {CirculationField,CirculationGrid} from "@/lib/ek/atlas-circulation";
import type {WaterCycleStep} from "@/lib/ek/atlas-seasonal-water";
import type {PlanningGrid} from "@/lib/ek/geography-planning";
const uid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const world=uid(1),realm=uid(2),foreign=uid(3),foreignWorld=uid(4),land=uid(5),wood=uid(6),sea=uid(7),under=uid(8),court=uid(9),road=uid(10),beast=uid(11),house=uid(12),plant=uid(13),hidden=uid(14),newSpecies=uid(15);
const box=(x:number,y:number,w:number,h:number):Pt[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const e=(id:string,type:string,name:string,props:Record<string,string>={},extra:Partial<LivingEntry>={}):LivingEntry=>({id,type,name,realm_id:realm,is_secret:false,summary:"",properties:Object.entries(props).map(([key,value])=>({key,value})),...extra});
const edge=(source_id:string,target_id:string,rel_type="located_within",valid_from:number|null=null,valid_to:number|null=null):LocationEdge=>({source_id,target_id,rel_type,valid_from,valid_to});
const entries=[e(world,"world","World"),e(foreignWorld,"world","Other World",{},{realm_id:foreign}),e(land,"continent","Mainland"),e(wood,"region","Forest"),e(sea,"region","Ocean",{"Region kind":"marine","Atlas layer":"ocean"}),e(under,"region","Caves",{"Region kind":"subsurface"}),e(court,"settlement","Court"),e(road,"road","Seasonal Passage"),e(beast,"species","Creature"),e(house,"lore","House",{"Living geography kind":"culture"}),e(plant,"flora","Plant"),e(hidden,"species","Secret",{},{is_secret:true}),e(newSpecies,"species","New Creature",{},{realm_id:null})];
const hierarchy=[edge(land,world),edge(wood,land),edge(sea,world),edge(under,land),edge(court,wood),edge(road,land)];
const anchors:LivingAnchor[]=[
 {id:"forest",entryId:wood,kind:"area",geometry:box(.12,.25,.22,.22),environment:"surface"},
 {id:"ocean",entryId:sea,kind:"area",geometry:box(.58,.2,.3,.4),environment:"marine"},
 {id:"caves",entryId:under,kind:"area",geometry:box(.2,.4,.1,.1),environment:"subsurface"},
 {id:"court",entryId:court,kind:"marker",geometry:[[.2,.3]]},
 {id:"route",entryId:road,kind:"line",geometry:[[.2,.3],[.3,.4]]}
];
describe("living geography",()=>{
 it("uses multiple explicitly recorded overlapping localities, not exclusive territories or generated points",()=>{
  const links=[...hierarchy,edge(beast,wood,"inhabits"),edge(beast,sea,"inhabits"),edge(beast,under,"inhabits"),edge(beast,wood,"resides_in"),edge(house,court),edge(plant,wood,"inhabits"),edge(hidden,wood,"inhabits"),edge(beast,foreignWorld,"inhabits"),edge(newSpecies,wood,"inhabits")];
  const before=JSON.stringify(anchors),r=buildLivingGeography(entries,links,anchors,world,realm);
  const creature=r.subjects.find(s=>s.entryId===beast)!;
  expect(creature.associations.map(a=>a.targetId).sort()).toEqual([wood,sea,under].sort());
  expect(creature.associations.find(a=>a.targetId===wood)?.relations.sort()).toEqual(["inhabits","resides_in"]);
  expect(r.subjects.find(s=>s.entryId===house)?.kind).toBe("culture");
  expect(r.subjects.find(s=>s.entryId===plant)?.associations[0].anchorIds).toEqual(["forest"]);
  expect(r.subjects.some(s=>s.entryId===hidden)).toBe(false);
  expect(r.subjects.find(s=>s.entryId===newSpecies)?.associations[0].status).toBe("mapped");
  expect(r.anchors.filter(a=>a.id==="forest")).toHaveLength(1);
  expect(creature.associations.every(a=>!a.relations.includes("migrates_along"))).toBe(true);
  expect(JSON.stringify(anchors)).toBe(before);
 });
 it("uses a migration line only when explicitly linked, respects years and never maps a whole-world presence",()=>{
  const links=[...hierarchy,edge(beast,road,"migrates_along",100,200),edge(beast,world,"inhabits"),edge(beast,wood,"inhabits",50,90)];
  const at150=buildLivingGeography(entries,links,anchors,world,realm,150).subjects.find(s=>s.entryId===beast)!;
  expect(at150.associations.find(a=>a.targetId===road)?.anchorIds).toEqual(["route"]);
  expect(at150.associations.find(a=>a.targetId===world)?.status).toBe("world");
  expect(at150.associations.some(a=>a.targetId===wood)).toBe(false);
  const at70=buildLivingGeography(entries,links,anchors,world,realm,70).subjects.find(s=>s.entryId===beast)!;
  expect(at70.associations.some(a=>a.targetId===road)).toBe(false);
  const noLine=buildLivingGeography(entries,links,anchors.filter(a=>a.kind!=="line"),world,realm,150).subjects.find(s=>s.entryId===beast)!;
  expect(noLine.associations.find(a=>a.targetId===road)?.status).toBe("unmapped");
 });
 it("does not disclose foreign or secret geography and refuses ambiguous inherited world assignments",()=>{
  const links=[...hierarchy,edge(wood,foreignWorld),edge(beast,wood,"inhabits"),edge(newSpecies,wood,"inhabits"),edge(newSpecies,sea,"inhabits")];
  const r=buildLivingGeography(entries,links,anchors,world,realm);
  expect(r.subjects.find(s=>s.entryId===beast)?.associations[0].status).toBe("review");
  expect(r.subjects.some(s=>s.entryId===newSpecies)).toBe(false);
  expect(r.unassigned).toBe(1);
  expect(r.anchors.some(a=>a.id==="forest")).toBe(false);
 });
 it("only uses caller-visible map features and reuses named biome and geographic identity geometry",()=>{
  const fs=[{id:"a",lore_entry_id:wood,kind:"area",geometry:anchors[0].geometry},{id:"b",lore_entry_id:sea,kind:"area",geometry:anchors[1].geometry,is_secret:true}];
  expect(mappedLivingAnchors(entries,fs).map(a=>a.id)).toEqual(["mapped:a"]);
  const named=namedGeographyExportSchema.parse({worldEntryId:world,realmId:realm,continents:[{entryId:land,anchor:0,name:"Mainland",geometry:box(.1,.15,.4,.6)}],areas:[{entryId:sea,parentEntryId:null,name:"Ocean",kind:"marine",layer:"ocean",geometry:anchors[1].geometry,note:"Reviewed"}]});
  const plan={...makeWorldPlan({lowlandM:100,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),landmasses:named.continents.map(c=>c.geometry)} as WorldPlan;
  const supplied=guidedLivingAnchors(plan,named);
  expect(supplied.find(a=>a.entryId===sea)?.environment).toBe("marine");
  expect(supplied.find(a=>a.entryId===sea)?.geometry).toEqual(anchors[1].geometry);
 });
});
describe("living environment diagnostics",()=>{
 const width=4,height=2,n=width*height,landMask=Uint8Array.from([1,0,0,0,1,0,0,0]);
 const grid:CirculationGrid={width,height,land:landMask,latitudes:{version:1,north:90,south:-90},world:true};
 const zeros=new Float32Array(n),ones=new Float32Array(n).fill(1);
 it("summarizes only marine cells inside a named ocean core, using model components rather than invented speeds",()=>{
  const field:CirculationField={pressure:zeros,windEast:zeros,windSouth:zeros,currentEast:ones,currentSouth:zeros,eastFlux:zeros,southFlux:zeros,oceanHeatAnomaly:ones};
  const r=namedBasinDiagnostics(grid,field,[{entryId:sea,name:"Ocean",geometry:box(0,0,1,1)}])[0];
  expect(r.cells).toBe(6);expect(r.heatAnomaly).toBeCloseTo(1);
  expect(r.directions.find(d=>d.direction==="East")?.share).toBeCloseTo(1);
 });
 it("samples seasonal exposures along a route without treating mismatched land and water cells as safe",()=>{
  const pg:PlanningGrid={...grid,spanKm:40000,heightM:zeros,temperature:zeros,rain:zeros};
  const step:WaterCycleStep={snowpack:new Float32Array(n).fill(150),snowmelt:zeros,snowExport:zeros,liquidInput:zeros,catchmentInput:new Float64Array(n),flowRatio:new Float32Array(n).fill(2.5),seaIce:new Float32Array(n).fill(.8)};
  const route:Pt[]=[[.05,.25],[.45,.25]];
  const road=seasonalRouteExposure(pg,landMask,step,route,"land"),ship=seasonalRouteExposure(pg,landMask,step,route,"sea");
  expect(road?.sampled).toBe(1);expect(road?.omitted).toBe(1);expect(road?.snowCells).toBe(1);expect(road?.highInputCells).toBe(1);
  expect(ship?.sampled).toBe(1);expect(ship?.iceCells).toBe(1);expect(ship?.omitted).toBe(1);
 });
});
