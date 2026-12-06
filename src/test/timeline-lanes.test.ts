import {describe,it,expect} from "vitest";
import {buildLaneGroups,laneRows,localLaneYear,sharedLaneKeys,normaliseLaneIds,type ExplorerLane} from "@/lib/ek/timeline-lanes";
import {storedAnchor} from "@/lib/ek/chronology";
const ids=["earth","annwn","other","isolated"],anchors=[storedAnchor("p","earth","annwn",{leftYear:-2999,rightYear:0,rightYearsPerLeftYear:1}),storedAnchor("p","annwn","other",{leftYear:0,rightYear:0,rightYearsPerLeftYear:2})];
const lane=(id:string,realmId:string|null,year:number,end:number|null=null):ExplorerLane=>({id,title:id,realmId,kind:"world",moments:[{id,title:id,realmId,start:year,end,kind:"Event",sharedKey:"shared"}]});
describe("parallel timeline lanes",()=>{
 it("aligns three calendars through transitive anchors and separates unrelated worlds",()=>{const g=buildLaneGroups([lane("e","earth",1983,2027),lane("a","annwn",4982),lane("o","other",9964),lane("i","isolated",0)],ids,anchors);expect(g.map(x=>x.lanes.length)).toEqual([3,1]);const rows=laneRows(g[0]!);expect(rows.map(r=>r.year)).toEqual([1983,2027]);expect(localLaneYear(g[0]!,"annwn",1983)).toBe(4982);expect(sharedLaneKeys(rows[0]!)).toEqual(["shared"]);expect(rows[1]!.cells.e.ends).toHaveLength(1);});
 it("never aligns an unassigned lane or a conflicting calendar",()=>{const bad=storedAnchor("p","earth","other",{leftYear:-2998,rightYear:0,rightYearsPerLeftYear:2});expect(buildLaneGroups([lane("e","earth",0),lane("a","annwn",0),lane("n",null,0)],ids,[...anchors,bad])).toHaveLength(3);});
 it("keeps an ongoing duration when a range begins after its start",()=>{const group=buildLaneGroups([lane("e","earth",1900,2000)],ids,anchors)[0]!;const rows=laneRows(group,1950,1960);expect(rows.map(r=>r.year)).toEqual([1950,1960]);expect(rows[0]!.cells.e.ongoing).toHaveLength(1);});
 it("validates saved lane ids",()=>{expect(normaliseLaneIds(["x","e","e","a"],[lane("e","earth",0),lane("a","annwn",0)])).toEqual(["e","a"]);});
});
