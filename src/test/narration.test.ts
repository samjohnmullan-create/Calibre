import {describe,it,expect} from "vitest";
import {narrationRequest,narrationSegments} from "../lib/ek/narration";
import {DEFAULT_VOICE,speechText} from "../lib/ek/character-voice";
const id="00000000-0000-4000-8000-000000000001";
describe("narration studio",()=>{
 it("accepts explicit narrator or saved character identity",()=>{const input={projectId:id,chapterId:id,text:"A tale begins."};expect(narrationRequest.safeParse({...input,speaker:{kind:"narrator",profile:DEFAULT_VOICE}}).success).toBe(true);expect(narrationRequest.safeParse({...input,speaker:{kind:"character",entryId:id}}).success).toBe(true);expect(narrationRequest.safeParse({...input,speaker:{kind:"character",entryId:"bad"}}).success).toBe(false);});
 it("rejects oversized generation and unknown speaker types",()=>{expect(narrationRequest.safeParse({projectId:id,chapterId:id,text:"x".repeat(301),speaker:{kind:"narrator",profile:DEFAULT_VOICE}}).success).toBe(false);expect(()=>narrationSegments("x ".repeat(1100),DEFAULT_VOICE)).toThrow();});
 it("preserves passage order and respects pronunciation expansion",()=>{const text="Aelthar went north. ".repeat(80).trim(),voice={...DEFAULT_VOICE,pronunciationRules:"Aelthar = Ayl thar"};const parts=narrationSegments(text,voice);expect(parts.join("")).toBe(text);expect(parts.every(p=>speechText(p,voice.pronunciationRules).length<=300)).toBe(true);});
});
