// @vitest-environment node
import {describe,it,expect} from "vitest";
import {biomeBlendField,biomeColorWeight,biomeArtworkEdgeOverlay,biomeTransitionNoise} from "@/lib/ek/atlas-biome-blend";
import {makeWorldPlan,type WorldPlan} from "@/lib/ek/world-plan";
import {plannedLandMask} from "@/lib/ek/world-geography";
import {layeredRaster} from "@/lib/ek/atlas-layered-render";
import {finalAtlasImagePrompt} from "@/lib/ek/ai/atlas-layer-image.server";
import {DEFAULT_ATLAS_ENVIRONMENT} from "@/lib/ek/atlas-environment-style";
import {builtinStyle} from "@/lib/ek/map-styles";
import type {Pt} from "@/lib/ek/geometry";
const box=(x:number,y:number,w:number,h:number):Pt[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const id="lore:00000000-0000-4000-8000-000000000015",zone={kind:id,fantasy:true,pts:box(.1,.25,.4,.5),reason:"Purple forest"};
const plan:WorldPlan={...makeWorldPlan({lowlandM:100,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),landmasses:[box(.1,.1,.8,.8)],lakes:[{name:"Lake",pts:box(.45,.44,.10,.10)}],biomes:[zone],customBiomes:[{id,entryId:id.slice(5),name:"Purple forest",kind:"forest",fantasy:true,color:"#9c50c8",look:"Purple trees"}]};
const w=512,h=256,at=(x:number,y:number)=>Math.floor(y*h)*w+Math.floor(x*w),dry=plannedLandMask(plan,w,h);
describe("organic biome edges",()=>{
 it("keeps a vivid interior, feathers the artificial vertical edge, and never invents land or modifies lore",()=>{
  const before=JSON.stringify(plan),field=biomeBlendField(plan,dry,w,h,true);
  expect(biomeColorWeight(field,at(.499,.65))).toBeLessThan(.15);
  expect(biomeColorWeight(field,at(.490,.65))).toBeGreaterThan(.15);
  expect(biomeColorWeight(field,at(.44,.65))).toBe(1);
  expect(biomeColorWeight(field,at(.501,.65))).toBe(0);
  expect(biomeColorWeight(field,at(.105,.50))).toBe(1);
  expect(field.labels[at(.48,.49)]).toBe(0);
  const edge=at(.485,.65);
  expect(biomeColorWeight(field,edge,-1)).toBeGreaterThan(biomeColorWeight(field,edge,1));
  expect(biomeTransitionNoise(10,20,w,h,42)).toBe(biomeTransitionNoise(10,20,w,h,42));
  expect(JSON.stringify(plan)).toBe(before);
 });
 it("merges same-kind adjacent zones, wraps seam adjacency and retains tiny biome cores",()=>{
  const same={...plan,biomes:[{...zone,pts:box(.1,.25,.2,.5)},{...zone,pts:box(.3,.25,.2,.5)}]};
  expect(biomeColorWeight(biomeBlendField(same,dry,w,h,true),at(.30,.65))).toBe(1);
  const tiny={...plan,biomes:[{...zone,pts:box(.300,.6,.006,.012)}]},field=biomeBlendField(tiny,dry,w,h,true);
  let max=0;for(let i=0;i<field.labels.length;i++)if(field.labels[i])max=Math.max(max,biomeColorWeight(field,i));
  expect(max).toBeGreaterThan(.8);
  const seamLand=new Uint8Array(w*h).fill(1),seam={...plan,biomes:[{...zone,pts:box(0,.25,.2,.5)},{...zone,pts:box(.8,.25,.2,.5)}]};
  expect(biomeColorWeight(biomeBlendField(seam,seamLand,w,h,true),at(.001,.5))).toBe(1);
 });
 it("softens saved image chroma on both sides only near the internal boundary, not lakes, ocean, or cores",()=>{
  const source=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<dry.length;i++)source.set(!dry[i]?[28,88,155,255]:i%w<w/2?[150,70,190,255]:[202,158,72,255],4*i);
  const {rgba,changed}=biomeArtworkEdgeOverlay(plan,source,w,h);
  const alpha=(x:number,y:number)=>rgba[4*at(x,y)+3];
  expect(changed).toBeGreaterThan(0);
  expect(alpha(.499,.65)).toBeGreaterThan(180);
  expect(alpha(.501,.65)).toBeGreaterThan(180);
  expect(alpha(.30,.65)).toBe(0);
  expect(alpha(.65,.65)).toBe(0);
  expect(alpha(.48,.49)).toBe(0);
  expect(alpha(.05,.65)).toBe(0);
  const k=4*at(.499,.65);expect(rgba[k]).toBeGreaterThan(150);expect(rgba[k+2]).toBeLessThan(190);
  expect(source[k+2]).toBe(190);
 });
 it("uses softer materials in the locked renderer and registered AI prompt",()=>{
  const before=JSON.stringify(plan),base={...plan,biomes:[],customBiomes:undefined};
  const a=layeredRaster(plan,"builtin:painted",256,undefined,DEFAULT_ATLAS_ENVIRONMENT),b=layeredRaster(base,"builtin:painted",256,undefined,DEFAULT_ATLAS_ENVIRONMENT);
  expect(a.wet).toEqual(b.wet);expect(a.water).toEqual(b.water);
  const diff=(x:number,y:number)=>{const k=4*(Math.floor(y*128)*256+Math.floor(x*256));return Math.abs(a.land[k]-b.land[k])+Math.abs(a.land[k+1]-b.land[k+1])+Math.abs(a.land[k+2]-b.land[k+2]);};
  expect(diff(.499,.65)).toBeLessThan(diff(.40,.65)*.3);
  expect(diff(.51,.65)).toBe(0);
  const p=finalAtlasImagePrompt(builtinStyle("builtin:painted")!.rules,"",plan);
  expect(p).toContain("intermingled vegetation");expect(p).toContain("rectangular cutoffs");expect(p).toContain("Never substitute Earth");
  expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(3500);
  expect(JSON.stringify(plan)).toBe(before);
 },20000);
});
