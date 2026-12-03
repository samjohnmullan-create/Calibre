import {describe,it,expect} from "vitest";
import {chapterAudioManifest} from "../lib/ek/ai/chapter-audio.server";
import {DEFAULT_VOICE} from "../lib/ek/character-voice";
import {groupBackgroundScenes,type BackgroundAudioJob} from "../lib/ek/background-scene";
describe("chapter production",()=>{
 const speaker={kind:"narrator" as const,profile:DEFAULT_VOICE};
 it("splits a longer chapter without losing text and binds approval to exact voice and content",()=>{
  const text="The northern gate opened. ".repeat(200).trim(),a=chapterAudioManifest(text,DEFAULT_VOICE,speaker);
  expect(a.parts.length).toBeGreaterThan(12);expect(a.parts.join("")).toBe(text);expect(a.parts.every(p=>p.trim().length<=300)).toBe(true);
  expect(chapterAudioManifest(text+"!",DEFAULT_VOICE,speaker).snapshot).not.toBe(a.snapshot);
  expect(chapterAudioManifest(text,{...DEFAULT_VOICE,voice:"rex"},speaker).snapshot).not.toBe(a.snapshot);
  expect(()=>chapterAudioManifest("A ".repeat(8000),DEFAULT_VOICE,speaker)).toThrow();
 });
 it("collects a larger ordered chapter manifest",()=>{
  const jobs:BackgroundAudioJob[]=Array.from({length:20},(_,i)=>({id:String(i),chapterId:"chapter",label:"Part "+i,status:"ready",createdAt:"2026-12-04",error:null,sceneId:"chapter-job",scenePosition:i+1,sceneTotal:20,sceneTitle:"Chapter"}));
  expect(groupBackgroundScenes(jobs.reverse())[0]?.complete).toBe(true);
  expect(groupBackgroundScenes(jobs.slice(1))[0]?.complete).toBe(false);
 });
});
