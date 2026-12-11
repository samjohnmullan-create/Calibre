// @vitest-environment node
import {describe,it,expect} from "vitest";
import {DEFAULT_ATLAS_ENVIRONMENT as rich,atlasEnvironmentStyleSchema,environmentalLandColor,environmentalWaterColor,visualCoastDistances,atlasEnvironmentPrompt} from "@/lib/ek/atlas-environment-style";
import {layeredRaster} from "@/lib/ek/atlas-layered-render";
import {artworkFinishWeights,artworkDetailLuminance,applyArtworkDetailStrip} from "@/lib/ek/atlas-artwork-finish";
import {coastalMaterialFields,coastalMaterialColor,SHORE_NONE,SHORE_SAND,SHORE_ROCK,SHORE_ESTUARY} from "@/lib/ek/atlas-coastal-materials";
import {makeWorldPlan,type WorldPlan} from "@/lib/ek/world-plan";
import {plannedLandMask} from "@/lib/ek/world-geography";
import {builtinStyle} from "@/lib/ek/map-styles";
import {atlasFinalEditRaster,finalAtlasImagePrompt} from "@/lib/ek/ai/atlas-layer-image.server";
import {atlasFinalArtworkSchema} from "@/lib/ek/atlas-final-artwork";
import type {Pt} from "@/lib/ek/geometry";
const box=(x:number,y:number,w:number,h:number):Pt[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const plan:WorldPlan={
 ...makeWorldPlan({lowlandM:100,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),
 landmasses:[box(.12,.12,.58,.72),box(.85,.48,.01,.02)],
 lakes:[{name:"Lake",pts:box(.4,.52,.02,.025)}],
 rivers:[{name:"River",pts:[[.45,.42],[.48,.44],[.50,.49]]}],
 biomes:[{kind:"desert",fantasy:false,pts:box(.18,.29,.25,.12),reason:"Dry interior"},{kind:"tropical-forest",fantasy:false,pts:box(.18,.44,.19,.13),reason:"Wet tropics"}],
 polarSettings:{north:"ice",south:"ocean"},
 coastlineSeed:827,
};
describe("Atlas environmental art direction",()=>{
 it("varies desert colours only within desert biomes and makes tropical forests richer",()=>{
  const base:[number,number,number]=[217,187,126];
  const sand=environmentalLandColor("desert",base,-.95,130,rich),red=environmentalLandColor("desert",base,.9,130,rich);
  expect(red[0]-red[1]).toBeGreaterThan(sand[0]-sand[1]);
  const neutral=environmentalLandColor("desert",base,.9,130,{...rich,aridTerrain:"neutral"});
  expect(red[0]-red[1]).toBeGreaterThan(neutral[0]-neutral[1]);
  expect(environmentalLandColor("grassland",base,.9,800,rich)).toEqual(environmentalLandColor("grassland",base,.9,800,{...rich,aridTerrain:"red"}));
  expect(environmentalLandColor("tropical-forest",[31,107,58],0,2400,rich)[1]).toBeGreaterThan(environmentalLandColor("tropical-forest",[31,107,58],0,2400,{...rich,tropicalRichness:"low"})[1]);
  expect(environmentalLandColor("author-defined",[120,40,180],0,900,rich)).toEqual([120,40,180]);
 });
 it("distinguishes warm and cold shelves, deep ocean, and uniform water",()=>{
  const warm=environmentalWaterColor(35,0,0,rich),cold=environmentalWaterColor(35,70,0,rich),deep=environmentalWaterColor(4500,0,0,rich);
  expect(warm[1]).toBeGreaterThan(cold[1]);expect(warm[1]).toBeGreaterThan(deep[1]+80);
  const off={...rich,coastalWater:"off" as const};
  expect(environmentalWaterColor(0,0,0,off)).toEqual(environmentalWaterColor(4500,70,0,off));
  const mask=Uint8Array.from([1,0,0,0,0,0,0,0]);
  expect(visualCoastDistances(mask,4,2)[3]).toBe(1);
 });
 it("keeps every land and lake pixel identical under contrasting art settings",()=>{
  const before=JSON.stringify(plan);
  const a=layeredRaster(plan,"builtin:painted",256,undefined,rich);
  const b=layeredRaster(plan,"builtin:painted",256,undefined,{...rich,aridTerrain:"neutral",coastalWater:"off",tropicalRichness:"low"});
  expect(a.mainland).toEqual(b.mainland);expect(a.wet).toEqual(b.wet);
  expect(a.mainland).toEqual(plannedLandMask({...plan,lakes:[]},256,128));
  expect(a.wet).toEqual(plannedLandMask(plan,256,128));
  const pixel=(r:Uint8ClampedArray,x:number,y:number)=>Array.from(r.slice((Math.floor(y*128)*256+Math.floor(x*256))*4,(Math.floor(y*128)*256+Math.floor(x*256))*4+4));
  expect(pixel(a.land,.29,.49)[1]).toBeGreaterThan(pixel(a.land,.29,.49)[0]);
  expect(pixel(a.water,.115,.5)[1]).toBeGreaterThan(pixel(a.water,.02,.5)[1]);
  expect(pixel(a.water,.115,.5)).not.toEqual(pixel(b.water,.115,.5));
  expect(JSON.stringify(plan)).toBe(before);
 },20000);
 it("keeps the actual registered guide and final prompt environmentally specific",()=>{
  const guide=atlasFinalEditRaster(plan,rich);
  expect(guide.width).toBe(1024);expect(guide.height).toBe(512);
  const p=finalAtlasImagePrompt(builtinStyle("builtin:painted")!.rules,"Use warm copper tones in existing deserts.",plan,rich);
  expect(p).toContain("iron-red sand");expect(p).toContain("turquoise");expect(p).toMatch(/preserve/i);
  expect(p).toContain("palette anchors");expect(p).not.toContain("MUST use this palette:");
  expect(p).toContain("Styling only, never new geography");
  expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(3500);
  expect(atlasEnvironmentPrompt({...rich,aridTerrain:"neutral"})).not.toContain("iron-red");
  expect(atlasEnvironmentStyleSchema.safeParse({...rich,coastalWater:"invalid"}).success).toBe(false);
  expect(atlasFinalArtworkSchema.parse({id:"00000000-0000-4000-8000-000000000001",artist:"gpt",width:3840,height:1920,mime:"image/webp",bytes:1234,environment:rich}).environment).toEqual(rich);
 },30000);
});

describe("Atlas beach and coastal material rendering",()=>{
 const lowShore={base:[35,115,50] as [number,number,number],distance:1,width:1024,altitude:60,relief:45,temperature:26,rain:1900,biome:"tropical-forest",variation:.2,mouth:0,settings:rich};
 it("uses distinct pale tropical sand, warm dry sand, cliffs and wet river mouths",()=>{
  const beach=coastalMaterialColor(lowShore);
  expect(beach.material).toBe(SHORE_SAND);expect(beach.color[0]).toBeGreaterThan(220);expect(beach.color[1]).toBeGreaterThan(205);
  const red=coastalMaterialColor({...lowShore,biome:"desert",rain:150,settings:{...rich,aridTerrain:"red"}});
  expect(red.material).toBe(SHORE_SAND);expect(red.color[0]-red.color[1]).toBeGreaterThan(beach.color[0]-beach.color[1]+25);
  expect(coastalMaterialColor({...lowShore,altitude:950}).material).toBe(SHORE_ROCK);
  expect(coastalMaterialColor({...lowShore,relief:600}).material).toBe(SHORE_ROCK);
  expect(coastalMaterialColor({...lowShore,mouth:.9}).material).toBe(SHORE_ESTUARY);
  for(const input of [{distance:0},{distance:15},{temperature:-5},{protectedBiome:true},{settings:{...rich,coastalMaterials:"off" as const}}]){
   expect(coastalMaterialColor({...lowShore,...input}).material).toBe(SHORE_NONE);
  }
  expect(coastalMaterialColor({...lowShore,settings:{...rich,coastalMaterials:"natural"}}).strength).toBeLessThan(beach.strength);
 });
 it("distinguishes ocean shores from inland lakes and locates existing coastal river endpoints",()=>{
  const w=256,h=128,mainland=plannedLandMask({...plan,lakes:[]},w,h);
  const {inland,mouths}=coastalMaterialFields({rivers:[{name:"Coastal river",pts:[[.25,.5],[.121,.5]]},{name:"Lake river",pts:[[.35,.53],[.405,.53]]}]},mainland,w,h);
  const pixel=(x:number,y:number)=>Math.floor(y*h)*w+Math.floor(x*w);
  // At this raster resolution .121 falls in the adjacent sea pixel;
  // the first dry pixel has its centre at 31.5/256. An outlet on
  // the sea side must still colour the neighbouring coastal land.
  expect(inland[pixel(.121,.5)]).toBe(0);
  expect(mouths[pixel(.121,.5)]).toBe(0);
  const firstDry=64*w+31;
  expect(mainland[firstDry]).toBe(1);
  expect(inland[firstDry]).toBe(1);
  expect(mouths[firstDry]).toBeGreaterThan(0);
  expect(inland[pixel(.405,.53)]).toBeGreaterThan(5);
  expect(mouths[pixel(.405,.53)]).toBe(0);
  const seam=Uint8Array.from([1,1,0,0,0,0,0,1]);
  expect(visualCoastDistances(seam,8,1,0)[0]).toBe(2);
 });
 it("adds readable beaches solely on existing dry coastal land and leaves every ocean pixel and geographic mask unchanged",()=>{
  const world={...plan,biomes:[...plan.biomes,{kind:"tropical-forest",fantasy:false,pts:box(.12,.44,.08,.10),reason:"Tropical shore"}]};
  const before=JSON.stringify(world),a=layeredRaster(world,"builtin:painted",512,undefined,rich),b=layeredRaster(world,"builtin:painted",512,undefined,{...rich,coastalMaterials:"off"});
  expect(a.mainland).toEqual(b.mainland);expect(a.wet).toEqual(b.wet);expect(Buffer.from(a.water)).toEqual(Buffer.from(b.water));
  let sandy=0,bright=0;
  for(let i=0;i<a.wet.length;i++){
   const k=i*4;
   if(a.shoreMaterials?.[i]){
    if(!a.mainland[i]||!a.wet[i])throw Error("Coastal material painted on water");
    if(a.shoreMaterials[i]===SHORE_SAND){sandy++;if(a.land[k]>215&&a.land[k+1]>185)bright++;}
   }else if(a.land[k]!==b.land[k]||a.land[k+1]!==b.land[k+1]||a.land[k+2]!==b.land[k+2])throw Error("Beach style modified an unrelated inland pixel");
  }
  expect(sandy).toBeGreaterThan(30);expect(bright).toBeGreaterThan(10);expect(JSON.stringify(world)).toBe(before);
 },20000);
 it("uses beach-aware final prompting and retains old saved appearance metadata",()=>{
  const old={...rich};delete old.coastalMaterials;
  expect(atlasEnvironmentStyleSchema.parse(old)).toEqual(old);
  expect(atlasEnvironmentPrompt(old)).toContain("tropical");
  expect(atlasEnvironmentPrompt(rich)).toContain("beaches ON LAND");
  expect(atlasEnvironmentPrompt({...rich,coastalMaterials:"off"})).toContain("No added beach accents");
  const p=finalAtlasImagePrompt(builtinStyle("builtin:painted")!.rules,"",plan,rich);
  expect(p).toContain("beaches ON LAND");expect(p).toContain("No continuous halo or new land");
  expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(3500);
 });
});

describe("free final artwork coastal finishing",()=>{
 it("protects shore bands, lakes, polar water and mismatched geography from original image texture",()=>{
  const w=128,h=64,mainland=new Uint8Array(w*h),wet=new Uint8Array(w*h),shoreMaterials=new Uint8Array(w*h),pixels=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=y*w+x,land=x>=20&&x<85&&y>=10&&y<54;
   const lake=x>=48&&x<52&&y>=30&&y<34;
   mainland[i]=Number(land);wet[i]=Number(land&&!lake);
   if(x===20&&land)shoreMaterials[i]=SHORE_SAND;
   // Deliberately invented AI island and misplaced water rectangle.
   const observed=(land&&!lake&&!(x>=63&&x<68&&y>=28&&y<33))||(x>=100&&x<112&&y>=26&&y<40);
   pixels.set(observed?[92,143,61,255]:[22,81,145,255],i*4);
  }
  const weights=artworkFinishWeights({width:w,height:h,mainland,wet,shoreMaterials},pixels,{north:"ice",south:"ocean"});
  const at=(x:number,y:number)=>weights[y*w+x];
  expect(at(20,24)).toBe(0);expect(at(19,24)).toBe(0);
  expect(at(49,31)).toBe(0);expect(at(65,30)).toBe(0);
  expect(at(104,32)).toBe(0);expect(at(30,1)).toBe(0);
  expect(at(35,22)).toBeGreaterThan(0);expect(at(94,16)).toBeGreaterThan(0);
 });
 it("changes compatible native luminance but leaves protected pixels byte-identical and cannot copy AI hues",()=>{
  const base=new Uint8ClampedArray([210,190,140,255,60,120,45,255,24,80,140,255,24,80,140,255]);
  const original=base.slice(),source=new Uint8ClampedArray([5,100,255,255,235,235,235,255,255,0,0,255,10,20,30,0]);
  const low=artworkDetailLuminance(new Uint8ClampedArray([80,80,80,255]));
  applyArtworkDetailStrip(base,source,4,1,0,Uint8Array.from([0,255,255,255]),4,1,low,1,1);
  expect(Array.from(base.slice(0,4))).toEqual(Array.from(original.slice(0,4)));
  expect(base[5]).toBeGreaterThan(original[5]);expect(base[5]).toBeGreaterThan(base[4]);expect(base[4]).toBeGreaterThan(base[6]);
  expect(base[10]).toBeGreaterThan(base[9]);expect(base[9]).toBeGreaterThan(base[8]);
  expect(Array.from(base.slice(12,16))).toEqual(Array.from(original.slice(12,16)));
 });
 it("keeps an actual visible sandy guide even when reusing legacy artwork settings",()=>{
  const legacy={...rich};delete legacy.coastalMaterials;
  const world={...plan,biomes:[...plan.biomes,{kind:"tropical-forest",fantasy:false,pts:box(.12,.44,.08,.10),reason:"Tropical shore"}]};
  const before=JSON.stringify(world),guide=atlasFinalEditRaster(world,legacy);
  expect(guide.coastalSummary.sandPixels).toBeGreaterThan(100);
  expect(JSON.stringify(world)).toBe(before);
 },30000);
});
