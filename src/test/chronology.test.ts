import { describe, expect, it } from "vitest";
import { entriesForRealm, datedEntries, parseYear, parseTemporalAnchor, parallelRows, toLeftYear, toRightYear, comparisonYear } from "../lib/ek/chronology";
const e = (id:string, realm_id:string|null, start_year:number|null, end_year:number|null=null) => ({id,name:id,realm_id,start_year,end_year});
describe("realm chronology",()=>{
  it("isolates worlds and preserves unassigned records",()=>{
    const data=[e("callum","earth",1989,2027),e("closing","annwn",0),e("unknown",null,1800)];
    expect(entriesForRealm(data,"earth").map(x=>x.id)).toEqual(["callum"]);
    expect(entriesForRealm(data,"annwn").map(x=>x.id)).toEqual(["closing"]);
    expect(entriesForRealm(data,null).map(x=>x.id)).toEqual(["unknown"]);
  });
  it("sorts dated entries without mutating or removing year zero",()=>{
    const data=[e("a","earth",1989),e("b","earth",null),e("c","earth",0),e("d","earth",-2200)];
    expect(datedEntries(data).map(x=>x.id)).toEqual(["d","c","a"]);
    expect(data.map(x=>x.id)).toEqual(["a","b","c","d"]);
  });
  it("validates whole signed years and explicit positive rates",()=>{
    expect(parseYear("0")).toBe(0); expect(parseYear("-2200")).toBe(-2200);
    for(const x of [""," ","1.2","Infinity","1e3","2147483648"]) expect(parseYear(x)).toBeNull();
    for(const x of ["","0","-1","Infinity","NaN","0.0000001"]) expect(parseTemporalAnchor("0","0",x)).toBeNull();
    expect(parseTemporalAnchor("","0","1")).toBeNull();
  });
  it("aligns simultaneous starts and preserves spans",()=>{
    const anchor=parseTemporalAnchor("1989","0","2")!;
    const left=[e("callum","earth",1989,2027),e("visit","earth",1990)];
    const right=[e("closing","annwn",0),e("other","annwn",2),e("between","annwn",1)];
    const rows=parallelRows(left,right,anchor);
    expect(rows.map(r=>[r.leftYear,r.rightYear,r.left.map(x=>x.id),r.right.map(x=>x.id)])).toEqual([[1989,0,["callum"],["closing"]],[1989.5,1,[],["between"]],[1990,2,["visit"],["other"]]]);
    expect(rows[0]!.left[0]!.end_year).toBe(2027);
    expect(left[0]!.start_year).toBe(1989);
  });
  it("supports negative years, fractional rates and inverse conversions",()=>{
    const anchor=parseTemporalAnchor("-100","0","0.5")!;
    expect(toLeftYear(-5,anchor)).toBe(-110);
    expect(toRightYear(-110,anchor)).toBe(-5);
    expect(comparisonYear(1.5)).toBe("≈ 1.5");
    expect(comparisonYear(0)).toBe("0");
  });
});
