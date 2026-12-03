import {describe,it,expect} from "vitest";
import {groupBackgroundScenes,backgroundSceneRequest,type BackgroundAudioJob} from "../lib/ek/background-scene";
import {DEFAULT_VOICE} from "../lib/ek/character-voice";
const id="00000000-0000-4000-8000-000000000001";
describe("background scene manifest",()=>{
 const job:BackgroundAudioJob={id:"a",chapterId:id,label:"One",createdAt:"2026-12-04T00:00:00Z",status:"ready",error:null,sceneId:id,scenePosition:1,sceneTotal:2,sceneTitle:"Scene"};
 it("preserves ordered scene clips and requires complete ready manifests",()=>{
  const second={...job,id:"b",scenePosition:2};
  expect(groupBackgroundScenes([second,job])[0]?.parts.map(x=>x.id)).toEqual(["a","b"]);
  expect(groupBackgroundScenes([job,second])[0]?.complete).toBe(true);
  expect(groupBackgroundScenes([job])[0]?.complete).toBe(false);
  expect(groupBackgroundScenes([job,{...second,status:"failed"}])[0]?.complete).toBe(false);
  expect(groupBackgroundScenes([job,{...second,scenePosition:1}])[0]?.complete).toBe(false);
 });
 it("bounds scene submission and rejects unknown fields",()=>{
  const p={text:"Hello",speaker:{kind:"narrator",profile:DEFAULT_VOICE}},r={projectId:id,chapterId:id,sceneId:id,label:"Scene",parts:[p]};
  expect(backgroundSceneRequest.safeParse(r).success).toBe(true);
  expect(backgroundSceneRequest.safeParse({...r,parts:Array(13).fill(p)}).success).toBe(false);
  expect(backgroundSceneRequest.safeParse({...r,parts:Array(8).fill({...p,text:"a".repeat(300)})}).success).toBe(false);
 });
});
