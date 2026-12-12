// @vitest-environment node
import {describe,it,expect} from "vitest";
import {generateNaturalCoastlines} from "@/lib/ek/natural-coastlines";
import {sphericalMask,sphericalComponents,sphericalLandmassCounts,traceSphericalMask,simplifySphericalRing} from "@/lib/ek/spherical-crust";
import {assertApprovedCoastlines} from "@/lib/ek/coastline-study";
import {plannedLandMask} from "@/lib/ek/world-geography";
import type {ProceduralCoastlineSettings} from "@/lib/ek/procedural-coastlines";
const settings:ProceduralCoastlineSettings={seed:105,count:5,balance:"balanced",composition:"organic",poles:{north:"ice",south:"land"},islands:"lore"};
describe("natural spherical coastline candidates",()=>{
 it("traces detailed original coastlines while preserving land balance, seam and polar geography",()=>{
  const a=generateNaturalCoastlines(settings);
  expect(a.overlap).toBeGreaterThanOrEqual(.92);
  expect(a.approved.rings.some(r=>r.length>64)).toBe(true);
  expect(a.approved.rings.every(r=>r.length<=160)).toBe(true);
  expect(a.approved.rings.reduce((n,r)=>n+r.length,0)).toBeLessThanOrEqual(2400);
  expect(assertApprovedCoastlines(a.approved,"balanced")).toBeGreaterThan(.25);
  const m=plannedLandMask({landmasses:a.approved.rings,lakes:[]},256,128);
  expect(m.slice(0,256).every(v=>v===0)).toBe(true);
  expect(m.slice(-256).every(v=>v===1)).toBe(true);
  expect(a.majorCount).toBeGreaterThanOrEqual(1);expect(a.polarCount).toBe(1);
  expect(a.largestShare).toBeGreaterThan(.18);
  expect(generateNaturalCoastlines(settings)).toEqual(a);
 },60000);
 it("produces continuous spherical masks for all three balances and both explicit pole modes",()=>{
  for(const balance of ["mostly ocean with islands","balanced","mostly land with inland seas"] as const){
   const a=sphericalMask({...settings,balance,poles:{north:"land",south:"ocean"}},192,96);
   expect(a.mask.slice(0,192).every(v=>v===1)).toBe(true);
   expect(a.mask.slice(-192).every(v=>v===0)).toBe(true);
   expect(a.coverage).toBeGreaterThan(.05);
   expect(a.coverage).toBeLessThan(.95);
  }
 });
 it("counts a continent crossing the longitude seam once and retains polar frame corners",()=>{
  const w=64,h=32,mask=new Uint8Array(w*h);
  for(let y=8;y<16;y++)for(let x=0;x<w;x++)if(x<6||x>=w-6)mask[y*w+x]=1;
  for(let y=27;y<h;y++)mask.fill(1,y*w,(y+1)*w);
  expect(sphericalComponents(mask,w,h,true).parts).toHaveLength(2);
  expect(sphericalComponents(mask,w,h,false).parts).toHaveLength(3);
  expect(sphericalLandmassCounts(mask,w,h)).toEqual({majorCount:1,secondaryCount:0,nonPolarCount:1,polarCount:1});
  const rings=traceSphericalMask(mask,w,h).map(r=>simplifySphericalRing(r,.002));
  expect(rings).toHaveLength(3);
  const traced=plannedLandMask({landmasses:rings,lakes:[]},w,h);
  expect(traced.slice(-w).every(v=>v===1)).toBe(true);
  for(let y=0;y<h;y++)expect(traced[y*w]).toBe(traced[y*w+w-1]);
 });
});
