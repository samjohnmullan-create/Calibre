import {describe,it,expect} from "vitest";
import {appendApprovedDiscovery} from "../lib/ek/conversation-discoveries";
import {readMemories} from "../lib/ek/character-memories";
import {readKnowledge} from "../lib/ek/character-knowledge";
import {canonState} from "../lib/ek/canon-status";
const id="00000000-0000-4000-8000-000000000001";
const memory={kind:"memory",record:{id,title:"Old regret",kind:"Personal memory",account:"I regret leaving.",emotion:"",effect:"",private:true}};
const knowledge={kind:"knowledge",record:{id,statement:"The king survived",state:"Heard a rumour",learnedYear:12,source:"A letter"}};
describe("approved conversation discoveries",()=>{
 it("adds reviewed memory without changing other properties or canon",()=>{
  const old=[{key:"_canon_status",value:"draft"},{key:"Age",value:"30"}];
  const next=appendApprovedDiscovery(old,memory);
  expect(readMemories(next)[0]?.private).toBe(true);
  expect(readMemories(old)).toEqual([]);expect(canonState(next)).toBe("draft");expect(next).toContainEqual(old[1]);
 });
 it("preserves uncertainty and rejects duplicate approvals",()=>{
  const next=appendApprovedDiscovery([],knowledge);
  expect(readKnowledge(next)[0]?.state).toBe("Heard a rumour");
  expect(()=>appendApprovedDiscovery(next,knowledge)).toThrow();
 });
 it("rejects incomplete records or unreviewed raw replies",()=>{
  expect(()=>appendApprovedDiscovery([], "AI reply")).toThrow();
  expect(()=>appendApprovedDiscovery([],{...memory,record:{...memory.record,title:""}})).toThrow();
 });
});
