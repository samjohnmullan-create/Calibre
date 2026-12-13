import {artworkLandMask,correctFloatingPolarIce} from "@/lib/ek/map-artwork-mask";
import {isWater} from "@/lib/ek/landmass";
import {earthLandMask,EARTH_W,EARTH_H} from "@/lib/ek/atlas-earth-screen";
import { describe,expect,it } from "vitest";
import { makeWorldPlan,type WorldPlanDraft } from "@/lib/ek/world-plan";
import { reviewWorldArtwork,riverClimb,blocksPlannedArtwork,guidedArtworkFailure } from "@/lib/ek/world-artwork-review";
import {plannedLandMask} from "@/lib/ek/world-geography";

const width=100,height=50;
const base:WorldPlanDraft={lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""};
const mask=(land:(x:number,y:number)=>boolean)=>Uint8Array.from({length:width*height},(_,i)=>Number(land((i%width+.5)/width,(Math.floor(i/width)+.5)/height)));

describe("world artwork review",()=>{
 it("reports central land coverage without mistaking it for planetary area",()=>{
  const result=reviewWorldArtwork(makeWorldPlan(base,{},null),mask((x,y)=>x>=.25&&x<=.75&&y>=.25&&y<=.75),width,height,true);
  expect(result.reliableMask).toBe(true);
  expect(result.centralLandFraction).toBe(1);
  expect(result.landFraction).toBeCloseTo(.25,1);
  expect(result.seamMismatch).toBe(0);
  expect(result.warnings).toEqual([]);
 });
 it("flags corner-only composition and mismatching globe seams",()=>{
  const plan=makeWorldPlan(base,{},null);
  const corners=reviewWorldArtwork(plan,mask((x,y)=>(x<.2||x>.8)&&(y<.2||y>.8)),width,height,true);
  expect(corners.warnings.some(w=>w.includes("corners"))).toBe(true);
  const seam=reviewWorldArtwork(plan,mask(x=>x<.2),width,height,true);
  expect(seam.seamMismatch).toBe(1);
  expect(seam.warnings.some(w=>w.includes("globe seam"))).toBe(true);
  expect(reviewWorldArtwork(plan,new Uint8Array(100).fill(1),10,10,true).warnings.some(w=>w.includes("2:1"))).toBe(true);
 });
 it("flags suspect features but never mutates the original plan",()=>{
  const plan=makeWorldPlan({...base,
   peaks:[{x:.5,y:.5,m:2500,r:.05,name:"Land"},{x:.95,y:.5,m:3000,r:.05,name:"Ocean"}],
   ridges:[{pts:[{x:.45,y:.4},{x:.55,y:.6}],m:1800,w:.04},{pts:[{x:.1,y:.5},{x:.9,y:.5}],m:1800,w:.04}],
   biomes:[{kind:"desert",fantasy:false,pts:[{x:.8,y:.2},{x:.95,y:.2},{x:.95,y:.8},{x:.8,y:.8}],reason:"Dry"}],
  },{},null);
  const before=JSON.stringify(plan);
  const result=reviewWorldArtwork(plan,mask(x=>x>.3&&x<.7),width,height);
  expect(result.issues.map(i=>[i.kind,i.index])).toEqual([["peak",1],["ridge",1],["biome",0]]);
  expect(JSON.stringify(plan)).toBe(before);
 });
 it("does not infer terrain conflicts from an inconclusive uniform mask",()=>{
  const plan=makeWorldPlan({...base,peaks:[{x:.5,y:.5,m:2000,r:.05,name:"Mountain"}]}, {},null);
  const result=reviewWorldArtwork(plan,new Uint8Array(width*height),width,height,true);
  expect(result.reliableMask).toBe(false);
  expect(result.issues).toEqual([]);
  expect(result.warnings.some(w=>w.includes("inconclusive"))).toBe(true);
 });
 it("detects an uphill river segment between two low endpoints",()=>{
  const plan=makeWorldPlan({...base,peaks:[{x:.5,y:.5,m:3500,r:.05,name:"Summit"}]}, {},null);
  expect(riverClimb([[.2,.5],[.8,.5]],plan,2)).toBeGreaterThan(3000);
  expect(riverClimb([[.5,.5],[.8,.5]],plan,2)).toBeLessThan(50);
 });
});

