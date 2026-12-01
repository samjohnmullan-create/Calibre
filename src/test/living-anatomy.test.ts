// @vitest-environment node
import {describe,it,expect} from "vitest";
import {emptyMarking,upsertMarking,readMarkings,markingsForPrompt,anatomyAtAge,canonicalMarkingAge,historicalAnatomyDirection,toggleMarkingLock} from "@/lib/ek/anatomical-markings";
import {stageProperties} from "@/lib/ek/character-evolution";
const permanent={...emptyMarking("birth"),type:"Birthmark",region:"Face"};
const injury={...emptyMarking("injury"),type:"Injury",region:"Hand",fromAge:20,untilAge:21,referencePath:"private/image.jpg"};
const healed={...emptyMarking("healed"),type:"Scar",region:"Hand",fromAge:21,locked:true};
const p=[{key:"Age",value:"45 years"}];
const saved=[permanent,injury,healed].reduce((props,mark)=>upsertMarking(props,mark),p);
describe("living anatomy history",()=>{
 it("keeps undated marks and applies start inclusive, end exclusive intervals",()=>{
  expect(anatomyAtAge(saved,19).active.map(m=>m.id)).toEqual(["birth"]);
  expect(anatomyAtAge(saved,20).active.map(m=>m.id)).toEqual(["birth","injury"]);
  expect(anatomyAtAge(saved,21).active.map(m=>m.id)).toEqual(["birth","healed"]);
  expect(markingsForPrompt(saved).map(m=>m.type)).toEqual(["Birthmark","Scar"]);
 });
 it("rejects invalid age ranges and retains all canonical records after a stage projection",()=>{
  expect(()=>upsertMarking([], {...injury,untilAge:20})).toThrow("end age");
  expect(()=>upsertMarking([], {...injury,fromAge:-1})).toThrow();
  const stage={id:"11111111-1111-4111-8111-111111111111",name:"Youth",age:15,notes:"",changes:{}};
  expect(readMarkings(stageProperties(saved,stage)).map(m=>m.id)).toEqual(["birth"]);
  expect(readMarkings(saved)).toHaveLength(3);
  expect(readMarkings(saved).find(m=>m.id==="healed")?.locked).toBe(true);
 });
 it("omits dated changes from an unknown canonical age rather than guessing",()=>{
  expect(canonicalMarkingAge([{key:"Age",value:"20–30"}])).toBeUndefined();
  expect(markingsForPrompt(saved.filter(p=>p.key!=="Age")).map(m=>m.type)).toEqual(["Birthmark"]);
 });
 it("explicitly tells the model that inactive marks are absent without leaking file paths",()=>{
  const prompt=historicalAnatomyDirection(saved,15);
  expect(prompt).toContain("Inactive changes");expect(prompt).toContain("Injury");expect(prompt).toContain("absent");expect(prompt).not.toContain("private/image.jpg");
  expect(()=>upsertMarking(toggleMarkingLock(upsertMarking([],injury),"injury"),{...injury,fromAge:19})).toThrow("Unlock");
 });
});
