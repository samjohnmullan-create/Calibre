import {describe,it,expect} from "vitest";
import {sceneCharacterYear,sceneDateRealm,memoryEventsInCharacterCalendar} from "@/lib/ek/scene-chronology";
import {storedAnchor} from "@/lib/ek/chronology";
const ids=["earth","annwn"],anchors=[storedAnchor("p","earth","annwn",{leftYear:-2999,rightYear:0,rightYearsPerLeftYear:1})];
describe("scene chronology",()=>{
 it("chooses explicit calendar or known setting without guessing",()=>{
  expect(sceneDateRealm(ids,"earth","annwn")).toBe("earth");
  expect(sceneDateRealm(ids,null,"annwn")).toBe("annwn");
  expect(sceneDateRealm(ids)).toBeNull();
  expect(sceneDateRealm(ids,"foreign","earth")).toBeNull();
  expect(sceneDateRealm(["earth"])).toBe("earth");
 });
 it("compares a cast member's own record years",()=>{
  const c={realmIds:ids,anchors,sceneRealmId:"annwn",year:5025};
  expect(sceneCharacterYear(c,"earth")).toBe(2026);
  expect(sceneCharacterYear(c,"annwn")).toBe(5025);
  expect(sceneCharacterYear({...c,anchors:[]},"earth")).toBeNull();
  expect(sceneCharacterYear(c,null)).toBeNull();
  expect(sceneCharacterYear({...c,year:undefined},null)).toBeUndefined();
  expect(sceneCharacterYear({...c,realmIds:[],sceneRealmId:null},null)).toBe(5025);
 });
 it("converts linked event dates without altering saved facts; excludes unaligned events",()=>{
  const e={id:"births",realm_id:"annwn",start_year:4982,end_year:null};
  expect(memoryEventsInCharacterCalendar([e],"earth",ids,anchors)[0]?.start_year).toBe(1983);
  expect(memoryEventsInCharacterCalendar([e],"earth",ids,[])).toEqual([]);
  expect(e.start_year).toBe(4982);
 });
});
