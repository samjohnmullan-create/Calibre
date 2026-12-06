import {describe,it,expect} from "vitest";
import {chronologyAxis,convertRealmYear,masterTimeline,storedAnchor,yearOnAxis,localYearOnAxis} from "@/lib/ek/chronology";
const realms=["earth","annwn","other","isolated"];
const ab=storedAnchor("p","earth","annwn",{leftYear:-2999,rightYear:0,rightYearsPerLeftYear:1});
const bc=storedAnchor("p","annwn","other",{leftYear:100,rightYear:0,rightYearsPerLeftYear:2});
const e=(id:string,realm_id:string|null,start_year:number,end_year:number|null=null)=>({id,name:id,realm_id,start_year,end_year});
describe("master chronology",()=>{
 it("aligns direct and transitive worlds with inverse rates",()=>{
  const axis=chronologyAxis(realms,[ab,bc],"earth");
  expect(axis.conflicts).toEqual([]);
  expect(yearOnAxis(axis,"annwn",4982)).toBe(1983);
  expect(localYearOnAxis(axis,"other",-2899)).toBe(0);
  expect(convertRealmYear(20,"other","earth",realms,[ab,bc])).toBe(-2889);
  expect(convertRealmYear(20,"isolated","earth",realms,[ab,bc])).toBeNull();
  expect(convertRealmYear(0,null,"earth",realms,[ab,bc])).toBeNull();
 });
 it("detects inconsistent cycles rather than selecting an arbitrary conversion",()=>{
  const bad=storedAnchor("p","earth","other",{leftYear:-2898,rightYear:0,rightYearsPerLeftYear:2});
  const axis=chronologyAxis(realms,[ab,bc,bad],"earth");
  expect(axis.conflicts.length).toBeGreaterThan(0);
  expect(yearOnAxis(axis,"annwn",4982)).toBeNull();
  expect(yearOnAxis(axis,"earth",1983)).toBe(1983);
  const good=storedAnchor("p","earth","other",{leftYear:-2899,rightYear:0,rightYearsPerLeftYear:2});
  expect(chronologyAxis(realms,[ab,bc,good],"earth").conflicts).toEqual([]);
 });
 it("orders original records only, preserves spans and separates unknown axes",()=>{
  const input=[e("callum","earth",1989,2027),e("births","annwn",4982),e("unrelated","isolated",0),e("unassigned",null,0),e("closing","annwn",0)];
  const result=masterTimeline(input,chronologyAxis(realms,[ab,bc],"earth"));
  expect(result.aligned.map(x=>[x.entry.id,x.start,x.end])).toEqual([["closing",-2999,null],["births",1983,null],["callum",1989,2027]]);
  expect(result.unaligned.map(x=>x.id).sort()).toEqual(["unassigned","unrelated"]);
  expect(input[1]?.start_year).toBe(4982);
 });
});
