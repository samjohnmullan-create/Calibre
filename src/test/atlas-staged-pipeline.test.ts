// @vitest-environment node
import {describe,it,expect} from "vitest";
import {canRenderGuided,changeGuidedDraft,generatedGuidedLayers,guidedDraftSchema,guidedRequestSchema,startGuidedLayerPlanning,finishGuidedLayerPlanning,setGuidedPhysicalLayer,type GuidedDraft} from "@/lib/ek/atlas-guided-draft";
import {approvedDevelopment,generationOverlaysSchema} from "@/lib/ek/atlas-overlay-proposals";
import {layeredRaster} from "@/lib/ek/atlas-layered-render";
import {atlasQueueMetadataFits} from "@/lib/ek/atlas-map-queue";
import {plannedLandMask} from "@/lib/ek/world-geography";
import {worldPlanInputSchema} from "@/lib/ek/world-plan";
import {pointInPolygon} from "@/lib/ek/geometry";
import {generateNaturalCoastlines} from "@/lib/ek/natural-coastlines";
import {encodeAtlasPng} from "@/lib/ek/ai/atlas-geography-png.server";
import {mkdirSync,writeFileSync} from "node:fs";
const request=guidedRequestSchema.parse({
 projectId:"00000000-0000-4000-8000-000000000001",size:"2048x1024",styleRef:"builtin:painted",label:"World",brief:"Original world",context:"",regionDensity:"sparse",
 north:90,south:-90,spanKm:40000,continentCount:2,focusEntryId:null,requestedBiomes:[],coastlineDetail:"exact",landBalance:"balanced",islandDensity:"sparse",reliefDetail:"natural",
 approvedCoastlines:{version:1,proceduralSeed:42,poles:{north:"ice",south:"land"},rings:[[[.12,.2],[.82,.2],[.82,.6],[.12,.6]],[[0,.9],[1,.9],[1,1],[0,1]]]},
});
const locked=()=>changeGuidedDraft(changeGuidedDraft(null,{kind:"capture",request}),{kind:"lock"});
const generate=(draft:GuidedDraft,layer:"elevation"|"hydrology"|"climate"|"biomes")=>changeGuidedDraft(draft,{kind:"generateLayer",layer,seed:1234});
const approve=(d:GuidedDraft,layer:"elevation"|"hydrology"|"climate"|"biomes")=>changeGuidedDraft(d,{kind:"approve",layer});
const complete=(d:GuidedDraft)=>{for(const layer of ["elevation","hydrology","climate","biomes"] as const)d=approve(generate(d,layer),layer);return d;};
describe("independent staged Atlas pipeline",()=>{
 it("locks earlier geography, generates each layer separately and gates artwork on saved natural regions",()=>{
  let d=locked();expect(()=>generate(d,"hydrology")).toThrow();
  d=generate(d,"elevation");expect(generatedGuidedLayers(d)).toEqual(["elevation"]);expect(d.physical!.elevation.ridges.length).toBeGreaterThan(0);
  expect(d.physical!.landmasses).toEqual(request.approvedCoastlines.rings);
  expect(d.physical!.rivers).toEqual([]);expect(d.physical!.lakes).toEqual([]);
  expect(()=>approve(d,"hydrology")).toThrow();d=approve(d,"elevation");
  expect(()=>generate(d,"elevation")).toThrow();
  const elevation=JSON.stringify(d.physical!.elevation);
  d=generate(d,"hydrology");expect(JSON.stringify(d.physical!.elevation)).toBe(elevation);d=approve(d,"hydrology");
  const water=JSON.stringify([d.physical!.rivers,d.physical!.lakes]);
  d=approve(generate(d,"climate"),"climate");d=approve(generate(d,"biomes"),"biomes");
  expect(JSON.stringify(d.physical!.elevation)).toBe(elevation);expect(JSON.stringify([d.physical!.rivers,d.physical!.lakes])).toBe(water);
  expect(canRenderGuided(d)).toBe(false);
  d=changeGuidedDraft(d,{kind:"generateRegions"});expect(d.regions!.length).toBeGreaterThan(0);expect(canRenderGuided(d)).toBe(false);
  d=changeGuidedDraft(d,{kind:"approveRegions"});expect(canRenderGuided(d)).toBe(true);
  expect(guidedDraftSchema.parse(JSON.parse(JSON.stringify(d)))).toEqual(JSON.parse(JSON.stringify(d)));
  const reopened=changeGuidedDraft(d,{kind:"reopen",layer:"hydrology"}),regenerated=generate(reopened,"hydrology");
  expect(regenerated.approved).toEqual(["elevation"]);expect(generatedGuidedLayers(regenerated)).toEqual(["elevation","hydrology"]);
  expect(regenerated.regions).toBeUndefined();expect(canRenderGuided(regenerated)).toBe(false);expect(JSON.stringify(regenerated.physical!.elevation)).toBe(elevation);
  expect(canRenderGuided(d)).toBe(true);
 },45000);
 it("rejects downstream changes to approved elevation and water and preserves an interrupted staged Spark revision",()=>{
  let d=approve(generate(locked(),"elevation"),"elevation");
  const p=d.physical!;
  expect(()=>setGuidedPhysicalLayer(d,"hydrology",{...p,elevation:{...p.elevation,lowlandM:999}})).toThrow(/approved elevation/);
  d=approve(generate(d,"hydrology"),"hydrology");d=approve(generate(d,"climate"),"climate");
  const id="00000000-0000-4000-8000-000000000002",running=startGuidedLayerPlanning(d,id,"biomes",100);
  expect(()=>changeGuidedDraft(running,{kind:"unlock"},100)).toThrow();
  const failed=finishGuidedLayerPlanning(running,id,null,"Provider failed");
  expect(failed.approved).toEqual(d.approved);expect(failed.physical).toEqual(d.physical);expect(failed.planning).toBeNull();
  expect(()=>finishGuidedLayerPlanning(running,id,{...d.physical!,lakes:[{name:"Unapproved",pts:[[.2,.2],[.4,.2],[.3,.4]]}]},null)).toThrow(/approved water/);
 },30000);
 it("keeps development layers optional, ordered and distinct from physical data",()=>{
  let d=complete(locked());d=changeGuidedDraft(d,{kind:"generateRegions"});d=changeGuidedDraft(d,{kind:"approveRegions"});
  const snapshot=JSON.stringify(d.physical);
  expect(()=>changeGuidedDraft(d,{kind:"generateDevelopment",layer:"settlements"})).toThrow();
  d=changeGuidedDraft(d,{kind:"generateDevelopment",layer:"resources"});
  expect(d.development?.resources?.length).toBeGreaterThan(0);expect(approvedDevelopment(d.development)).toEqual([]);
  d=changeGuidedDraft(d,{kind:"approveDevelopment",layer:"resources"});
  d=changeGuidedDraft(d,{kind:"generateDevelopment",layer:"settlements"});
  expect(d.development?.settlements?.length).toBeGreaterThan(0);
  for(const f of d.development!.settlements!)expect(d.physical!.landmasses!.some(r=>pointInPolygon(f.geometry[0],r))).toBe(true);
  expect(approvedDevelopment(d.development).every(f=>f.layer==="resources")).toBe(true);
  d=changeGuidedDraft(d,{kind:"approveDevelopment",layer:"settlements"});
  d=changeGuidedDraft(d,{kind:"generateDevelopment",layer:"infrastructure"});
  d=changeGuidedDraft(d,{kind:"approveDevelopment",layer:"infrastructure"});
  expect(JSON.stringify(d.physical)).toBe(snapshot);expect(canRenderGuided(d)).toBe(true);
  const extras=generationOverlaysSchema.parse({regions:d.regions,development:approvedDevelopment(d.development)});
  expect(worldPlanInputSchema.parse({...d.physical!,generationOverlays:extras}).generationOverlays).toEqual(extras);
  const reopened=changeGuidedDraft(d,{kind:"reopenDevelopment",layer:"resources"});
  expect(reopened.development?.settlements).toBeUndefined();expect(reopened.development?.infrastructure).toBeUndefined();
  expect(JSON.stringify(reopened.physical)).toBe(snapshot);expect(canRenderGuided(reopened)).toBe(true);
 },45000);
 it("renders separate land/water passes with identical masks in each style and with AI texture",()=>{
  const d=generate(locked(),"elevation"),p=d.physical!,a=layeredRaster(p,"builtin:satellite",128),b=layeredRaster(p,"builtin:parchment",128);
  const texture=new Uint8ClampedArray(a.land.length).fill(255),c=layeredRaster(p,"builtin:satellite",128,texture);
  const expected=plannedLandMask({landmasses:p.landmasses,lakes:[]},a.width,a.height);
  expect(a.mainland).toEqual(expected);expect(b.mainland).toEqual(expected);expect(c.mainland).toEqual(expected);
  expect(a.land).not.toEqual(b.land);expect(a.water).not.toEqual(b.water);
  for(let i=0;i<expected.length;i++)expect(a.land[i*4+3]).toBe(expected[i]?255:0);
 },20000);
 it("retains authored fantasy colours without modifying masks and bounds background metadata",()=>{
  const p=generate(locked(),"elevation").physical!,a=layeredRaster(p,"builtin:painted",128);
  const fantasy=worldPlanInputSchema.parse({...p,biomes:[{kind:"mana-waste",fantasy:true,pts:[[.23,.25],[.7,.25],[.7,.5],[.23,.5]],reason:"Authored anomaly"}]});
  const b=layeredRaster(fantasy,"builtin:painted",128);
  expect(a.mainland).toEqual(b.mainland);expect(a.water).toEqual(b.water);expect(a.land).not.toEqual(b.land);
  expect(atlasQueueMetadataFits({plan:p})).toBe(true);expect(atlasQueueMetadataFits({note:"é".repeat(90000)})).toBe(false);
 });
 it("runs the natural coast through all physical stages and exports visual preview rasters",()=>{
  const coast=generateNaturalCoastlines({seed:105,count:5,balance:"balanced",composition:"organic",poles:{north:"ice",south:"land"},islands:"lore"});
  let d=changeGuidedDraft(changeGuidedDraft(null,{kind:"capture",request:{...request,continentCount:5,regionDensity:"off",approvedCoastlines:coast.approved}}),{kind:"lock"});
  d=complete(d);expect(canRenderGuided(d)).toBe(true);expect(d.physical!.landmasses).toEqual(coast.approved.rings);
  const folder=process.env.ATLAS_PREVIEW_DIR;
  if(folder){
   mkdirSync(folder,{recursive:true});
   for(const style of ["builtin:satellite","builtin:painted","builtin:parchment","builtin:topographic"]){
    const r=layeredRaster(d.physical!,style,768),pixels=r.water.slice();
    for(let i=0;i<r.wet.length;i++)if(r.wet[i])pixels.set(r.land.subarray(i*4,i*4+4),i*4);
    // Exact stored vector river paths rasterized for this server-side preview.
    for(const river of d.physical!.rivers)for(let j=1;j<river.pts.length;j++){
     const a=river.pts[j-1],b=river.pts[j],steps=Math.ceil(Math.hypot((b[0]-a[0])*r.width,(b[1]-a[1])*r.height)*2);
     for(let k=0;k<=steps;k++){const t=k/Math.max(1,steps),x=Math.min(r.width-1,Math.floor((a[0]+(b[0]-a[0])*t)*r.width)),y=Math.min(r.height-1,Math.floor((a[1]+(b[1]-a[1])*t)*r.height)),i=y*r.width+x;if(r.mainland[i])pixels.set([51,105,141,255],i*4);}
    }
    writeFileSync(folder+"/"+style.slice(8)+".png",encodeAtlasPng(r.width,r.height,pixels));
   }
   const w=768,h=384,mask=plannedLandMask({landmasses:d.physical!.landmasses,lakes:[]},w,h),rgba=new Uint8ClampedArray(w*h*4);
   for(let i=0;i<mask.length;i++)rgba.set(mask[i]?[0,0,0,255]:[255,255,255,255],i*4);
   writeFileSync(folder+"/coastline.png",encodeAtlasPng(w,h,rgba));
   writeFileSync(folder+"/approved-plan.json",JSON.stringify(d.physical,null,2));
  }
 },60000);
});
