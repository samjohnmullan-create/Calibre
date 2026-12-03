import {describe,it,expect} from "vitest";
import {DEFAULT_VOICE,voiceProfileSchema,writeVoiceProfile,readVoiceProfile,speechRequest,speechText,splitSpeech,VOICE_MODELS,voiceLabel,parseSpeechCatalog,SPEECH_DEFAULT} from "../lib/ek/character-voice";
describe("character voice profile",()=>{
 it("preserves existing lore and the provider identity",()=>{const old=[{key:"Age",value:"40"}];const next=writeVoiceProfile(old,DEFAULT_VOICE);expect(next).toContainEqual(old[0]);expect(readVoiceProfile(next)).toEqual(DEFAULT_VOICE);expect(readVoiceProfile(old)).toBeNull();});
 it("rejects unsupported provider and voice combinations",()=>{expect(voiceProfileSchema.safeParse({...DEFAULT_VOICE,voice:"invalid"}).success).toBe(false);expect(voiceProfileSchema.safeParse({...DEFAULT_VOICE,model:"custom"}).success).toBe(false);});
 it("sends only supported speech settings and bounded text",()=>{expect(speechRequest({...DEFAULT_VOICE,description:"Deep",pronunciation:"notes"}," hello ")).toEqual({model:DEFAULT_VOICE.model,voice:DEFAULT_VOICE.voice,input:"hello",response_format:"mp3"});expect(()=>speechRequest(DEFAULT_VOICE,"a".repeat(301))).toThrow();});
});

describe("expressive voices and pronunciation",()=>{
 it("retains all documented Voxtral 2 voice variants",()=>{
  expect(VOICE_MODELS["mistralai/voxtral-mini-tts-2603"]).toHaveLength(30);
  expect(voiceProfileSchema.safeParse({...DEFAULT_VOICE,model:"mistralai/voxtral-mini-tts-2603",voice:"gb_jane_sarcasm"}).success).toBe(true);
  expect(voiceLabel("gb_jane_sarcasm")).toBe("Jane · UK English · Sarcasm");
 });
 it("substitutes whole words once, without modifying unrelated words",()=>{
  expect(speechText("Aelthar met AELTHAR and Aeltharian.","Aelthar = Ayl thar")).toBe("Ayl thar met Ayl thar and Aeltharian.");
  expect(speechText("Aelthar", "Aelthar = Nyreth\nNyreth = Nye reth")).toBe("Nyreth");
 });
 it("rejects malformed rules and excessive expanded text",()=>{
  expect(()=>speechText("Hello","hello = <tag>")).toThrow();
  expect(()=>speechText("Hello","hello = heh\nHELLO = hay")).toThrow();
  expect(()=>speechText("x ".repeat(100),"x = long word")).toThrow();
 });
});

describe("spoken reply segments",()=>{
 it("keeps text in order and respects the provider limit",()=>{
  const text="Aelthar travelled far. ".repeat(50).trim();
  const profile={...DEFAULT_VOICE,pronunciationRules:"Aelthar = Ayl thar"};
  const parts=splitSpeech(text,profile);
  expect(parts.join("")).toBe(text);
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.every(p=>speechText(p,profile.pronunciationRules).length<=300)).toBe(true);
 });
 it("does not truncate long words silently",()=>expect(()=>splitSpeech("x".repeat(301),DEFAULT_VOICE)).toThrow());
});

describe("live speech discovery",()=>{
 it("only admits catalogued speech models and supported voices",()=>{
  const entry={id:"elevenlabs/eleven-v4",name:"Eleven v4",architecture:{output_modalities:["speech"]},supported_voices:["george","george"]};
  expect(parseSpeechCatalog({data:[entry,{...entry,id:"unlisted/model"},{...entry,id:"hexgrad/kokoro-82m",architecture:{output_modalities:["text"]}}]})).toEqual([{id:entry.id,label:entry.name,voices:["george"]}]);
 });
 it("omits the voice for documented Fish default adapters",()=>{
  const id="fish-audio/drama-3";expect(parseSpeechCatalog({data:[{id,name:"Drama 3",architecture:{output_modalities:["speech"]},supported_voices:null}]}))[0]?.voices).toEqual([SPEECH_DEFAULT]);
  expect(speechRequest({...DEFAULT_VOICE,model:id,voice:SPEECH_DEFAULT},"Hi")).not.toHaveProperty("voice");
 });
});
