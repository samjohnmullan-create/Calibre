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

it("uses a shared curved natural boundary rather than only its straight alignment",()=>{
 const river=[{x:.5,y:.1},{x:.42,y:.35},{x:.58,y:.6},{x:.5,y:.9}];
 const plan=makeWorldPlan({...draft,landmasses:[ring],rivers:[{name:"Bending river",pts:river}]},{},40000);
 const regions=proposeWorldRegions(plan,"sparse");
 expect(regions).toHaveLength(2);
 expect(regions.reduce((n,r)=>n+polygonArea(r.geometry),0)).toBeCloseTo(.36,8);
 expect(regions.every(r=>r.geometry.some(([x,y])=>Math.abs(x-.42)<1e-8&&Math.abs(y-.35)<1e-8))).toBe(true);
 expect(regions.every(r=>r.note.includes("curve"))).toBe(true);
});

it("keeps smaller islands whole even at dense region settings",()=>{
 const island=[{x:.04,y:.2},{x:.14,y:.2},{x:.14,y:.3},{x:.04,y:.3}];
 const plan=makeWorldPlan({...draft,landmasses:[ring,island]}, {},40000);
 const regions=proposeWorldRegions(plan,"dense");
 expect(regions.filter(r=>r.geometry.some(p=>p[0]<.15))).toHaveLength(1);
 expect(regions.reduce((n,r)=>n+polygonArea(r.geometry),0)).toBeCloseTo(.37,8);
});
it("curves otherwise arbitrary fallback boundaries within the final coast",()=>{
 const plan=makeWorldPlan({...draft,landmasses:[ring]}, {},40000),regions=proposeWorldRegions(plan,"sparse");
 expect(regions).toHaveLength(2);
 const interior=regions[0].geometry.filter(([x,y])=>x>.200001&&x<.799999&&y>.200001&&y<.799999);
 expect(interior.length).toBeGreaterThan(0);
 expect(interior.every(p=>regions[1].geometry.some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<1e-8))).toBe(true);
 expect(regions.reduce((n,r)=>n+polygonArea(r.geometry),0)).toBeCloseTo(.36,8);
});
