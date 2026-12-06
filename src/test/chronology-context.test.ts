import {describe,it,expect} from "vitest";
import {referenceClock,recordYear,recordYearForHistory,periodAvailable,projectRecordsToClock,historicalRecords,projectRelationshipDates,atlasMapRealm,atlasDestinationYear} from "@/lib/ek/chronology-context";
import {storedAnchor} from "@/lib/ek/chronology";
const ids=["earth","annwn","other"],anchors=[storedAnchor("p","earth","annwn",{leftYear:-2999,rightYear:0,rightYearsPerLeftYear:1})];
describe("shared chronology context",()=>{
 it("converts dates without moving original records or inventing dates",()=>{
  const clock=referenceClock(ids,anchors,5025,"annwn");
  expect(recordYear(clock,"earth")).toBe(2026);
  expect(recordYear(clock,"other")).toBeNull();
  expect(recordYear(clock,null)).toBeNull();
  expect(recordYearForHistory(referenceClock(ids,anchors,1983,"earth"),"annwn")).toBe(4982);
  const entry={id:"callum",realm_id:"earth",start_year:1989,end_year:2027};
  expect(periodAvailable(entry,clock)).toBe(true);
  expect(projectRecordsToClock([entry],clock)[0]).toMatchObject({start_year:4988,end_year:5026});
  expect(entry.start_year).toBe(1989);
  expect(historicalRecords([{realm_id:"other",start_year:5}],clock)).toEqual([]);
  expect(historicalRecords([{realm_id:"other",start_year:5}],referenceClock(ids,anchors,null,"annwn"))).toHaveLength(1);
 });
 it("converts source-calendar relationship dates and handles legacy single world",()=>{
  const clock=referenceClock(ids,anchors,5025,"annwn");
  expect(projectRelationshipDates([{source_id:"p",valid_from:1983,valid_to:2026}],[{id:"p",realm_id:"earth"}],clock)).toEqual([{source_id:"p",valid_from:4982,valid_to:5025}]);
  expect(projectRelationshipDates([{source_id:"missing",valid_from:1983}],[],clock)).toEqual([]);
  expect(recordYear(referenceClock([],[],50),null)).toBe(50);
 });
 it("inherits map realm from hierarchy and converts navigation years only when known",()=>{
  const root={id:"root",realm_id:"earth",parent_map_id:null},child={id:"child",realm_id:null,parent_map_id:"root"};
  expect(atlasMapRealm(child,[root,child],[],ids)).toBe("earth");
  expect(atlasMapRealm({...child,parent_map_id:"missing"},[],[],ids)).toBeNull();
  expect(atlasDestinationYear(referenceClock(ids,anchors,2026,"earth"),"annwn")).toBe(5025);
  expect(atlasDestinationYear(referenceClock(ids,anchors,2026,"earth"),"other")).toBeUndefined();
 });
});
