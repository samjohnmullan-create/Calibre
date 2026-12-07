import {describe,it,expect} from "vitest";
import {prepareWorldGeology,modelOceanDepths,geologicalPlanningDirection,oceanDepthColor} from "@/lib/ek/world-geology";
import {makeWorldPlan,worldPlanInputSchema,type WorldPlanDraft} from "@/lib/ek/world-plan";
import {polygonArea} from "@/lib/ek/landmass";
import {loreBoundary} from "@/lib/ek/lore-drafts";
import type {Pt} from "@/lib/ek/geometry";
const draft:WorldPlanDraft={lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""};
const ring=[{x:.2,y:.2},{x:.8,y:.2},{x:.8,y:.8},{x:.2,y:.8}];
const options={seed:42,coastlineDetail:"natural",islandDensity:"lore"} as const;
describe("new-world geological detail",()=>{
 it("adds reproducible vertices while preserving major anchors, area and valid rings",()=>{
  const original=makeWorldPlan({...draft,landmasses:[ring]}, {},40000);
  const before=JSON.stringify(original),result=prepareWorldGeology(original,options);
  expect(result.landmasses![0].length).toBeGreaterThan(4);
  expect(result.geology?.refinedLandmasses).toBe(1);
  expect(result.landmasses![0].length).toBeLessThanOrEqual(64);
  expect(loreBoundary("region",result.landmasses![0],64)).toBeDefined();
  for(const p of original.landmasses![0])expect(result.landmasses![0]).toContainEqual(p);
  expect(Math.abs(polygonArea(result.landmasses![0])-polygonArea(original.landmasses![0]))).toBeLessThanOrEqual(.36*.07);
  expect(JSON.stringify(original)).toBe(before);
  expect(prepareWorldGeology(original,options)).toEqual(result);
  expect(worldPlanInputSchema.parse(JSON.parse(JSON.stringify(result)))).toEqual(result);
  expect(prepareWorldGeology(result,options)).toBe(result);
 });
 it("preserves exact outlines and avoids altering the edge containing a river mouth",()=>{
  const original=makeWorldPlan({...draft,landmasses:[ring],rivers:[{name:"River",pts:[{x:.5,y:.5},{x:.5,y:.8}]}]}, {},40000);
  const exact=prepareWorldGeology(original,{...options,coastlineDetail:"exact"});
  expect(exact.landmasses).toEqual(original.landmasses);
  const result=prepareWorldGeology(original,options);
  const outline=result.landmasses![0],a=outline.findIndex(p=>p[0]===.8&&p[1]===.8);
  expect(outline[(a+1)%outline.length]).toEqual([.2,.8]);
  expect(result.rivers).toEqual(original.rivers);
 });
 it("rejects overlapping or self-crossing fresh plans instead of redrawing them arbitrarily",()=>{
  const overlap=ring.map(p=>({x:p.x-.1,y:p.y-.1}));
  const plan=makeWorldPlan({...draft,landmasses:[ring,overlap]}, {},40000);
  expect(()=>prepareWorldGeology(plan,options)).toThrow(/overlapping/);
 });
 it("derives shallow shelves and deeper oceans without treating inland lakes as seas",()=>{
  const original=makeWorldPlan({...draft,landmasses:[ring],lakes:[{name:"Lake",pts:[{x:.4,y:.4},{x:.6,y:.4},{x:.6,y:.6},{x:.4,y:.6}]}]}, {},40000);
  const exact=prepareWorldGeology(original,{...options,coastlineDetail:"exact"});
  const ocean=modelOceanDepths(exact,1,false,100)!;
  expect(ocean.width).toBe(100);
  const at=(x:number,y:number)=>ocean.depthM[y*ocean.width+x];
  expect(at(50,50)).toBe(0);
  expect(at(19,50)).toBeGreaterThan(0);
  expect(at(5,50)).toBeGreaterThan(at(19,50));
  expect(oceanDepthColor(at(5,50))[0]).toBeLessThan(oceanDepthColor(at(19,50))[0]);
  expect(modelOceanDepths(original,1,false)).toBeNull();
 });
 it("wraps sea-distance calculations at the globe seam",()=>{
  const side=[{x:.015,y:.25},{x:.15,y:.25},{x:.15,y:.75},{x:.015,y:.75}];
  const p=prepareWorldGeology(makeWorldPlan({...draft,landmasses:[side]}, {},2000),{...options,coastlineDetail:"exact"});
  const flat=modelOceanDepths(p,2,false,100)!,globe=modelOceanDepths(p,2,true,100)!;
  const i=25*100+99;
  expect(globe.depthM[i]).toBeLessThan(flat.depthM[i]);
  expect(geologicalPlanningDirection("natural","archipelago")).toContain("curved island chains");
 });
});