it("measures expected land and planned lake water without claiming visual terrain recognition",()=>{
 const square=[{x:.2,y:.2},{x:.8,y:.2},{x:.8,y:.8},{x:.2,y:.8}];
 const lake=[{x:.4,y:.4},{x:.6,y:.4},{x:.6,y:.6},{x:.4,y:.6}];
 const plan=makeWorldPlan({...base,landmasses:[square],lakes:[{name:"Lake",pts:lake}]},{},40000);
 const land=(x:number,y:number)=>x>.2&&x<.8&&y>.2&&y<.8;
 const water=(x:number,y:number)=>x>.4&&x<.6&&y>.4&&y<.6;
 const match=reviewWorldArtwork(plan,mask((x,y)=>land(x,y)&&!water(x,y)),width,height);
 expect(match.landOverlap).toBe(1);expect(match.lakeWaterShare).toBe(1);
 const missingLake=reviewWorldArtwork(plan,mask(land),width,height);
 expect(missingLake.landOverlap).toBeLessThan(1);expect(missingLake.lakeWaterShare).toBe(0);
 expect(reviewWorldArtwork(plan,new Uint8Array(width*height).fill(1),width,height).landOverlap).toBeNull();
});

it("blocks severe land mismatch, allows matching maps and distinguishes an inconclusive detector",()=>{
 const plan=makeWorldPlan({...base,landmasses:[[{x:.1,y:.1},{x:.4,y:.1},{x:.4,y:.4},{x:.1,y:.4}]]},{},40000);
 const mismatch=reviewWorldArtwork(plan,mask((x,y)=>x>.55&&y>.55),width,height);
 expect(mismatch.plannedLandFraction).toBeCloseTo(.09,2);expect(mismatch.landOverlap).toBe(0);
 expect(blocksPlannedArtwork(mismatch)).toBe(true);
 const matching=reviewWorldArtwork(plan,mask((x,y)=>x>.1&&x<.4&&y>.1&&y<.4),width,height);
 expect(blocksPlannedArtwork(matching)).toBe(false);expect(guidedArtworkFailure(matching)).toBeNull();
 expect(guidedArtworkFailure({...matching,landOverlap:.39})).toMatch(/39%/);
 const unknown=reviewWorldArtwork(plan,new Uint8Array(width*height).fill(1),width,height);
 expect(unknown.landOverlap).toBeNull();expect(blocksPlannedArtwork(unknown)).toBe(false);expect(guidedArtworkFailure(unknown)).toMatch(/could not be verified/);
});


it("does not mistake olive-green vegetation for ocean on a blue-water world",()=>{
 const w=100,h=50,plan=makeWorldPlan({...base,landmasses:[[{x:.2,y:.2},{x:.8,y:.2},{x:.8,y:.8},{x:.2,y:.8}]]},{},40000),rgba=new Uint8ClampedArray(w*h*4);
 const expected=mask((x,y)=>x>.2&&x<.8&&y>.2&&y<.8);
 expect(isWater(113,137,106)).toBe(true);
 for(let i=0;i<expected.length;i++)rgba.set(expected[i]?[113,137,106,255]:[60,112,155,255],i*4);
 const actual=artworkLandMask(rgba,w,h);
 expect(actual).toEqual(expected);
 expect(reviewWorldArtwork(plan,actual,w,h,true).landOverlap).toBe(1);
 // A monochrome parchment palette still uses the old neutral-sea rule.
 for(let i=0;i<expected.length;i++)rgba.set(expected[i]?[196,161,119,255]:[173,183,161,255],i*4);
 expect(artworkLandMask(rgba,w,h)).toEqual(expected);
});


it("rejects a recognizable Earth substitution for an invented world without rejecting Earth-like approved plans by name",()=>{
 const plan=makeWorldPlan({...base,landmasses:[[{x:.1,y:.18},{x:.35,y:.18},{x:.35,y:.58},{x:.1,y:.58}]]},{},40000);
 const result=reviewWorldArtwork(plan,earthLandMask(),EARTH_W,EARTH_H,true);
 expect(result.earthSubstitution).toBe(true);expect(blocksPlannedArtwork(result,true)).toBe(true);
 // A strong overall overlap cannot override the independent Earth warning.
 expect(blocksPlannedArtwork({...result,landOverlap:.85},true)).toBe(true);
 const expected=Uint8Array.from({length:EARTH_W*EARTH_H},(_,i)=>Number((i%EARTH_W+.5)/EARTH_W>.1&&(i%EARTH_W+.5)/EARTH_W<.35&&(Math.floor(i/EARTH_W)+.5)/EARTH_H>.18&&(Math.floor(i/EARTH_W)+.5)/EARTH_H<.58));
 expect(reviewWorldArtwork(plan,expected,EARTH_W,EARTH_H,true).earthSubstitution).toBeUndefined();
});


