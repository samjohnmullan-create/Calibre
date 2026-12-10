// @vitest-environment node
import {describe,it,expect} from "vitest";
import {artworkCoastlineMask,traceArtworkCoastline} from "@/lib/ek/atlas-artwork-coastline";
const w=128,h=64;
const image=()=>{
 const rgba=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const mainland=x>=24&&x<90&&y>=14&&y<44;
  const lake=x>=40&&x<50&&y>=22&&y<29;
  const land=mainland&&!lake;
  rgba.set(land?[125,130,65,255]:[30,110,165,255],(y*w+x)*4);
 }
 return rgba;
};
describe("artwork-led coastline detection",()=>{
 it("classifies land independently of a previous plan and separates inland water for hydrology",()=>{
  const rgba=image(),original=rgba.slice();
  const {mask,inlandWaterPixels}=artworkCoastlineMask(rgba,w,h,{north:"ocean",south:"ocean"});
  expect(mask[16*w+30]).toBe(1);
  expect(mask[25*w+45]).toBe(1);
  expect(mask[5*w+5]).toBe(0);
  expect(inlandWaterPixels).toBe(70);
  expect(rgba).toEqual(original);
 });
 it("traces a reviewed candidate without rotating the image",()=>{
  const trace=traceArtworkCoastline(image(),w,h,{north:"ocean",south:"ocean"});
  expect(trace.approved.rings).toHaveLength(1);
  expect(trace.overlap).toBeGreaterThanOrEqual(.975);
  expect(trace.inlandWaterPixels).toBe(70);
 });
 it("rejects a non-world projection",()=>{
  expect(()=>artworkCoastlineMask(image(),64,128,{north:"ocean",south:"ocean"})).toThrow(/2:1/);
 });
});
