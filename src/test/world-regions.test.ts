import {describe,it,expect} from "vitest";
import {proposeWorldRegions} from "@/lib/ek/world-regions";
import {makeWorldPlan,type WorldPlanDraft} from "@/lib/ek/world-plan";
import {polygonArea} from "@/lib/ek/landmass";
import {pointInPolygon} from "@/lib/ek/geometry";
const draft:WorldPlanDraft={lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""};
const ring=[{x:.2,y:.2},{x:.8,y:.2},{x:.8,y:.8},{x:.2,y:.8}];
describe("proposed world regions",()=>{
  it("partitions planned land without gaining or losing area",()=>{
    const plan=makeWorldPlan({...draft,landmasses:[ring]}, {},40000);
    const regions=proposeWorldRegions(plan);
    expect(regions.length).toBe(4);
    expect(regions.reduce((n,r)=>n+polygonArea(r.geometry),0)).toBeCloseTo(.36,8);
    for(const x of [.25,.35,.45,.55,.65,.75])for(const y of [.23,.33,.43,.53,.63,.73])
      expect(regions.filter(r=>pointInPolygon([x,y],r.geometry)).length).toBe(1);
    expect(regions.every(r=>r.note.includes("no political ownership")&&r.note.includes("modelled biomes")&&r.note.includes("annual rainfall"))).toBe(true);
    expect(proposeWorldRegions(plan)).toEqual(regions);
  });
  it("respects the density setting and old plans",()=>{
    const plan=makeWorldPlan({...draft,landmasses:[ring]}, {},40000);
    expect(proposeWorldRegions(plan,"off")).toEqual([]);
    expect(proposeWorldRegions(plan,"sparse").length).toBeLessThan(proposeWorldRegions(plan,"dense").length);
    expect(proposeWorldRegions(makeWorldPlan(draft,{},40000))).toEqual([]);
  });
  it("does not turn disconnected ocean or a tiny island into a large region",()=>{
    const small=[{x:.01,y:.01},{x:.02,y:.01},{x:.02,y:.02},{x:.01,y:.02}];
    const plan=makeWorldPlan({...draft,landmasses:[ring,small]}, {},40000);
    expect(proposeWorldRegions(plan).every(r=>r.geometry.every(p=>p[0]>=.2&&p[0]<=.8&&p[1]>=.2&&p[1]<=.8))).toBe(true);
  });
});
