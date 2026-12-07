import {describe,it,expect} from "vitest";
import {cleanRegionalResult,cleanRegionalDraft,regionalRelation,regionalPhysicalFacts,regionGeometry,regionProximity,regionStampMatches,type RegionalDraft} from "@/lib/ek/regional-spark";
import {makeWorldPlan,type WorldPlanDraft} from "@/lib/ek/world-plan";
import type {Pt} from "@/lib/ek/geometry";
const ring:Pt[]=[[.2,.2],[.8,.2],[.8,.8],[.2,.8]];
const entry=(name:string,type:RegionalDraft["type"]="settlement"):RegionalDraft=>({name,type,summary:"A proposal",properties:[],reason:"Geography"});
describe("Regional Spark",()=>{
 it("keeps supported fields, rejects private and duplicate keys",()=>{
  const draft={...entry("Haven"),properties:[{key:"population",value:"200"},{key:"Population",value:"500"},{key:"_canon_status",value:"canon"},{key:"Password",value:"secret"}]};
  expect(cleanRegionalDraft(draft).properties).toEqual([{key:"Population",value:"200"}]);
 });
 it("deduplicates existing names and keeps region identity separate",()=>{
  const result=cleanRegionalResult({region:entry("New Basin","region"),ideas:[entry("Haven"),entry("HAVEN"),entry("Old Town"),entry("Wilds","region"),entry("Oak","flora")]},["old town"],false);
  expect(result.ideas.map(d=>d.name)).toEqual(["Haven","Oak"]);
  expect(()=>cleanRegionalResult({region:entry("Old Town","region"),ideas:[]},["old town"],false)).toThrow();
 });
 it("samples current selected polygon in the accepted plan",()=>{
  const d:WorldPlanDraft={lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""};
  const plan=makeWorldPlan({...d,landmasses:[ring.map(([x,y])=>({x,y}))]}, {},40000);
  const facts=regionalPhysicalFacts(plan,ring,2,true);
  expect(facts?.elevationM).toEqual([80,80]);expect(facts?.samples).toBeGreaterThan(0);
  expect(regionalPhysicalFacts(plan,[[.01,.01],[.1,.01],[.1,.1],[.01,.1]],2,true)).toBeNull();
  expect(regionGeometry([[0,0],[1,1],[0,1],[1,0]])).toBeUndefined();
 });
 it("supports regional links and rejects stale snapshots",()=>{
  expect(regionalRelation("flora")).toBe("inhabits");expect(regionalRelation("event")).toBe("occurred_at");expect(regionalRelation("settlement")).toBe("located_within");
  const stamp={featureStamp:"old",imagePath:"x",linkedId:null};
  expect(regionStampMatches(stamp,{...stamp,imagePath:"new"})).toBe(false);
  expect(regionProximity(ring,[[.85,.85]])).toBeGreaterThan(0);
 });
});
