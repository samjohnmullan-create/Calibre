// @vitest-environment node
import {describe,it,expect} from "vitest";
import {assertApprovedCoastlines,coastlineStats,coastlineStudyPrompt,traceCoastlineStudy} from "@/lib/ek/coastline-study";
import {approvedCoastlinesSchema,MAX_APPROVED_COASTLINE_RINGS} from "@/lib/ek/approved-coastlines";
import {changeGuidedDraft,guidedDraftSchema,guidedRequestSchema} from "@/lib/ek/atlas-guided-draft";
import {initialStagedWorld} from "@/lib/ek/atlas-staged-geography";
import {polarIceAt,POLAR_ICE_RGB} from "@/lib/ek/polar-settings";
import {atlasGeographyRaster} from "@/lib/ek/ai/atlas-geography-png.server";
import {worldPlanInputSchema,makeWorldPlan} from "@/lib/ek/world-plan";
import {plannedLandMask} from "@/lib/ek/world-geography";
import type {Pt} from "@/lib/ek/geometry";
const rings:Pt[][]=[[[.12,.2],[.82,.2],[.82,.6],[.12,.6]],[[0,.9],[1,.9],[1,1],[0,1]]];
const poles={north:"ice",south:"land"} as const;
const approved=approvedCoastlinesSchema.parse({version:1,rings,poles});
describe("Atlas coastline-first studies",()=>{
 it("traces an opaque monochrome silhouette with a mainland and a continuous polar cap",()=>{
  const w=256,h=128,mask=plannedLandMask({landmasses:rings,lakes:[]},w,h),rgba=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<mask.length;i++)rgba.set(mask[i]?[0,0,0,255]:[255,255,255,255],i*4);
  const study=traceCoastlineStudy(rgba,w,h,poles,"balanced");
  expect(study.landmasses).toBe(2);expect(study.nonPolarCount).toBe(1);expect(study.polarCount).toBe(1);
  expect(study.overlap).toBeGreaterThanOrEqual(.9);
  expect(study.largestShare).toBeGreaterThan(.6);
  expect(()=>assertApprovedCoastlines(study.approved,"balanced")).not.toThrow();
  const traced=plannedLandMask({landmasses:study.approved.rings,lakes:[]},w,h);
  expect(traced.slice(0,w).every(v=>v===0)).toBe(true);
  expect(traced.slice(-w).every(v=>v===1)).toBe(true);
 });
 it("rejects incompatible land coverage, wrong pole choices and overlapping rings",()=>{
  expect(coastlineStats(rings).coverage).toBeCloseTo(.38);
  expect(()=>assertApprovedCoastlines(approved,"mostly ocean with islands")).toThrow();
  expect(()=>assertApprovedCoastlines({...approved,poles:{north:"land",south:"land"}},"balanced")).toThrow();
  expect(()=>assertApprovedCoastlines({...approved,rings:[...rings,rings[0]]},"balanced")).toThrow();
 });
 it("rejects coloured imagery and ambiguous globe proportions",()=>{
  const w=64,h=32,rgba=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<w*h;i++)rgba.set([30,120,170,255],i*4);
  expect(()=>traceCoastlineStudy(rgba,w,h,poles,"balanced")).toThrow(/shaded or coloured/);
  expect(()=>traceCoastlineStudy(rgba,32,64,poles,"balanced")).toThrow(/2:1/);
 });
 it("includes both pole choices and does not request an existing Earth map",()=>{
  const prompt=coastlineStudyPrompt({brief:"An invented world",context:"",count:3,balance:"balanced",composition:"Dominant mainland",poles});
  expect(prompt).toContain("north pole: ocean");
  expect(prompt).toContain("south pole: continuous permanent land");expect(prompt).toContain("non-polar major continental landmasses");
  expect(prompt).toContain("not Earth");
 });
 it("renders sea ice separately from the permanent land mask and persists the approved metadata",()=>{
  const plan={...makeWorldPlan({lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),landmasses:rings,coastlineSource:"image-silhouette" as const,polarSettings:poles};
  expect(worldPlanInputSchema.parse(plan)).toEqual(plan);
  const mask=plannedLandMask(plan,64,32);
  expect(mask[32]).toBe(0);expect(mask[31*64+32]).toBe(1);
  expect(polarIceAt(poles,.5,.005)).toBe(true);
  expect(polarIceAt(poles,.5,.995)).toBe(false);
  const raster=atlasGeographyRaster(plan,2,true);
  const north=4*Math.floor(raster.width/2),south=4*((raster.height-1)*raster.width+Math.floor(raster.width/2));
  expect(Array.from(raster.rgba.slice(north,north+3))).toEqual([...POLAR_ICE_RGB]);
  expect(Array.from(raster.rgba.slice(south,south+3))).not.toEqual([...POLAR_ICE_RGB]);
 });
});

