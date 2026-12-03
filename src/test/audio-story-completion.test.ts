import {describe,it,expect} from "vitest";
import {DEFAULT_SOUND,renderInstrumentNote,renderInstrumentPhrase,writeSoundProfile,readSoundProfile} from "../lib/ek/instrument-sound";
import {blankCulturalMusic,writeCulturalMusic,readCulturalMusic} from "../lib/ek/cultural-music";
import {blankThread,storyThreadSchema,readStoryThread,worldBible} from "../lib/ek/story-tracker";
import type {LoreEntry} from "../lib/ek/api";
describe("audio and story completion",()=>{
 it("renders bounded deterministic original notes and persists sound presets",()=>{const p=readSoundProfile(writeSoundProfile([],DEFAULT_SOUND));expect(p).toEqual(DEFAULT_SOUND);const samples=renderInstrumentNote(p,440);expect(samples.length).toBeGreaterThan(10000);expect(samples.every(n=>Number.isFinite(n)&&Math.abs(n)<=1)).toBe(true);expect(samples.some(n=>Math.abs(n)>.01)).toBe(true);expect(renderInstrumentPhrase(p,[440]).byteLength).toBeGreaterThan(44);expect(()=>renderInstrumentNote(p,99999)).toThrow();});
 it("preserves musical lore designs",()=>{const d=blankCulturalMusic("ensemble");expect(readCulturalMusic(writeCulturalMusic([],d))).toEqual(d);});
 it("keeps story trackers bounded and exports only selected canonical lore",()=>{const v=storyThreadSchema.parse({...blankThread,title:"Hidden door"});expect(readStoryThread(JSON.stringify(v))).toEqual(v);const entries=[{id:"a",project_id:"p",name:"Castle",type:"landmark",summary:"Old",properties:[{key:"Secret",value:"hidden"}],is_secret:false},{id:"b",project_id:"p",name:"Secret place",type:"landmark",is_secret:true,properties:[]} ] as unknown as LoreEntry[];const text=worldBible("Book",entries,"p",["a","b"],[],[v]);expect(text).toContain("Castle");expect(text).not.toContain("Secret place");expect(text).not.toContain("hidden");});
});
