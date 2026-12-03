import {describe,it,expect} from "vitest";
import {buildSceneScript,sceneAudioPlan,missingSceneParts,completeScenePlaylist,UNASSIGNED} from "../lib/ek/scene-narration";
import {DEFAULT_VOICE} from "../lib/ek/character-voice";
const speakers=[{id:"a",name:"Seren",voice:DEFAULT_VOICE},{id:"b",name:"Aelthar",voice:DEFAULT_VOICE}];
describe("scene narration",()=>{
 it("preserves the exact passage and detects explicit speakers",()=>{
  const text='Seren said, "Open the gate." The wind howled. “Never,” Aelthar replied.';
  const lines=buildSceneScript(text,speakers);
  expect(lines.map(l=>l.text).join("")).toBe(text);
  expect(lines.filter(l=>l.kind==="dialogue").map(l=>l.speaker)).toEqual(["a","b"]);
 });
 it("does not guess unattributed or conflicting dialogue",()=>{
  expect(buildSceneScript('"Never."',speakers)[0]?.speaker).toBe(UNASSIGNED);
  const lines=buildSceneScript('Seren said, "Go," Aelthar replied.',speakers);
  expect(lines.find(l=>l.kind==="dialogue")?.speaker).toBe(UNASSIGNED);
  expect(()=>sceneAudioPlan(lines,DEFAULT_VOICE,speakers)).toThrow();
 });
 it("uses reviewed voices and preserves ordered segments",()=>{
  const lines=buildSceneScript('The gate opened. "Come inside," Seren said.',speakers);
  const plan=sceneAudioPlan(lines,DEFAULT_VOICE,speakers);
  expect(plan.map(p=>p.speaker)).toEqual(["narrator","a","narrator"]);
  expect(plan.every(p=>p.text.length<=300)).toBe(true);
 });
});

describe("scene generation queue",()=>{
 const parts=Array.from({length:16},(_,i)=>({id:String(i)}));
 it("skips existing audio and caps a batch at twelve requests",()=>{
  expect(missingSceneParts(parts,{"0":"blob:one","2":"blob:two"}).map(p=>p.id)).toEqual(["1","3","4","5","6","7","8","9","10","11","12","13"]);
 });
 it("requires a complete scene before enabling ordered playback",()=>{
  expect(completeScenePlaylist(parts.slice(0,2),{"1":"blob:second"})).toEqual([]);
  expect(completeScenePlaylist(parts.slice(0,2),{"1":"blob:second","0":"blob:first"})).toEqual([{id:"0",url:"blob:first"},{id:"1",url:"blob:second"}]);
  expect(completeScenePlaylist([],{})).toEqual([]);
 });
});
