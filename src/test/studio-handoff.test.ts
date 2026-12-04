import {describe,it,expect} from "vitest";
import {audioToolFor,handoffId,handoffSubject,sceneUsesSubject} from "@/lib/ek/studio-handoff";
const id="12345678-1234-4234-8234-123456789012";
describe("studio handoff",()=>{
 it("accepts only UUID identifiers",()=>{expect(handoffId(id)).toBe(id);expect(handoffId("other")).toBeUndefined();expect(handoffId([id])).toBeUndefined();});
 it("chooses the existing audio tool",()=>{expect(audioToolFor("character")).toBe("voices");expect(audioToolFor("ruler")).toBe("voices");expect(audioToolFor("instrument")).toBe("instruments");expect(audioToolFor("settlement")).toBe("music");expect(audioToolFor("unknown")).toBeUndefined();});
 it("resolves only loaded entries from the active world",()=>{const entry={id,project_id:"world",type:"character"};expect(handoffSubject([entry],"world",id)).toBe(entry);expect(handoffSubject([entry],"other",id)).toBeUndefined();expect(handoffSubject([],"world",id)).toBeUndefined();});
 it("recognises existing lore mentions without creating new relationships",()=>{expect(sceneUsesSubject({properties:[],mentions:[id]},id)).toBe(true);expect(sceneUsesSubject({properties:[]},id)).toBe(false);});
});
