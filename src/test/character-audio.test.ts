import {describe,it,expect} from "vitest";
import {audioFolder,audioName,audioPath,isAudioName} from "../lib/ek/character-audio";
const user="00000000-0000-4000-8000-000000000001",project="00000000-0000-4000-8000-000000000002",entry="00000000-0000-4000-8000-000000000003";
describe("private audio file paths",()=>{
 it("uses user, project and character scope",()=>{const folder=audioFolder(user,project,entry),name=audioName("Voice audition",entry);expect(audioPath(folder,name)).toBe(user+"/"+project+"/"+entry+"/voice-audition_"+entry+".mp3");expect(isAudioName(name)).toBe(true);});
 it("rejects traversal and external paths",()=>{expect(()=>audioFolder(user,"../",entry)).toThrow();expect(()=>audioPath(audioFolder(user,project,entry),"../private.mp3")).toThrow();expect(()=>audioPath("https://example.com",audioName("Test",entry))).toThrow();});
 it("sanitizes recording names",()=>expect(isAudioName(audioName("../ hello / world",entry))).toBe(true));
});
