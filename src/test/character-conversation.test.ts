import {describe,it,expect} from "vitest";
import {conversationInput,loadConversationArchive,INTERVIEW_PROMPTS,CHAT_MODELS,resolveChatModel} from "../lib/ek/character-conversation";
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

describe("conversation archives",()=>{
 const archive={version:1,projectId:id,entryId:id,mode:"interview",year:12,history:[{role:"user",text:"Question"},{role:"assistant",text:"Answer"}]};
 it("restores complete exchanges for the same character",()=>expect(loadConversationArchive(JSON.stringify(archive),id,id)).toEqual(archive));
 it("rejects mismatched characters and malformed transcripts",()=>{
  expect(()=>loadConversationArchive(JSON.stringify(archive),id,"00000000-0000-4000-8000-000000000002")).toThrow();
  expect(()=>loadConversationArchive(JSON.stringify({...archive,history:archive.history.slice(1)}),id,id)).toThrow();
  expect(()=>loadConversationArchive("x".repeat(600001),id,id)).toThrow();
 });
 it("provides prompts for every mode",()=>expect(Object.values(INTERVIEW_PROMPTS).every(p=>p.length>0)).toBe(true));
});

describe("explicit character chat routing",()=>{
 it("routes auto to the previous effective models",()=>{expect(resolveChatModel("auto","lite")).toBe("deepseek/deepseek-v4.1-flash");expect(resolveChatModel("auto","thinking")).toBe("minimax/minimax-m3.1-flash");});
 it("preserves every explicit choice",()=>{for(const m of CHAT_MODELS.slice(1))expect(resolveChatModel(m.id,"thinking")).toBe(m.id);expect(conversationInput.safeParse({...valid,model:"unlisted/model"}).success).toBe(false);});
});
