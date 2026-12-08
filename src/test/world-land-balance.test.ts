import {describe,it,expect} from "vitest";
import {assertWorldLandBalance,landBalanceDirection,plannedLandCoverage} from "@/lib/ek/world-land-balance";
import {makeWorldPlan,type WorldPlanDraft} from "@/lib/ek/world-plan";
const draft:WorldPlanDraft={lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""};
const plan=(extent:number)=>makeWorldPlan({...draft,landmasses:[[{x:.05,y:.05},{x:.05+extent,y:.05},{x:.05+extent,y:.05+extent},{x:.05,y:.05+extent}]]},{},40000);
describe("Atlas land coverage preferences",()=>{
 it("rejects a nine-percent archipelago for Balanced before artwork is requested",()=>{
  const small=plan(.3);expect(plannedLandCoverage(small)).toBeCloseTo(.09,2);
  expect(()=>assertWorldLandBalance(small,"balanced")).toThrow(/outside the balanced range/);
  expect(()=>assertWorldLandBalance(small,"mostly ocean with islands")).not.toThrow();
  expect(()=>assertWorldLandBalance(small,"lore")).not.toThrow();
 });
 it("accepts appropriate balanced and mostly-land plans without moving their coastlines",()=>{
  const balanced=plan(.6),large=plan(.85);
  expect(()=>assertWorldLandBalance(balanced,"balanced")).not.toThrow();
  expect(()=>assertWorldLandBalance(large,"mostly land with inland seas")).not.toThrow();
  expect(()=>assertWorldLandBalance(large,"balanced")).toThrow();
  expect(landBalanceDirection("balanced")).toContain("25–55%");
 });
});
