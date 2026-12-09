// @vitest-environment node
import {describe,it,expect} from "vitest";
import {dailyInsolation,solarDeclination,seasonalClimate,waterDistanceCells,SEASON_PHASES} from "@/lib/ek/atlas-seasonal-climate";
import type {PlanningGrid} from "@/lib/ek/geography-planning";
function grid(world=true):PlanningGrid{
 const width=8,height=6,n=width*height;
 const land=new Uint8Array(n).fill(1);
 for(let y=0;y<height;y++)land[y*width]=0;
 return {width,height,land,heightM:new Float32Array(n),temperature:new Float32Array(n).fill(8),rain:new Float32Array(n).fill(1200),latitudes:{version:1,north:90,south:-90},spanKm:40000,world};
}
describe("seasonal Atlas climate preview",()=>{
 it("handles polar night and opposite hemispheres",()=>{
  expect(dailyInsolation(90,-23.44)).toBe(0);
  expect(dailyInsolation(90,23.44)).toBeGreaterThan(.39);
  expect(solarDeclination(3,23.44)).toBeCloseTo(23.44);
  const g=grid(),north=9,south=33;
  const summer=seasonalClimate(g,4),winter=seasonalClimate(g,10);
  expect(summer.temperature[north]).toBeGreaterThan(winter.temperature[north]);
  expect(summer.temperature[south]).toBeLessThan(winter.temperature[south]);
 });
 it("conserves annual averages and rainfall while leaving source data and water unchanged",()=>{
  const g=grid(),before=Array.from(g.temperature),rain=Array.from(g.rain);
  const months=Array.from({length:SEASON_PHASES},(_,m)=>seasonalClimate(g,m));
  for(let i=0;i<g.land.length;i++){
   expect(months.reduce((s,m)=>s+m.temperature[i],0)/SEASON_PHASES).toBeCloseTo(g.land[i]?8:0,4);
   expect(months.reduce((s,m)=>s+m.precipitation[i],0)).toBeCloseTo(g.land[i]?1200:0,3);
   for(const m of months){expect(m.snowWaterEquivalent[i]).toBeGreaterThanOrEqual(0);expect(m.snowWaterEquivalent[i]).toBeLessThanOrEqual(m.precipitation[i]+1e-5);}
  }
  expect(Array.from(g.temperature)).toEqual(before);expect(Array.from(g.rain)).toEqual(rain);
 });
 it("moderates coastal temperatures, wraps longitude and avoids seasons at zero tilt",()=>{
  const g=grid(),d=waterDistanceCells(g);
  expect(d[7]).toBe(1);expect(waterDistanceCells(grid(false))[7]).toBe(7);
  const summer=seasonalClimate(g,4),winter=seasonalClimate(g,10);
  expect(summer.temperature[12]-winter.temperature[12]).toBeGreaterThan(summer.temperature[9]-winter.temperature[9]);
  const flat=seasonalClimate(g,4,0);
  expect(flat.temperature[9]).toBeCloseTo(8);expect(flat.precipitation[9]).toBeCloseTo(100);
 });
 it("handles completely land or water grids, rejects invalid settings",()=>{
  const g=grid();g.land.fill(1);expect(Number.isFinite(seasonalClimate(g,4).temperature[2])).toBe(true);
  g.land.fill(0);expect(Array.from(seasonalClimate(g,0).precipitation).every(v=>v===0)).toBe(true);
  expect(()=>seasonalClimate(g,12)).toThrow();expect(()=>seasonalClimate(g,0,NaN)).toThrow();expect(()=>seasonalClimate(g,0,46)).toThrow();
 });
});
