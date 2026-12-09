// @vitest-environment node
import {describe,it,expect} from "vitest";
import {modelCirculation,pressureBelt,diagnosticWind,type CirculationGrid} from "@/lib/ek/atlas-circulation";
const make=(world=true):CirculationGrid=>({width:48,height:24,land:new Uint8Array(48*24),latitudes:{version:1,north:90,south:-90},world});
describe("Atlas circulation diagnostics",()=>{
 it("models the alternating pressure belts, opposite trade/westerly directions and seasonal shift",()=>{
  expect(pressureBelt(0)).toBeLessThan(pressureBelt(30));
  expect(pressureBelt(60)).toBeLessThan(pressureBelt(30));
  expect(pressureBelt(11,22)).toBeLessThan(pressureBelt(-11,22));
  expect(diagnosticWind(15).east).toBeLessThan(0);
  expect(diagnosticWind(45).east).toBeGreaterThan(0);
  expect(diagnosticWind(-15).south).toBeLessThan(0);
  expect(diagnosticWind(45,0,"east").east).toBe(-1);
 });
 it("has balanced ocean faces, zero flux across land, and longitude continuity",()=>{
  const g=make(),{width:w,height:h,land}=g;
  for(let y=4;y<20;y++)for(let x=10;x<19;x++)land[y*w+x]=1;
  const f=modelCirculation(g);
  let moving=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=y*w+x,j=y*w+(x+1)%w,k=y*w+(x+w-1)%w;
   if(land[i]||land[j])expect(f.eastFlux[i]).toBe(0);
   if(land[i]||y===h-1||land[i+w])expect(f.southFlux[i]).toBe(0);
   if(land[i]){expect(f.currentEast[i]).toBe(0);expect(f.oceanHeatAnomaly[i]).toBe(0);continue;}
   const net=f.eastFlux[i]-f.eastFlux[k]+f.southFlux[i]-(y?f.southFlux[i-w]:0);
   expect(Math.abs(net)).toBeLessThan(1e-6);
   moving+=Math.abs(f.eastFlux[i])+Math.abs(f.southFlux[i]);
  }
  expect(moving).toBeGreaterThan(1);
  const open=modelCirculation(make());
  for(let y=0;y<h;y++)expect(open.eastFlux[y*w+w-1]).toBeCloseTo(open.eastFlux[y*w],7);
  const bounded=modelCirculation(make(false));for(let y=0;y<h;y++)expect(bounded.eastFlux[y*w+w-1]).toBe(0);
 });
 it("produces finite heat transport in an ocean basin, but cannot transport it into a fully enclosed one-cell lake",()=>{
  const g=make(),w=g.width;
  for(let y=2;y<22;y++)for(let x=2;x<10;x++)g.land[y*w+x]=1;
  // An isolated water cell inside the continent has no ocean face flux.
  const isolated=12*w+6;g.land[isolated]=0;
  const f=modelCirculation(g,3,30);
  expect(f.oceanHeatAnomaly[isolated]).toBe(0);
  expect(f.currentEast[isolated]).toBe(0);
  expect(f.currentSouth[isolated]).toBe(0);
  expect(Array.from(f.oceanHeatAnomaly).every(Number.isFinite)).toBe(true);
  expect(Array.from(f.oceanHeatAnomaly).some(v=>Math.abs(v)>.001)).toBe(true);
  expect(modelCirculation(g,9,30).pressure).not.toEqual(f.pressure);
  expect(modelCirculation(g,0,0).pressure).toEqual(modelCirculation(g,6,0).pressure);
  expect(()=>modelCirculation(g,12)).toThrow();
  g.land.fill(1);expect(Array.from(modelCirculation(g).eastFlux).every(v=>v===0)).toBe(true);
 });
});
