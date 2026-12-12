// @vitest-environment node
import {describe,it,expect} from "vitest";
import {generateProceduralCoastlines,type ProceduralCoastlineSettings} from "@/lib/ek/procedural-coastlines";
import {assertApprovedCoastlines} from "@/lib/ek/coastline-study";
import {approvedCoastlinesSchema} from "@/lib/ek/approved-coastlines";
import {ringsMeet} from "@/lib/ek/world-geology";
import {plannedLandMask} from "@/lib/ek/world-geography";
import {polygonArea} from "@/lib/ek/landmass";
const base:ProceduralCoastlineSettings={seed:42,count:5,balance:"balanced",poles:{north:"ice",south:"land"},composition:"central",islands:"sparse"};
describe("original procedural coastline previews",()=>{
 it("reproduces the same approved outlines with the same seed and settings",()=>{
  const a=generateProceduralCoastlines(base);
  expect(generateProceduralCoastlines(base)).toEqual(a);
  expect(generateProceduralCoastlines({...base,seed:43}).approved.rings).not.toEqual(a.approved.rings);
  expect(a.approved.proceduralSeed).toBe(42);
  expect(approvedCoastlinesSchema.parse(JSON.parse(JSON.stringify(a.approved)))).toEqual(a.approved);
 });
 it("delivers the requested count and land area rather than equally sized islands",()=>{
  for(const count of [3,5,9,16])for(const seed of [1,42,108]){
   const a=generateProceduralCoastlines({...base,count,seed});
   expect(a.majorCount).toBe(count);
   expect(a.approved.rings).toHaveLength(count+1);expect(a.polarCount).toBe(1);
   expect(a.largestShare).toBeGreaterThan(.27);
   expect(assertApprovedCoastlines(a.approved,"balanced")).toBeGreaterThan(.32);
   expect(a.coverage).toBeLessThan(.38);
   expect(a.approved.rings.every((r,i)=>a.approved.rings.slice(i+1).every(q=>!ringsMeet(r,q)))).toBe(true);
  }
 });
 it("generates mostly-land and ocean-rich worlds with both polar landmasses",()=>{
  for(const balance of ["mostly ocean with islands","mostly land with inland seas"] as const)for(const count of [3,5,9]){
   const a=generateProceduralCoastlines({...base,balance,count,poles:{north:"land",south:"land"}});
   expect(a.majorCount).toBe(count);expect(a.approved.rings).toHaveLength(count+2);expect(a.polarCount).toBe(2);
   const mask=plannedLandMask({landmasses:a.approved.rings,lakes:[]},256,128);
   expect(mask.slice(0,256).every(v=>v===1)).toBe(true);
   expect(mask.slice(-256).every(v=>v===1)).toBe(true);
   expect(assertApprovedCoastlines(a.approved,balance)).toBeCloseTo(balance==="mostly land with inland seas" ? .68 : .17,1);
  }
 });
 it("keeps frozen oceans separate from permanent land and supports a single ordinary continent plus polar land",()=>{
  const a=generateProceduralCoastlines({...base,count:1,balance:"mostly land with inland seas"});
  const mask=plannedLandMask({landmasses:a.approved.rings,lakes:[]},256,128);
  expect(a.approved.rings).toHaveLength(2);expect(a.majorCount).toBe(1);expect(a.polarCount).toBe(1);
  expect(mask.slice(0,256).every(v=>v===0)).toBe(true);
  expect(mask.slice(-256).every(v=>v===1)).toBe(true);
  expect(a.coverage).toBeCloseTo(.68,2);
 });
 it("adds minor islands only as space permits, without changing major count",()=>{
  const a=generateProceduralCoastlines({...base,count:5,islands:"archipelago"});
  expect(a.majorCount).toBe(5);expect(a.secondaryCount).toBeGreaterThan(0);
  expect(a.approved.rings).toHaveLength(6+a.secondaryCount);
  expect(a.approved.rings.slice(6).every(r=>polygonArea(r)<.015)).toBe(true);
  expect(()=>assertApprovedCoastlines(a.approved,"balanced")).not.toThrow();
 });
 it("explains incompatible settings without silently substituting geography",()=>{
  const one=generateProceduralCoastlines({...base,count:1,poles:{north:"land",south:"land"}});
  expect(one.majorCount).toBe(1);expect(one.polarCount).toBe(2);expect(one.approved.rings).toHaveLength(3);
  expect(()=>generateProceduralCoastlines({...base,balance:"lore"})).toThrow(/explicit land/);
  expect(()=>generateProceduralCoastlines({...base,poles:{north:"lore",south:"land"}})).toThrow(/explicit north/);
  expect(()=>generateProceduralCoastlines({...base,count:25})).toThrow(/1–24/);
 });
});
