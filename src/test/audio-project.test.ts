import {describe,it,expect} from "vitest";
import {parseMixProject,validateRelink,MIX_ROLES} from "@/lib/ek/audio-project";
const id="00000000-0000-4000-8000-000000000001";
const p={version:1,projectId:id,duration:60,voiceVolume:1,tracks:MIX_ROLES.map(role=>({role,filename:role+".mp3",volume:0.5,startSeconds:0,loop:true}))};
describe("portable mix projects",()=>{it("preserves the exact settings and checks world scope",()=>{expect(parseMixProject(JSON.stringify(p),id)).toEqual(p);expect(()=>parseMixProject(JSON.stringify(p),"other")).toThrow();});it("rejects duplicate layers or invalid volume",()=>{expect(()=>parseMixProject(JSON.stringify({...p,tracks:[p.tracks[0],p.tracks[0],p.tracks[1]]}),id)).toThrow();expect(()=>validateRelink({name:"other.mp3",size:10},"music.mp3")).toThrow();});});
