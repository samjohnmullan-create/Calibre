import {describe,it,expect} from "vitest";
import {DEFAULT_MUSIC,supportsMusicForge,buildMusicPrompt,writeMusicBrief,readMusicBrief,musicRequestSchema} from "../lib/ek/music-forge";
import {collectMusicEvent} from "../lib/ek/music-stream";
const id="00000000-0000-4000-8000-000000000001";
describe("music forge",()=>{
 it("supports character themes without enabling creature-effect tools",()=>{expect(supportsMusicForge("character")).toBe(true);expect(supportsMusicForge("ruler")).toBe(true);expect(supportsMusicForge("civilisation")).toBe(true);expect(supportsMusicForge("unknown")).toBe(false);});
 it("uses only selected instrument descriptions and preserves the brief",()=>{
  const brief={...DEFAULT_MUSIC,instrumentIds:[id]},prompt=buildMusicPrompt(brief,{name:"Moon festival"},[{id,name:"Crystal harp",properties:[{key:"Timbre & dynamics",value:"Glassy"},{key:"Secrets",value:"Do not disclose"}]},{id:"unselected",name:"Drum",properties:[]}]);
  expect(prompt).toContain("Crystal harp");expect(prompt).toContain("Glassy");expect(prompt).not.toContain("Do not disclose");expect(prompt).not.toContain("Drum");expect(readMusicBrief(writeMusicBrief([],brief))).toEqual(brief);
 });
 it("rejects oversized prompts",()=>expect(musicRequestSchema.safeParse({projectId:id,entryId:id,prompt:"x".repeat(1601)}).success).toBe(false));
 it("collects base64 chunks and recognises a completed stream",()=>{const parts:string[]=[];expect(collectMusicEvent('data: {"choices":[{"delta":{"audio":{"data":"SUQ"}}}]}',parts)).toBe(false);expect(collectMusicEvent('data: {"choices":[{"delta":{"audio":{"data":"z"}}}]}',parts)).toBe(false);expect(parts.join("")).toBe("SUQz");expect(collectMusicEvent("data: [DONE]",parts)).toBe(true);expect(()=>collectMusicEvent('data: {"error":{}}',parts)).toThrow();});
});
