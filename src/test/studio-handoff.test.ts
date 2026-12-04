import {describe,expect,it} from "vitest";
import {parseAudioHandoff,resolveAudioSubject,subjectAudioTool} from "@/lib/ek/studio-handoff";
const id="aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa", chapter="bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
describe("studio handoff",()=>{
 it("accepts only valid audio context",()=>{
  expect(parseAudioHandoff({studio:"scenes",subject:id})).toEqual({});
  expect(parseAudioHandoff({studio:"audio",subject:id})).toEqual({subject:id});
  expect(parseAudioHandoff({studio:"audio",subject:"bad"}).subject).toBeUndefined();
 });
 it("passes a validated book and chapter, not an orphan chapter",()=>{
  expect(parseAudioHandoff({studio:"audio",audioTool:"narration",book:id,chapter})).toEqual({audioTool:"narration",book:id,chapter});
  expect(parseAudioHandoff({studio:"audio",audioTool:"narration",chapter}).chapter).toBeUndefined();
 });
 it("routes subjects and rejects foreign projects",()=>{
  const entry={id,project_id:"world",type:"character"};
  expect(resolveAudioSubject([entry],"world",id)).toEqual({entry,tool:"voices"});
  expect(resolveAudioSubject([entry],"other",id)).toBeUndefined();
  expect(resolveAudioSubject([entry],"world",chapter)).toBeUndefined();
  expect(subjectAudioTool("instrument")).toBe("instruments");
  expect(subjectAudioTool("not-a-lore-type")).toBeUndefined();
 });
});
