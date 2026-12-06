import { describe, expect, it } from "vitest";
import { calendarForRealm, findAnchor, storedAnchor, projectSharedEntries, parallelRows } from "../lib/ek/chronology";
import { formatYear, parseCalendarYear } from "../lib/ek/calendar";
const greg={year_suffix:null,year_format:"gregorian"},era={year_suffix:"AC",year_format:"era",before_year_label:"BC",year_zero_label:"The Closing"};
describe("world calendars and persistent anchors",()=>{
  it("uses astronomical coordinates without a civil year zero",()=>{
    expect(formatYear(-1199,greg)).toBe("1200 BC");
    expect(formatYear(0,greg)).toBe("1 BC");
    expect(formatYear(1,greg)).toBe("1 AD");
    expect(parseCalendarYear("1200 BC",greg)).toBe(-1199);
    expect(parseCalendarYear("0 BC",greg)).toBeNull();
    expect(formatYear(0,era)).toBe("The Closing");
    expect(formatYear(-100,era)).toBe("100 BC");
  });
  it("reverses canonical pairs and preserves local dates",()=>{
    const a=storedAnchor("p","z","a",{leftYear:-2999,rightYear:0,rightYearsPerLeftYear:2});
    expect(a.left_realm_id).toBe("a");
    expect(findAnchor([a],"z","a")).toEqual({leftYear:-2999,rightYear:0,rightYearsPerLeftYear:2});
    expect(findAnchor([a],"a","z")).toEqual({leftYear:0,rightYear:-2999,rightYearsPerLeftYear:0.5});
  });
  it("projects shared events once and never invents a date without an anchor",()=>{
    const e={id:"births",name:"Births",realm_id:"annwn",start_year:4982,end_year:null};
    const s={project_id:"p",entry_id:e.id,realm_id:"earth"};
    const a=storedAnchor("p","earth","annwn",{leftYear:-2999,rightYear:0,rightYearsPerLeftYear:1});
    const result=projectSharedEntries([e],[s,s,{...s,entry_id:"hidden"}],[a]);
    expect(result).toHaveLength(2);
    expect(result[1]).toMatchObject({id:e.id,realm_id:"earth",start_year:1983,chronology_source_realm:"annwn"});
    expect(e.start_year).toBe(4982);
    expect(projectSharedEntries([e],[s],[])).toHaveLength(1);
    const rows=parallelRows(result.filter(x=>x.realm_id==="earth"),result.filter(x=>x.realm_id==="annwn"),findAnchor([a],"earth","annwn")!);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.left).toHaveLength(1);
    expect(rows[0]?.right).toHaveLength(1);
  });
  it("selects a realm calendar and never borrows another realm's",()=>{
    const cs=[{realm_id:"a",is_default:false,name:"alternate"},{realm_id:"a",is_default:true,name:"default"},{realm_id:null,is_default:true,name:"legacy"}];
    expect(calendarForRealm(cs,"a")?.name).toBe("default");
    expect(calendarForRealm(cs,"b")).toBeNull();
    expect(calendarForRealm(cs,null)?.name).toBe("legacy");
  });
});
