import { expect, it } from "vitest";
import { cleanLatitudes } from "@/lib/ek/climate";
import { cleanModel } from "@/lib/ek/elevation";
import {globeWeatherGrid,buildAtmosphere,atmosphereFrame,atmosphereAt} from "@/lib/ek/globe-weather";

it("changes rain to snow at a high summit on the same latitude", () => {
  const width = 21, height = 9;
  const land = new Uint8Array(width * height).fill(1);
  const config = { latitudes: cleanLatitudes({ north: 5, south: -5 }), spanKm: 2100 };
  const summit = (4 * width + 10) * 4;
  const flat = globeWeatherGrid(land, width, height, { ...config, elevation: null }, false);
  const elevation = cleanModel({ peaks: [{ x: 0.5, y: 0.5, m: 6300, r: 0.17, name: "Summit" }] });
  const mountain = globeWeatherGrid(land, width, height, { ...config, elevation }, false);
  expect(flat[summit + 1]).toBeGreaterThan(0);
  expect(flat[summit + 2]).toBe(0);
  expect(mountain[summit + 2]).toBeGreaterThan(0);
  expect(mountain[summit + 1]).toBe(0);
});

it("does not treat a full-width globe's longitude seam as a coastline", () => {
  const width = 24, height = 20;
  const land = new Uint8Array(width * height).fill(1);
  const config = { latitudes: cleanLatitudes({ north: 46, south: 44 }), spanKm: 720, elevation: null };
  const pixel = (10 * width) * 4;
  const flat = globeWeatherGrid(land, width, height, config, false);
  const wrapped = globeWeatherGrid(land, width, height, config, true);
  expect(flat[pixel]).toBeGreaterThan(wrapped[pixel]);
  expect(wrapped[pixel]).toBe(wrapped[pixel + 4 * 12]);
});

it("forms more clouds on the moist windward side of a ridge and reverses with the wind",()=>{
 const w=31,h=9,n=w*h,land=new Uint8Array(n).fill(1);
 const heights=new Float32Array(n),temperature=new Float32Array(n).fill(12),rain=new Float32Array(n).fill(1000);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x;
  if(x<5||x>25)land[i]=0;
  heights[i]=land[i]?Math.max(0,3000-500*Math.abs(x-15)):0;
 }
 const terrain={latitudes:cleanLatitudes({north:15,south:10,wind:"west"}),spanKm:3100,elevation:null,weatherSeed:42};
 const survey={heights,temperature,rain},west=buildAtmosphere(land,w,h,terrain,false,null,survey);
 const east=buildAtmosphere(land,w,h,{...terrain,latitudes:cleanLatitudes({...terrain.latitudes,wind:"east"})},false,null,survey);
 const left=4*w+12,right=4*w+18;
 expect(west.uplift[left]).toBeGreaterThan(west.uplift[right]);
 expect(west.potential[left]).toBeGreaterThan(west.potential[right]);
 expect(east.uplift[right]).toBeGreaterThan(east.uplift[left]);
 expect(east.potential[right]).toBeGreaterThan(east.potential[left]);
 const samples=Array.from({length:100},(_,i)=>atmosphereFrame(west,i*11)[left*4]);
 expect(Math.max(...samples)-Math.min(...samples)).toBeGreaterThan(80);
 expect(Math.min(...samples)).toBeLessThan(55);
 expect(atmosphereFrame(west,42)).toEqual(atmosphereFrame(west,42));
 expect(atmosphereFrame(west,42)).not.toEqual(atmosphereFrame(west,120));
 expect(heights[left]).toBe(1500);expect(rain[left]).toBe(1000);
});
it("limits snowfall to passing clouds and uses a selected orbital season",()=>{
 const w=20,h=10,n=w*h,land=new Uint8Array(n).fill(1),heights=new Float32Array(n).fill(800),temperature=new Float32Array(n).fill(0),rain=new Float32Array(n).fill(1800);
 const terrain={latitudes:cleanLatitudes({north:60,south:45}),spanKm:2000,elevation:null,seasonalClimate:{version:1 as const,axialTilt:23.44}};
 const survey={heights,temperature,rain},summer=buildAtmosphere(land,w,h,terrain,false,3,survey),winter=buildAtmosphere(land,w,h,terrain,false,9,survey);
 expect(winter.snow[4*w+8]).toBeGreaterThan(summer.snow[4*w+8]);
 const frame=atmosphereFrame(winter,25);
 for(let i=0;i<n;i++){if(frame[i*4]===0)expect(frame[i*4+2]).toBe(0);}
 expect(atmosphereAt(winter,frame,-.1,.5)).toEqual({cloud:0,rain:0,snow:0});
 const wrapped=buildAtmosphere(land,w,h,terrain,true,null,survey),wrappedFrame=atmosphereFrame(wrapped,25);
 expect(atmosphereAt(wrapped,wrappedFrame,-.025,.5)).toEqual(atmosphereAt(wrapped,wrappedFrame,.975,.5));
});
