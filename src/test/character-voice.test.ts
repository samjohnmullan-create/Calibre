import {describe,it,expect} from "vitest";
import {DEFAULT_VOICE,voiceProfileSchema,writeVoiceProfile,readVoiceProfile,speechRequest} from "../lib/ek/character-voice";
describe("character voice profile",()=>{
 it("preserves existing lore and the provider identity",()=>{const old=[{key:"Age",value:"40"}];const next=writeVoiceProfile(old,DEFAULT_VOICE);expect(next).toContainEqual(old[0]);expect(readVoiceProfile(next)).toEqual(DEFAULT_VOICE);expect(readVoiceProfile(old)).toBeNull();});
 it("rejects unsupported provider and voice combinations",()=>{expect(voiceProfileSchema.safeParse({...DEFAULT_VOICE,voice:"invalid"}).success).toBe(false);expect(voiceProfileSchema.safeParse({...DEFAULT_VOICE,model:"custom"}).success).toBe(false);});
 it("sends only supported speech settings and bounded text",()=>{expect(speechRequest({...DEFAULT_VOICE,description:"Deep",pronunciation:"notes"}," hello ")).toEqual({model:DEFAULT_VOICE.model,voice:DEFAULT_VOICE.voice,input:"hello",response_format:"mp3"});expect(()=>speechRequest(DEFAULT_VOICE,"a".repeat(301))).toThrow();});
});
