// @vitest-environment node
import {describe,it,expect} from "vitest";
import {encode} from "jpeg-js";
import {encodeAtlasPng} from "@/lib/ek/ai/atlas-geography-png.server";
import {assertFinalArtworkAlignment} from "@/lib/ek/ai/atlas-final-artwork-review.server";
import {makeWorldPlan,type WorldPlan} from "@/lib/ek/world-plan";
import {plannedLandMask} from "@/lib/ek/world-geography";
import {earthLandMask,EARTH_W,EARTH_H} from "@/lib/ek/atlas-earth-screen";
const plan:WorldPlan={...makeWorldPlan({lowlandM:100,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),landmasses:[[[.1,.22],[.42,.22],[.42,.75],[.1,.75]]]};
const w=256,h=128;
function pixels(mask:Uint8Array){
 const rgba=new Uint8ClampedArray(w*h*4);
 for(let i=0;i<mask.length;i++)rgba.set(mask[i]?[121,145,74,255]:[27,76,132,255],i*4);
 return rgba;
}
describe("native Atlas artwork pre-settlement check",()=>{
 it("accepts a matching JPEG or PNG without altering the world plan",()=>{
  const before=JSON.stringify(plan),rgba=pixels(plannedLandMask(plan,w,h));
  expect(()=>assertFinalArtworkAlignment(encode({width:w,height:h,data:rgba},95).data,"jpg",plan)).not.toThrow();
  expect(()=>assertFinalArtworkAlignment(encodeAtlasPng(w,h,rgba),"png",plan)).not.toThrow();
  expect(JSON.stringify(plan)).toBe(before);
 });
 it("rejects misplaced continents and Earth JPEGs before storage",()=>{
  const wrong=pixels(plannedLandMask({...plan,landmasses:[[[.60,.22],[.92,.22],[.92,.75],[.60,.75]]]},w,h));
  expect(()=>assertFinalArtworkAlignment(encode({width:w,height:h,data:wrong},95).data,"jpg",plan)).toThrow(/Artwork rejected/);
  const earth=earthLandMask(),rgba=pixels(Uint8Array.from({length:w*h},(_,i)=>earth[Math.floor(Math.floor(i/w)*EARTH_H/h)*EARTH_W+Math.floor((i%w)*EARTH_W/w)]));
  expect(()=>assertFinalArtworkAlignment(encode({width:w,height:h,data:rgba},95).data,"jpg",plan)).toThrow(/Artwork rejected/);
  expect(()=>assertFinalArtworkAlignment(new Uint8Array([255,216,255,217]),"jpg",plan)).toThrow(/could not be decoded/);
 });
});
