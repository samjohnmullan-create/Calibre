import {describe,it,expect} from "vitest";
import {regionalSettlementSites,sameRegionalSite} from "@/lib/ek/regional-settlements";
import {makeWorldPlan,type WorldPlanDraft} from "@/lib/ek/world-plan";
import {pointInPolygon,type Pt} from "@/lib/ek/geometry";
const coast:Pt[]=[[.1,.1],[.9,.1],[.9,.9],[.1,.9]],lake:Pt[]=[[.4,.4],[.6,.4],[.6,.6],[.4,.6]];
const region:Pt[]=[[.2,.2],[.8,.2],[.8,.8],[.2,.8]];
const xy=(p:Pt[])=>p.map(([x,y])=>({x,y}));
const draft:WorldPlanDraft={lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[{name:"River",pts:xy([[.2,.3],[.8,.3]])}],lakes:[{name:"Lake",pts:xy(lake)}],biomes:[],notes:""};
const plan=makeWorldPlan({...draft,landmasses:[xy(coast)]},{north:40,south:20},800);
describe("Regional settlement sites",()=>{
 it("filters before ranking, so sites are inside the chosen region and on land",()=>{
  const sites=regionalSettlementSites(plan,region,1,false,"settlement");
  expect(sites.length).toBeGreaterThan(0);
  expect(sites.every(s=>pointInPolygon(s.point,region)&&!pointInPolygon(s.point,lake))).toBe(true);
 });
 it("does not confuse an inland lake with a sea port",()=>{
  expect(regionalSettlementSites(plan,region,1,false,"port")).toEqual([]);
  const ports=regionalSettlementSites(plan,coast,1,false,"port");
  expect(ports.length).toBeGreaterThan(0);
  expect(ports.every(s=>s.reasons.includes("Near planned sea coast"))).toBe(true);
 });
 it("avoids occupied sites and checks exact reviewed site values",()=>{
  const first=regionalSettlementSites(plan,region,1,false,"settlement")[0]!;
  expect(regionalSettlementSites(plan,region,1,false,"settlement",[first.point]).some(s=>s.index===first.index)).toBe(false);
  expect(sameRegionalSite(first,{...first,score:first.score+1})).toBe(false);
  expect(sameRegionalSite(first,first)).toBe(true);
 });
 it("does not invent positions without accepted coastlines and scale",()=>{
  expect(regionalSettlementSites({...plan,landmasses:undefined},region,1,false,"settlement")).toEqual([]);
  expect(regionalSettlementSites({...plan,spanKm:null},region,1,false,"settlement")).toEqual([]);
 });
});
