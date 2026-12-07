import {describe,it,expect} from "vitest";
import {prepareWorldTerrain,detailedElevation,terrainDetailSchema} from "@/lib/ek/terrain-detail";
import {cleanModel,heightAt,heightfield,resampleElevation} from "@/lib/ek/elevation";
import {makeWorldPlan,worldPlanInputSchema,type WorldPlanDraft} from "@/lib/ek/world-plan";
import {physicalGrid,completePhysicalPlan} from "@/lib/ek/world-geography";
import {drainageModel} from "@/lib/ek/geography-planning";
const draft:WorldPlanDraft={lowlandM:100,peaks:[{x:.5,y:.5,m:4000,r:.12,name:"Summit"}],ridges:[{pts:[{x:.35,y:.35},{x:.65,y:.35}],m:2800,w:.035}],plateaus:[{pts:[{x:.2,y:.7},{x:.3,y:.7},{x:.3,y:.8},{x:.2,y:.8}],m:800}],rivers:[{name:"River",pts:[{x:.5,y:.5},{x:.55,y:.65},{x:.8,y:.8}]}],lakes:[{name:"Lake",pts:[{x:.35,y:.65},{x:.4,y:.65},{x:.4,y:.7},{x:.35,y:.7}]}],biomes:[],notes:""};
const ring=[{x:.1,y:.1},{x:.9,y:.1},{x:.9,y:.9},{x:.1,y:.9}];
const make=()=>makeWorldPlan({...draft,landmasses:[ring]}, {},4000);
describe("canonical terrain detail",()=>{
 it("preserves existing anchor heights, water corridors and flat lowland",()=>{
  const base=make(),next=prepareWorldTerrain(base,"natural",123,1,false);
  expect(next.elevation.detail).toBeDefined();
  for(const [x,y] of [[.5,.5],[.45,.35],[.25,.75],[.525,.575],[.55,.65],[.375,.675],[0,0]])expect(heightAt(next.elevation,x,y,1)).toBeCloseTo(heightAt(base.elevation,x,y,1),8);
  expect(next.rivers).toEqual(base.rivers);expect(next.lakes).toEqual(base.lakes);expect(next.landmasses).toEqual(base.landmasses);
 });
 it("adds repeatable valley relief without exceeding original peaks or lowering flat lowlands",()=>{
  const base=make(),natural=prepareWorldTerrain(base,"natural",123,1,false),rugged=prepareWorldTerrain(base,"rugged",123,1,false),other=prepareWorldTerrain(base,"natural",456,1,false);
  const samples=Array.from({length:100},(_,i)=>[.31+(i%10)*.015,.39+Math.floor(i/10)*.018]);
  const a=samples.map(([x,y])=>heightAt(natural.elevation,x,y)),b=samples.map(([x,y])=>heightAt(base.elevation,x,y));
  expect(a.some((v,i)=>v<b[i]-1)).toBe(true);
  expect(a.every((v,i)=>v<=b[i]+1e-8&&v>=100)).toBe(true);
  expect(samples.some(([x,y],i)=>heightAt(other.elevation,x,y)!==a[i])).toBe(true);
  expect(samples.every(([x,y],i)=>heightAt(rugged.elevation,x,y)<=a[i]+1e-8)).toBe(true);
  expect(prepareWorldTerrain(base,"natural",123,1,false)).toEqual(natural);
  expect(prepareWorldTerrain(base,"smooth",123,1,false)).toBe(base);
 });
 it("preserves detail in both accepted plan JSON and cleaned elevation files",()=>{
  const next=prepareWorldTerrain(make(),"rugged",123,2,true);
  expect(worldPlanInputSchema.parse(JSON.parse(JSON.stringify(next)))).toEqual(next);
  expect(cleanModel(JSON.parse(JSON.stringify(next.elevation)))).toEqual(next.elevation);
  expect(terrainDetailSchema.safeParse({...next.elevation.detail,seed:-1}).success).toBe(false);
  expect(prepareWorldTerrain({...make(),sourceImagePath:"saved"}, "natural",123,1,false).elevation.detail).toBeUndefined();
  // Child resampling has a different frame; don't accidentally reapply the parent's noise coordinates.
  expect(resampleElevation(next.elevation,[.5,0,.25,0,.5,.25])?.detail).toBeUndefined();
 });
 it("uses the same elevation recipe in the physical grid and preserves the drainage grid size",()=>{
  const next=prepareWorldTerrain(make(),"natural",123,2,true),grid=physicalGrid(next,2,true);
  expect(grid.width).toBe(128);expect(grid.height).toBe(64);
  expect(grid.heightM).toEqual(heightfield(next.elevation,grid.land,grid.width,grid.height,2));
  expect(heightAt(next.elevation,.4,.4,1.99)).toBe(heightAt(next.elevation,.4,.4,2));
  expect(physicalGrid(next,2,true,256).width).toBe(256);
  expect(completePhysicalPlan(next,2,true)).toBe(next);
  expect(drainageModel(grid,{routeFlats:true}).downstream.length).toBe(grid.land.length);
 });
 it("wraps the procedural component across globe longitude and tapers it at the poles",()=>{
  const d=prepareWorldTerrain(make(),"natural",123,2,true).elevation.detail!;
  expect(detailedElevation(1500,100,0,.4,1,d)).toBeCloseTo(detailedElevation(1500,100,1,.4,1,d),9);
  expect(detailedElevation(1500,100,.2,0,1,d)).toBe(1500);
 });
});