describe("detailed coastline recovery",()=>{
 it("keeps tiny isolated islands if they fit the existing editable budget",()=>{
  const w=256,h=128,mask=plannedLandMask({landmasses:rings,lakes:[]},w,h),rgba=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<8;i++)mask[(12+i%2*4)*w+24+i*22]=1;
  for(let i=0;i<mask.length;i++)rgba.set(mask[i]?[0,0,0,255]:[255,255,255,255],i*4);
  const study=traceCoastlineStudy(rgba,w,h,poles,"balanced");
  expect(study.landmasses).toBe(10);
  expect(study.overlap).toBeGreaterThanOrEqual(.975);
  expect(study.edgeAlignment).toBeGreaterThanOrEqual(.95);
 });
 it("reports the actual pole mismatch rather than blaming coastline complexity",()=>{
  const w=128,h=64,mask=plannedLandMask({landmasses:[rings[0]],lakes:[]},w,h),rgba=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<mask.length;i++)rgba.set(mask[i]?[0,0,0,255]:[255,255,255,255],i*4);
  expect(()=>traceCoastlineStudy(rgba,w,h,poles,"balanced")).toThrow(/south pole must be continuous land/);
 });
});

describe("island-rich geography-first worlds",()=>{
 it("traces, saves, locks and prepares a world with more than sixty outlines",()=>{
  const w=256,h=128,mask=plannedLandMask({landmasses:rings,lakes:[]},w,h),rgba=new Uint8ClampedArray(w*h*4);
  // 72 independent two-by-two islands, separated by water. Both large
  // landmasses and every island must survive the trace without redrawing.
  for(let i=0;i<72;i++){
   const x=8+(i%12)*20,y=4+Math.floor(i/12)*3;
   for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++)mask[(y+dy)*w+x+dx]=1;
  }
  for(let i=0;i<mask.length;i++)rgba.set(mask[i]?[0,0,0,255]:[255,255,255,255],i*4);
  const study=traceCoastlineStudy(rgba,w,h,poles,"balanced");
  expect(study.landmasses).toBe(74);
  expect(study.overlap).toBeGreaterThanOrEqual(.975);
  expect(study.edgeAlignment).toBeGreaterThanOrEqual(.95);
  const request=guidedRequestSchema.parse({projectId:"00000000-0000-4000-8000-000000000001",brief:"Island-rich world",context:"",north:90,south:-90,spanKm:40000,continentCount:2,focusEntryId:null,requestedBiomes:[],coastlineDetail:"exact",islandDensity:"archipelago",reliefDetail:"natural",landBalance:"balanced",approvedCoastlines:study.approved,size:"2048x1024",styleRef:"builtin:painted",regionDensity:"moderate",label:"World"});
  const draft=changeGuidedDraft(null,{kind:"replaceSilhouette",request});
  const locked=changeGuidedDraft(draft,{kind:"lock"});
  expect(guidedDraftSchema.parse(JSON.parse(JSON.stringify(locked))).request.approvedCoastlines.rings).toHaveLength(74);
  const plan=worldPlanInputSchema.parse(initialStagedWorld(locked.request,42));
  expect(plan.landmasses).toEqual(study.approved.rings);
 },15000);
 it("retains a shared bounded outline limit",()=>{
  expect(MAX_APPROVED_COASTLINE_RINGS).toBe(100);
  const shapes=Array.from({length:100},()=>rings[0]);
  expect(approvedCoastlinesSchema.safeParse({...approved,rings:shapes}).success).toBe(true);
  expect(approvedCoastlinesSchema.safeParse({...approved,rings:[...shapes,rings[0]]}).success).toBe(false);
 });
});
