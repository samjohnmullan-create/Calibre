import { describe,it,expect } from "vitest";
import { makeWorldPlan,worldPlanInputSchema,type WorldPlanDraft } from "@/lib/ek/world-plan";
import { plannedLandMask,physicalGrid,completePhysicalPlan,currentPhysicalGeography,geographyLandMask } from "@/lib/ek/world-geography";
const draft:WorldPlanDraft={lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""};
const ring=[{x:.2,y:.2},{x:.8,y:.2},{x:.8,y:.8},{x:.2,y:.8}];
const lake=[{x:.4,y:.4},{x:.6,y:.4},{x:.6,y:.6},{x:.4,y:.6}];
describe("planned physical geography",()=>{
  it("retains explicit coastlines and lake holes without relying on artwork",()=>{
    const p=makeWorldPlan({...draft,landmasses:[ring],lakes:[{name:"Lake",pts:lake}]},{north:90,south:-90},40000);
    const m=plannedLandMask(p,10,10);
    expect(m[0]).toBe(0);expect(m[3*10+3]).toBe(1);expect(m[5*10+5]).toBe(0);
    expect(worldPlanInputSchema.parse(JSON.parse(JSON.stringify(p)))).toEqual(p);
    const g=physicalGrid(p,2,true);expect(g.width).toBe(128);expect(g.height).toBe(64);expect(g.land.length).toBe(g.heightM.length);
  });
  it("does not replace existing rivers or change legacy plans",()=>{
    const p=makeWorldPlan({...draft,landmasses:[ring],rivers:[{name:"Authored",pts:[{x:.4,y:.4},{x:.2,y:.4}]}]}, {},40000);
    expect(completePhysicalPlan(p,2,true)).toBe(p);
    const old=makeWorldPlan(draft,{},40000);expect(completePhysicalPlan(old,2,true)).toBe(old);
  });
  it("rejects a collapsed coastline",()=>{
    expect(()=>makeWorldPlan({...draft,landmasses:[[ring[0],ring[0],ring[0]]]}, {},40000)).toThrow();
  });
});

it("uses approved land and edited lake geometry even when the painted image disagrees",()=>{
 const plan=makeWorldPlan({...draft,landmasses:[ring],lakes:[{name:"Lake",pts:lake}]},{north:90,south:-90},40000);
 const imageAllLand=new Uint8Array(100).fill(1);
 const a=geographyLandMask(currentPhysicalGeography(plan,null),10,10,imageAllLand)!;
 expect(a[0]).toBe(0);expect(a[55]).toBe(0);expect(a[33]).toBe(1);
 const edited=currentPhysicalGeography(plan,{lakes:[]});
 const b=geographyLandMask(edited,10,10,new Uint8Array(100))!;
 expect(b[55]).toBe(1);expect(b[0]).toBe(0);
 expect(plan.lakes).toHaveLength(1);
});
it("keeps the imported-artwork fallback only when no accepted outline exists",()=>{
 const old=makeWorldPlan(draft,{},40000);
 const art=new Uint8Array(100).fill(1);
 expect(currentPhysicalGeography(old,null)).toBeNull();
 expect(geographyLandMask(null,10,10,art)).toBe(art);
 expect(geographyLandMask(null,10,10)).toBeNull();
});