it("recovers connected muted seawater while preserving isolated green vegetation",()=>{
 const w=20,h=10,rgba=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const color=x<6?[75,111,135]:x<10?[158,174,151]:x<12?[121,137,130]:[210,183,115];
  rgba.set([...color,255],(y*w+x)*4);
 }
 // Strong blue grows through compatible muted grey-green-blue water.
 // An olive forest band is a barrier: b-r is too negative.
 const actual=artworkLandMask(rgba,w,h);
 expect(actual[4*w+2]).toBe(0);expect(actual[4*w+8]).toBe(0);
 expect(actual[4*w+12]).toBe(1);
 for(let y=0;y<h;y++)for(let x=12;x<15;x++)rgba.set([113,137,106,255],(y*w+x)*4);
 // Put a warm-toned barrier between the ocean and the olive forest.
 for(let y=0;y<h;y++)rgba.set([210,183,115,255],(y*w+11)*4);
 const next=artworkLandMask(rgba,w,h);
 expect(next[4*w+13]).toBe(1);
});
it("recognises pale floating ice beyond the schematic ice edge but does not erase permanent land or tropical snow",()=>{
 const w=20,h=100,rgba=new Uint8ClampedArray(w*h*4),land=new Uint8Array(w*h),mask=new Uint8Array(w*h).fill(1);
 for(let i=0;i<mask.length;i++)rgba.set([230,230,225,255],i*4);
 land[9*w+2]=1;
 rgba.set([216,188,112,255],(9*w+3)*4);
 correctFloatingPolarIce(mask,rgba,w,h,land,{north:"ice",south:"land"},(_,y)=>y<.075);
 expect(mask[9*w+1]).toBe(0);expect(mask[9*w+2]).toBe(1);expect(mask[9*w+3]).toBe(1);expect(mask[25*w+1]).toBe(1);expect(mask[99*w+1]).toBe(1);
});


describe("snow-aware artwork review",()=>{
 it("recognises shaded snow and glacier-covered terrain without accepting saturated shallows as land",()=>{
  const w=100,h=50,rgba=new Uint8ClampedArray(w*h*4);
  const plan=makeWorldPlan({...base,landmasses:[
   [{x:0,y:.82},{x:1,y:.82},{x:1,y:1},{x:0,y:1}],
   [{x:.25,y:.15},{x:.7,y:.15},{x:.7,y:.55},{x:.25,y:.55}]
  ]},{north:90,south:-90},40000);
  // Use the same pixel-centre/half-open convention as the saved plan.
  // Strict inequalities in a hand-built mask omit boundary-centre rows.
  const expected=plannedLandMask(plan,w,h);
  const snow=[[131,150,171],[168,186,201],[194,211,225],[140,156,153],[113,139,132]];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=y*w+x,land=expected[i];
   const color=land?(y>=41||y<15?snow[(x+y)%snow.length]:[140,153,83]):y>=39?[65,187,181]:[24,82,132];
   rgba.set([...color,255],i*4);
  }
  const observed=artworkLandMask(rgba,w,h);
  expect(observed).toEqual(expected);
  const report=reviewWorldArtwork(plan,observed,w,h,true);
  expect(report.landOverlap).toBe(1);
  expect(blocksPlannedArtwork(report,true)).toBe(false);
 });
 it("continues to reject an actual displacement of the snowy landmass",()=>{
  const w=100,h=50,rgba=new Uint8ClampedArray(w*h*4);
  const plan=makeWorldPlan({...base,landmasses:[[{x:.1,y:.1},{x:.4,y:.1},{x:.4,y:.45},{x:.1,y:.45}]]},{north:90,south:-90},40000);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   rgba.set(x>=65&&x<95&&y>=5&&y<22?[168,186,201,255]:[20,75,125,255],(y*w+x)*4);
  }
  const report=reviewWorldArtwork(plan,artworkLandMask(rgba,w,h),w,h,true);
  expect(report.landOverlap).toBe(0);
  expect(blocksPlannedArtwork(report,true)).toBe(true);
 });
 it("does not let pale permanent land defeat floating sea-ice correction",()=>{
  const w=100,h=50,rgba=new Uint8ClampedArray(w*h*4),mainland=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=y*w+x;
   if(y>=42)mainland[i]=1;
   rgba.set(y<3||mainland[i]?[180,200,214,255]:[25,85,135,255],i*4);
  }
  const observed=artworkLandMask(rgba,w,h);
  expect(observed[1*w+5]).toBe(1);
  correctFloatingPolarIce(observed,rgba,w,h,mainland,{north:"ice",south:"land"},(_,y)=>y<.075);
  expect(observed[1*w+5]).toBe(0);
  expect(observed[48*w+5]).toBe(1);
 });
});
