// @vitest-environment node
import {describe,it,expect} from "vitest";
import {buildSeasonalWaterCycle,snowWaterStep,worldCellAreaKm2,SNOW_STORAGE_LIMIT} from "@/lib/ek/atlas-seasonal-water";
import {seasonalClimate,SEASON_PHASES} from "@/lib/ek/atlas-seasonal-climate";
import type {PlanningGrid} from "@/lib/ek/geography-planning";
function fixture(){
 const width=32,height=16,n=width*height,land=new Uint8Array(n),heightM=new Float32Array(n),temperature=new Float32Array(n),rain=new Float32Array(n);
 for(let y=2;y<14;y++)for(let x=8;x<24;x++){const i=y*width+x;land[i]=1;heightM[i]=1000-Math.abs(x-16)*90;temperature[i]=5;rain[i]=1200;}
 const permanent=Uint8Array.from(land);land[5*width+12]=0;
 const grid:PlanningGrid={width,height,land,heightM,temperature,rain,latitudes:{version:1,north:90,south:-90},spanKm:40000,world:true};
 return {grid,permanent};
}
describe("seasonal water and ice",()=>{
 it("stores snow, releases melt and accounts for capped storage",()=>{
  expect(snowWaterStep(100,40,50,-5)).toEqual({storage:140,melt:0,exported:0,liquid:10});
  expect(snowWaterStep(100,0,20,2)).toEqual({storage:0,melt:100,exported:0,liquid:120});
  expect(snowWaterStep(SNOW_STORAGE_LIMIT,100,100,-10)).toEqual({storage:SNOW_STORAGE_LIMIT,melt:0,exported:100,liquid:0});
 });
 it("balances seasonal snow input and output and preserves all geography",()=>{
  const {grid,permanent}=fixture(),before=Uint8Array.from(grid.land),original=Float32Array.from(grid.temperature),cycle=buildSeasonalWaterCycle(grid,permanent,35);
  expect(cycle.steps).toHaveLength(SEASON_PHASES);
  expect(grid.land).toEqual(before);expect(grid.temperature).toEqual(original);
  let previous=cycle.startingSnowpack;
  for(let m=0;m<SEASON_PHASES;m++){
   const climate=seasonalClimate(grid,m,35),s=cycle.steps[m];
   for(let i=0;i<grid.land.length;i++){
    if(grid.land[i]){
     expect(Math.abs(previous[i]+climate.precipitation[i]-s.snowpack[i]-s.snowExport[i]-s.liquidInput[i])).toBeLessThan(.001);
     expect(s.snowpack[i]).toBeGreaterThanOrEqual(0);
     expect(s.snowpack[i]).toBeLessThanOrEqual(SNOW_STORAGE_LIMIT);
     expect(s.seaIce[i]).toBe(0);
     if(cycle.downstream[i]>=0)expect(s.catchmentInput[cycle.downstream[i]]+1e-6).toBeGreaterThanOrEqual(s.catchmentInput[i]);
    }else{expect(s.liquidInput[i]).toBe(0);if(permanent[i])expect(s.seaIce[i]).toBe(0);}
    expect(s.seaIce[i]).toBeGreaterThanOrEqual(0);expect(s.seaIce[i]).toBeLessThanOrEqual(1);
   }
   previous=s.snowpack;
  }
  expect(cycle.steps[3].seaIce).not.toEqual(cycle.steps[9].seaIce);
  expect(cycle.steps.some(s=>s.snowpack.some(v=>v>0))).toBe(true);
  expect(cycle.steps.some(s=>s.snowmelt.some(v=>v>0))).toBe(true);
 });
 it("accounts for spherical cell areas and normalizes relative catchment input",()=>{
  const {grid,permanent}=fixture(),cycle=buildSeasonalWaterCycle(grid,permanent);
  const radius=grid.spanKm/(2*Math.PI);
  const area=Array.from({length:grid.height},(_,y)=>worldCellAreaKm2(grid,y)*grid.width).reduce((a,b)=>a+b,0);
  expect(area/(4*Math.PI*radius**2)).toBeCloseTo(1,10);
  for(let i=0;i<grid.land.length;i++)if(cycle.meanCatchmentInput[i]>0)expect(cycle.steps.reduce((sum,s)=>sum+s.flowRatio[i],0)/SEASON_PHASES).toBeCloseTo(1,6);
  expect(()=>buildSeasonalWaterCycle({...grid,world:false},permanent)).toThrow();
 });
});
