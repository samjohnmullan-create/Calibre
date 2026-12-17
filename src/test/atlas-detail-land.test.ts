// @vitest-environment node
import { expect, it } from "vitest";
import { canUseDetailLand, detailArtworkMask, inspectDetailLand, restoreLandStrip } from "@/lib/ek/atlas-detail-land";
import { coastStrip, plannedLandMask } from "@/lib/ek/world-geography";
import type { Pt } from "@/lib/ek/geometry";

const box = (l:number,t:number,r:number,b:number): Pt[] => [[l,t],[r,t],[r,b],[l,b]];
const coast = {landmasses:[box(.4,.4,.6,.5)], lakes:[]};
const w = 170, h = 256;
const island = plannedLandMask(coast, w, h);
function raster(mask:Uint8Array, colour:number[], water=[40,91,129,255]) {
  const img = new Uint8ClampedArray(mask.length*4);
  mask.forEach((value, i) => img.set(value ? colour : water, i*4));
  return img;
}
const source = detailArtworkMask(raster(island,[173,171,102,255]),w,h);
it("accepts a small island changing from olive to dark green in a portrait crop",()=>{
  const forest=detailArtworkMask(raster(island,[58,83,61,255]),w,h);
  const result=inspectDetailLand(island,source,forest,w);
  expect(result.landRetention).toBe(100);
  expect(result.restore).toBeUndefined();
  expect(canUseDetailLand(result)).toBe(true);
});
it("does not accept ocean, turquoise shallows or transparent gaps as new terrain",()=>{
  for(const colour of [[12,39,86,255],[54,190,173,255],[59,89,58,0]]){
    const draft=detailArtworkMask(raster(island,colour),w,h);
    const result=inspectDetailLand(island,source,draft,w);
    expect(result.originalOnly).toBe(true);
    expect(canUseDetailLand(result)).toBe(false);
    expect(result.restore?.every((a,p)=>a===island[p]*255)).toBe(true);
  }
});
it("retains surviving detail, and only permits a repaired version after another check",()=>{
  const half=Uint8Array.from(island,(v,i)=>i%w<w/2?v:0);
  const before=inspectDetailLand(island,source,half,w);
  expect(canUseDetailLand(before)).toBe(false);
  expect(before.originalOnly).toBe(false);
  const candidate=raster(half,[135,92,50,255]);
  const original=raster(island,[173,171,102,255],[25,95,114,255]);
  restoreLandStrip(candidate,original,island,before.restore!,w,w,h,0);
  const after=inspectDetailLand(island,source,detailArtworkMask(candidate,w,h),w);
  expect(canUseDetailLand(after)).toBe(true);
  expect(after.landRetention).toBe(100);
  for(let p=0;p<island.length;p++){
    const [r,g,b]=candidate.subarray(p*4,p*4+3);
    if(half[p] ? r!==135 : island[p] ? g!==171 : b!==129) throw Error("Wrong pixel at "+p);
  }
});
it("finds a lost island even when a larger continent passes the aggregate check",()=>{
  const mainland=plannedLandMask({landmasses:[box(.03,.05,.33,.95)],lakes:[]},w,h);
  const both=Uint8Array.from(island,(v,i)=>v||mainland[i]);
  const before=inspectDetailLand(both,both,mainland,w);
  expect(before.landRetention).toBeGreaterThan(90);
  expect(before.missingPieces).toBe(1);
  expect(before.originalOnly).toBe(false);
  expect(canUseDetailLand(before)).toBe(false);
  expect(before.restore?.every((a,p)=>a===island[p]*255)).toBe(true);
});
it("never draws outside registered dry land when scaling a repair across strip boundaries",()=>{
  const plan={landmasses:[box(.12,.01,.92,1)],lakes:[{name:"Lake",pts:box(.35,.26,.6,.74)}]};
  const width=91,height=257;
  const mask=plannedLandMask(plan,width,height);
  const expected=raster(mask,[173,171,102,255]);
  const target=raster(new Uint8Array(mask.length),[0,0,0,0]);
  const all=new Uint8Array(20*23).fill(255);
  for(const [top,rows] of [[0,128],[128,127],[255,2]]){
    const dry=coastStrip(plan,width,height,top,rows);
    const base=raster(new Uint8Array(width*rows).fill(1),[173,171,102,255]);
    restoreLandStrip(target.subarray(top*width*4,(top+rows)*width*4),base,dry,all,20,width,height,top);
  }
  expect(Buffer.from(target).equals(Buffer.from(expected))).toBe(true);
});
it("avoids copying marine or unrecognisable source imagery into an island",()=>{
  const ocean=new Uint8Array(island.length);
  expect(inspectDetailLand(island,ocean,source,w).restore).toBeUndefined();
  expect(inspectDetailLand(ocean,ocean,ocean,w).restore).toBeUndefined();
});
