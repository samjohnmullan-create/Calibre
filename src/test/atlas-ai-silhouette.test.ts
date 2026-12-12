// @vitest-environment node
import {describe,it,expect} from "vitest";
import {earthLandMask,EARTH_W,EARTH_H,earthSilhouetteOverlap,assertNotEarthSilhouette} from "@/lib/ek/atlas-earth-screen";
import {aiSilhouettePrompt,blankSilhouetteFrame,cropSilhouetteFrame,traceOriginalSilhouette,silhouetteImageSettingsSchema} from "@/lib/ek/atlas-ai-silhouette";
import {encodeAtlasPng} from "@/lib/ek/ai/atlas-geography-png.server";
import {decodeAtlasMaskPng} from "@/lib/ek/ai/atlas-png-decode.server";
import {plannedLandMask} from "@/lib/ek/world-geography";
import type {Pt} from "@/lib/ek/geometry";
const poles={north:"ice",south:"land"} as const;
const rings:Pt[][]=[[[.12,.2],[.82,.2],[.82,.6],[.12,.6]],[[0,.9],[1,.9],[1,1],[0,1]]];
const settings=silhouetteImageSettingsSchema.parse({count:2,balance:"balanced",poles,composition:"central",islands:"sparse"});
function originalFrame(){
 const frame=blankSilhouetteFrame(),mask=plannedLandMask({landmasses:rings,lakes:[]},768,384);
 for(let y=0;y<384;y++)for(let x=0;x<768;x++){
  const v=mask[y*768+x]?0:255;frame.rgba.set([v,v,v,255],((y+64)*768+x)*4);
 }
 return frame;
}
describe("GPT Image first-stage silhouette",()=>{
 it("rejects recognizable Earth, even with a shifted seam or mirrored shape",()=>{
  const earth=earthLandMask();
  expect(earth.length).toBe(EARTH_W*EARTH_H);
  expect(earthSilhouetteOverlap(earth,EARTH_W,EARTH_H)).toBe(1);
  const shifted=earth.map((_,i)=>earth[Math.floor(i/EARTH_W)*EARTH_W+(i%EARTH_W+17)%EARTH_W]);
  const mirrored=earth.map((_,i)=>earth[Math.floor(i/EARTH_W)*EARTH_W+EARTH_W-1-i%EARTH_W]);
  expect(()=>assertNotEarthSilhouette(shifted,EARTH_W,EARTH_H)).toThrow(/Earth/);
  expect(()=>assertNotEarthSilhouette(mirrored,EARTH_W,EARTH_H)).toThrow(/Earth/);
  expect(()=>assertNotEarthSilhouette(plannedLandMask({landmasses:rings,lakes:[]},EARTH_W,EARTH_H),EARTH_W,EARTH_H)).not.toThrow();
 });
 it("uses a blank reference rather than a pre-generated geography and sends only coastline instructions",()=>{
  const frame=blankSilhouetteFrame();expect(frame.width/frame.height).toBe(1.5);
  expect(frame.rgba.slice(0,4)).toEqual(new Uint8ClampedArray([224,224,224,255]));
  expect(frame.rgba.slice((64*768)*4,(64*768)*4+4)).toEqual(new Uint8ClampedArray([255,255,255,255]));
  const prompt=aiSilhouettePrompt(settings,[{id:"a",type:"continent",name:"Vast northern mainland",realm_id:"world",summary:"Deep bays"}],"A broken coast");
  expect(prompt).toContain("Vast northern mainland");expect(prompt).toContain("A broken coast");expect(prompt).toContain("Do not reproduce Earth");expect(prompt).toContain("No inland lakes, rivers, mountains");expect(prompt).toContain("non-polar major continents");
  expect(silhouetteImageSettingsSchema.safeParse({...settings,count:1,poles:{north:"land",south:"land"}}).success).toBe(true);
 });
 it("validates and traces the original generated image after decoding the native frame",()=>{
  const frame=originalFrame(),decoded=decodeAtlasMaskPng(encodeAtlasPng(frame.width,frame.height,frame.rgba));
  // Compare decoded bytes directly rather than recursively inspecting 1.5M array entries.
  expect(Buffer.from(decoded.rgba).equals(Buffer.from(frame.rgba))).toBe(true);
  const cropped=cropSilhouetteFrame(decoded.rgba,decoded.width,decoded.height);
  const result=traceOriginalSilhouette(cropped.rgba,cropped.width,cropped.height,poles,"balanced");
  expect(result.approved.rings).toHaveLength(2);expect(result.overlap).toBeGreaterThanOrEqual(.90);
  expect(result.approved.proceduralSeed).toBeUndefined();
 },15000); // Bounded full-frame PNG round-trip, tracing and Earth screening under concurrent CI load.
 it("rejects cropped-off pole content, unexpected projections and unsupported PNGs",()=>{
  const frame=originalFrame();
  for(let y=0;y<64;y++)for(let x=0;x<768;x++)frame.rgba.set([0,0,0,255],(y*768+x)*4);
  expect(()=>cropSilhouetteFrame(frame.rgba,frame.width,frame.height)).toThrow(/framing bands/);
  expect(()=>cropSilhouetteFrame(new Uint8ClampedArray(64*64*4),64,64)).toThrow(/projection/);
  expect(()=>decodeAtlasMaskPng(new Uint8Array(64))).toThrow(/PNG/);
 });
});

describe("provider framing recovery",()=>{
 function framed(w:number,h:number,top:number,bottom:number){
  const rgba=new Uint8ClampedArray(w*h*4),mapH=h-top-bottom;
  const mask=plannedLandMask({landmasses:rings,lakes:[]},w,mapH);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const v=y<top||y>=h-bottom?224:mask[(y-top)*w+x]?0:255;
   rgba.set([v,v,v,255],(y*w+x)*4);
  }
  return rgba;
 }
 it("removes a neutral strip left under a continuous southern continent in a 2:1 preview",()=>{
  const crop=cropSilhouetteFrame(framed(512,256,0,15),512,256);
  expect(crop.frameAdjusted).toBe(true);
  expect(crop.rgba.slice(-4)).toEqual(new Uint8ClampedArray([0,0,0,255]));
  const result=traceOriginalSilhouette(crop.rgba,crop.width,crop.height,poles,"balanced");
  expect(result.landmasses).toBe(2);
  expect(result.overlap).toBeGreaterThanOrEqual(.975);
 },15000);
 it("detects a displaced map inside the 3:2 generation frame",()=>{
  const crop=cropSilhouetteFrame(framed(768,512,48,76),768,512);
  expect(crop.frameAdjusted).toBe(true);
  expect(crop.rgba.slice(-4)).toEqual(new Uint8ClampedArray([0,0,0,255]));
  expect(traceOriginalSilhouette(crop.rgba,512,256,poles,"balanced").landmasses).toBe(2);
 },15000);
 it("does not treat genuine white polar ocean as neutral padding",()=>{
  const rgba=framed(512,256,0,15);
  rgba.fill(255,(256-15)*512*4);
  const crop=cropSilhouetteFrame(rgba,512,256);
  expect(crop.frameAdjusted).toBe(false);
  expect(crop.rgba.slice(-4)).toEqual(new Uint8ClampedArray([255,255,255,255]));
 });
});
