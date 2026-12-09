// @vitest-environment node
import {describe,it,expect} from "vitest";
import {globeSurfacePixels,seasonalGlobeField,sampleSeasonalGlobe,sampleGlobeSurvey,type GlobeSurvey} from "@/lib/ek/globe-survey";
describe("seasonal globe",()=>{
 it("renders seasonal climate without mutating annual fields or annual biomes",()=>{
  const n=24,g:GlobeSurvey={width:6,height:4,land:new Uint8Array(n).fill(1),heights:new Float32Array(n),temperature:new Float32Array(n).fill(8),rain:new Float32Array(n).fill(1200),latitudes:{version:1,north:90,south:-90},hasElevation:true};
  g.land[0]=0;
  const summer=seasonalGlobeField(g,40000,true,4,30),winter=seasonalGlobeField(g,40000,true,10,30);
  const p:[number,number]=[.3,.15];
  expect(sampleSeasonalGlobe(g,summer,p)!.temperature).toBeGreaterThan(sampleSeasonalGlobe(g,winter,p)!.temperature);
  expect(sampleSeasonalGlobe(g,summer,[.01,.01])).toBeNull();
  expect(sampleGlobeSurvey(g,p)?.temperature).toBe(8);
  expect(globeSurfacePixels(g,"temperature",summer)).not.toEqual(globeSurfacePixels(g,"temperature",winter));
  expect(globeSurfacePixels(g,"biomes",summer)).toEqual(globeSurfacePixels(g,"biomes"));
  expect(globeSurfacePixels(g,"temperature").slice(0,4)).toEqual(new Uint8Array(4));
  expect(Array.from(g.rain).every(v=>v===1200)).toBe(true);
 });
});
