// @vitest-environment node
import {describe,it,expect} from "vitest";
import {DEFAULT_ATLAS_ENVIRONMENT as rich,atlasEnvironmentStyleSchema,environmentalLandColor,environmentalWaterColor,visualCoastDistances,atlasEnvironmentPrompt} from "@/lib/ek/atlas-environment-style";
import {layeredRaster} from "@/lib/ek/atlas-layered-render";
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
  expect(p).toContain("iron-red sand");expect(p).toContain("turquoise");expect(p).toContain("preserve");
  expect(p).toContain("palette anchors");expect(p).not.toContain("MUST use this palette:");
  expect(p).toContain("Styling only, never new geography");
  expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(3500);
  expect(atlasEnvironmentPrompt({...rich,aridTerrain:"neutral"})).not.toContain("iron-red");
  expect(atlasEnvironmentStyleSchema.safeParse({...rich,coastalWater:"invalid"}).success).toBe(false);
  expect(atlasFinalArtworkSchema.parse({id:"00000000-0000-4000-8000-000000000001",artist:"gpt",width:3840,height:1920,mime:"image/webp",bytes:1234,environment:rich}).environment).toEqual(rich);
 },30000);
});
