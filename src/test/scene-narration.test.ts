import {describe,it,expect} from "vitest";
import {buildSceneScript,sceneAudioPlan,UNASSIGNED} from "../lib/ek/scene-narration";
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
