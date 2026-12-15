import { describe,expect,it } from "vitest";
import { cleanModel } from "@/lib/ek/elevation";
import { addWaterFeature,assessRivers,hydrologySchema,removeWaterFeature,reverseRiver,seedHydrology,updateWaterFeature } from "@/lib/ek/hydrology";
import { makeWorldPlan,type WorldPlanDraft } from "@/lib/ek/world-plan";
const source="world/maps/map/v2.webp";
const empty=()=>seedHydrology(source,null);
const elevation=cleanModel({lowlandM:80,peaks:[{name:"Summit",x:.5,y:.5,m:3000,r:.05}]});
const mask=Uint8Array.from({length:5000},(_,i)=>Number(i%100<90));
const raster={mask,width:100,height:50};
describe("Atlas hydrology",()=>{
 it("seeds the accepted plan only for the matching artwork",()=>{
  const raw:WorldPlanDraft={lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[{name:"Silver",pts:[{x:.3,y:.5},{x:.8,y:.5}]}],lakes:[],biomes:[],notes:""};
  const plan={...makeWorldPlan(raw,{},null),sourceImagePath:source};
  expect(seedHydrology(source,plan).rivers[0].name).toBe("Silver");
  expect(seedHydrology("world/maps/map/v3.webp",plan).rivers).toEqual([]);
 });
 it("supports non-destructive river creation, renaming, reversal and removal",()=>{
  const original=empty();
  const {model,selection}=addWaterFeature(original,"river",[[.5,.5],[.8,.5],[.91,.5]]);
  const named=updateWaterFeature(model,selection,{name:"Silver"});
  const reversed=reverseRiver(named,0);
  expect(reversed.rivers[0]).toEqual({name:"Silver",pts:[[.91,.5],[.8,.5],[.5,.5]]});
  expect(model.rivers[0].pts[0]).toEqual([.5,.5]);
  expect(original.rivers).toEqual([]);
  expect(removeWaterFeature(named,selection).rivers).toEqual([]);
  expect(hydrologySchema.parse(named)).toEqual(named);
 });
 it("rejects degenerate water geometry and invalid coordinates",()=>{
  expect(()=>addWaterFeature(empty(),"river",[[.2,.3],[.2,.3]])).toThrow();
  expect(()=>addWaterFeature(empty(),"lake",[[.2,.3],[.3,.3],[.4,.3]])).toThrow();
  expect(()=>addWaterFeature(empty(),"river",[[.2,.3],[1.2,.3]])).toThrow();
 });
 it("validates map-relative widths and retains painted lake metadata through edits",()=>{
  const river=addWaterFeature(empty(),"river",[[.2,.3],[.4,.5]]);
  const lake=addWaterFeature(river.model,"lake",[[.4,.5],[.6,.5],[.5,.7]]);
  const shape=lake.model.rivers[0];
  for(const width of [0,-.01,.251,NaN,Infinity]){
   expect(hydrologySchema.safeParse({...lake.model,rivers:[{...shape,width}]}).success).toBe(false);
  }
  const water=hydrologySchema.parse({...lake.model,rivers:[{...shape,width:.008}],lakes:[{...lake.model.lakes[0],painted:true}]});
  const named=updateWaterFeature(water,lake.selection,{name:"Mere"});
  const moved=updateWaterFeature(named,river.selection,{pts:[[.21,.3],[.4,.5]]});
  expect(moved.lakes[0]).toMatchObject({name:"Mere",painted:true});
  expect(moved.rivers[0].width).toBe(.008);
 });
 it("detects rises along the full course, not only its endpoints",()=>{
  const {model}=addWaterFeature(empty(),"river",[[.1,.5],[.91,.5]]);
  const result=assessRivers(model,elevation,raster,2)[0];
  expect(result.maxRise).toBeGreaterThan(2500);
  expect(result.outlet).toBe("Detected water (sea or lake)");
  expect(result.warnings.some(w=>w.includes("uphill"))).toBe(true);
 });
 it("recognises a downhill river entering a named lake",()=>{
  const lake=addWaterFeature(empty(),"lake",[[.7,.4],[.8,.4],[.8,.6],[.7,.6]]);
  const named=updateWaterFeature(lake.model,lake.selection,{name:"Silver Lake"});
  const {model}=addWaterFeature(named,"river",[[.5,.5],[.75,.5]]);
  const result=assessRivers(model,elevation,raster,2)[0];
  expect(result.outlet).toBe("Lake: Silver Lake");
  expect(result.maxRise).toBeLessThan(50);
  expect(result.warnings).toEqual([]);
 });
 it("recognises tributaries and flags circular drainage links",()=>{
  const first=addWaterFeature(empty(),"river",[[.1,.5],[.5,.5]]);
  const joined=addWaterFeature(first.model,"river",[[.5,.5],[.91,.5]]);
  expect(assessRivers(joined.model,null,raster,2)[0].connectedRiver).toBe(1);
  const loop=addWaterFeature(first.model,"river",[[.5,.5],[.1,.5]]);
  expect(assessRivers(loop.model,null,raster,2).every(r=>r.warnings.some(w=>w.includes("loop")))).toBe(true);
 });
 it("does not claim verified flow or a sea outlet without evidence",()=>{
  const {model}=addWaterFeature(empty(),"river",[[.2,.4],[.5,.4]]);
  const result=assessRivers(model,null,null)[0];
  expect(result.maxRise).toBeNull();
  expect(result.warnings).toHaveLength(2);
  expect(result.outlet).toBe("Unconfirmed inland outlet");
 });
});

it("does not confuse rivers sharing a detected water outlet with a drainage loop",()=>{
 const first=addWaterFeature(empty(),"river",[[.5,.2],[.91,.5]]);
 const second=addWaterFeature(first.model,"river",[[.5,.8],[.91,.5]]);
 const reports=assessRivers(second.model,null,raster,2,true);
 expect(reports.map(r=>r.outlet)).toEqual(["Detected water (sea or lake)","Detected water (sea or lake)"]);
 expect(reports.every(r=>r.connectedRiver===null)).toBe(true);
 expect(reports.every(r=>!r.warnings.some(w=>w.includes("loop")))).toBe(true);
});
