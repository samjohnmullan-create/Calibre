// @vitest-environment node
import {describe,it,expect} from "vitest";
import {buildClimateFeedback,sampleClimateFeedback,applyClimateFeedback,FEEDBACK_WIDTH,FEEDBACK_HEIGHT} from "@/lib/ek/atlas-climate-feedback";
import {simulateAtlasClimate,plannedLandMask,physicalGrid} from "@/lib/ek/world-geography";
import {simulate,type Latitudes} from "@/lib/ek/climate";
import {makeGlobeSurvey} from "@/lib/ek/globe-survey";
import {makeWorldPlan,type WorldPlan} from "@/lib/ek/world-plan";
const latitudes:Latitudes={version:1,north:90,south:-90};
const plan:WorldPlan={...makeWorldPlan({lowlandM:90,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""},{north:90,south:-90},40000),landmasses:[[[.1,.15],[.55,.15],[.55,.85],[.1,.85]]],climateFeedback:"circulation-v1",seasonalClimate:{version:1,axialTilt:38}};
describe("Atlas annual circulation feedback",()=>{
 it("is bounded, deterministic, seam-continuous and responds to saved orbital tilt",()=>{
  const permanent=plannedLandMask(plan,FEEDBACK_WIDTH,FEEDBACK_HEIGHT);
  const field=buildClimateFeedback(permanent,latitudes,40000,38);
  expect(buildClimateFeedback(permanent,latitudes,40000,38)).toEqual(field);
  expect(buildClimateFeedback(permanent,latitudes,40000,0).temperatureOffset).not.toEqual(field.temperatureOffset);
  expect(Array.from(field.temperatureOffset).every(v=>Number.isFinite(v)&&v>=-5&&v<=5)).toBe(true);
  expect(Array.from(field.rainMultiplier).every(v=>Number.isFinite(v)&&v>=.64999&&v<=1.35001)).toBe(true);
  expect(sampleClimateFeedback(field,0,.4)).toEqual(sampleClimateFeedback(field,1,.4));
 });
 it("preserves the legacy calculation and does not modify input fields or water",()=>{
  const w=48,h=24,land=plannedLandMask(plan,w,h),hf=new Float32Array(w*h).fill(90);
  const base=simulate(hf,land,w,h,latitudes,40000/w,null,true);
  expect(simulateAtlasClimate(hf,land,w,h,latitudes,40000/w,null,true)).toEqual(base);
  const config={geography:plan,climateFeedback:plan.climateFeedback,seasonalClimate:plan.seasonalClimate};
  const changed=simulateAtlasClimate(hf,land,w,h,latitudes,40000/w,null,true,config);
  expect(changed.rain).not.toEqual(base.rain);
  expect(changed.temp).not.toEqual(base.temp);
  expect(simulateAtlasClimate(hf,land,w,h,latitudes,40000/w,null,false,config)).toEqual(simulate(hf,land,w,h,latitudes,40000/w,null,false));
  const field=buildClimateFeedback(plannedLandMask(plan,FEEDBACK_WIDTH,FEEDBACK_HEIGHT),latitudes,40000,38);
  const before={temp:Float32Array.from(base.temp),rain:Float32Array.from(base.rain)};
  expect(applyClimateFeedback(base,land,w,h,field)).toEqual(changed);expect(base).toEqual(before);
  for(let i=0;i<land.length;i++){
   if(!land[i]){expect(changed.temp[i]).toBe(0);expect(changed.rain[i]).toBe(0);}
   else{expect(Math.abs(changed.temp[i]-base.temp[i])).toBeLessThanOrEqual(5.00001);expect(changed.rain[i]).toBeGreaterThanOrEqual(0);}
  }
 });
 it("shares the same correction between the planning grid and globe survey at equal resolution",()=>{
  const g=physicalGrid(plan,2,true,96);
  const globe=makeGlobeSurvey(g.land,g.width,g.height,{elevation:plan.elevation,latitudes,spanKm:40000,geography:plan,climateFeedback:plan.climateFeedback,seasonalClimate:plan.seasonalClimate},true);
  expect(globe.temperature).toEqual(g.temperature);
  expect(globe.rain).toEqual(g.rain);
 });
});
