import {describe,it,expect} from "vitest";
import {conversationInput} from "../lib/ek/character-conversation";
const id="00000000-0000-4000-8000-000000000001";
const valid={projectId:id,entryId:id,mode:"interview",message:"What do you remember?"};
describe("character conversation input",()=>{
 it("accepts the first turn and historical years",()=>expect(conversationInput.parse({...valid,year:-12}).history).toEqual([]));
 it("rejects malformed IDs, empty messages and unbounded input",()=>{
  expect(conversationInput.safeParse({...valid,entryId:"bad"}).success).toBe(false);
  expect(conversationInput.safeParse({...valid,message:" "}).success).toBe(false);
  expect(conversationInput.safeParse({...valid,message:"a".repeat(2001)}).success).toBe(false);
  expect(conversationInput.safeParse({...valid,year:1.5}).success).toBe(false);
 });
 it("allows only complete alternating bounded history",()=>{
  const pair=[{role:"user",text:"Question"},{role:"assistant",text:"Answer"}];
  expect(conversationInput.safeParse({...valid,history:pair}).success).toBe(true);
  expect(conversationInput.safeParse({...valid,history:pair.slice(1)}).success).toBe(false);
  expect(conversationInput.safeParse({...valid,history:Array.from({length:6},()=>pair).flat()}).success).toBe(false);
 });
});
