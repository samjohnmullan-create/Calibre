import {describe,it,expect} from "vitest";
import {organicFittedCoast,coastProtection,preservesCoastFeatures} from "@/lib/ek/organic-coastline";
import {makeWorldPlan,type WorldPlanDraft} from "@/lib/ek/world-plan";
import {prepareWorldGeology,ringsMeet} from "@/lib/ek/world-geology";
import {fitProposedWorldLayout} from "@/lib/ek/world-layout";
import {loreBoundary} from "@/lib/ek/lore-drafts";
import {polygonArea} from "@/lib/ek/landmass";
import {assertWorldLandBalance} from "@/lib/ek/world-land-balance";
import type {Pt} from "@/lib/ek/geometry";
const ring:Pt[]=[[.2,.2],[.8,.2],[.8,.8],[.2,.8]];
const base:WorldPlanDraft={lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""};
const xy=(p:Pt[])=>p.map(([x,y])=>({x,y}));
describe("organic fitted coastlines",()=>{
 it("rounds a rectangular silhouette and adds irregular shoreline vertices deterministically",()=>{
  const candidate=organicFittedCoast(ring,42,.65,64,[]);
  expect(candidate.length).toBeGreaterThan(12);expect(candidate.length).toBeLessThanOrEqual(64);
  expect(candidate).toEqual(organicFittedCoast(ring,42,.65,64,[]));
  expect(candidate).not.toEqual(organicFittedCoast(ring,43,.65,64,[]));
  expect(candidate.some(p=>p[0]<.2||p[1]<.2||p[0]>.8||p[1]>.8)).toBe(true);
  expect(loreBoundary("region",candidate,64)).toBeDefined();
 });
 it("naturally refines a corrected world without changing its coverage target or landmass count",()=>{
  const p=makeWorldPlan({...base,landmasses:[xy([[.1,.1],[.4,.1],[.4,.4],[.1,.4]]),xy([[.6,.6],[.9,.6],[.9,.9],[.6,.9]])]}, {},40000);
  const fixed=fitProposedWorldLayout(p,"balanced",2)!;
  const result=prepareWorldGeology(fixed,{seed:42,coastlineDetail:"natural",islandDensity:"lore"},{min:.25,max:.55});
  expect(result.landmasses).toHaveLength(2);expect(ringsMeet(result.landmasses![0],result.landmasses![1])).toBe(false);
  expect(result.geology?.refinedLandmasses).toBeGreaterThan(0);expect(()=>assertWorldLandBalance(result,"balanced")).not.toThrow();
  expect(result.landmasses!.some((r,i)=>r.length>fixed.landmasses![i].length)).toBe(true);
  expect(result.landmasses!.every((r,i)=>Math.abs(polygonArea(r)-polygonArea(fixed.landmasses![i]))<=polygonArea(fixed.landmasses![i])*.12+1e-8)).toBe(true);
 });
 it("checks actual river mouths and interior terrain samples instead of a whole biome envelope",()=>{
  const plan=makeWorldPlan({...base,landmasses:[xy(ring)],rivers:[{name:"River",pts:xy([[.5,.5],[.5,.8]])}]}, {},40000);
  const protection=coastProtection(plan,ring);
  expect(protection.some(p=>p.shore&&p.point[0]===.5&&p.point[1]===.8)).toBe(true);
  expect(preservesCoastFeatures(ring,protection,.6)).toBe(true);
  expect(preservesCoastFeatures([[.2,.2],[.8,.2],[.8,.7],[.2,.7]],protection,.6)).toBe(false);
 });
});
