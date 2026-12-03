import {describe,it,expect} from "vitest";
import {directedVoice,supportedDeliveries} from "../lib/ek/audio-director";
import {DEFAULT_VOICE,type VoiceProfile} from "../lib/ek/character-voice";
import {sceneAudioPlan} from "../lib/ek/scene-narration";
import {narrationRequest} from "../lib/ek/narration";
const jane:VoiceProfile={...DEFAULT_VOICE,model:"mistralai/voxtral-mini-tts-2603",voice:"gb_jane_neutral",pronunciationRules:"Aelthar = Ayl thar"};
describe("Audio Director",()=>{
 it("preserves speaker identity and pronunciation",()=>{
  expect(directedVoice(jane,"sarcasm")).toEqual({...jane,voice:"gb_jane_sarcasm"});
  expect(jane.voice).toBe("gb_jane_neutral");
  expect(supportedDeliveries(jane)).toContain("curious");
 });
 it("rejects unsupported emotion or model rather than changing speaker",()=>{
  expect(()=>directedVoice(jane,"angry")).toThrow();
  expect(()=>directedVoice(DEFAULT_VOICE,"happy")).toThrow();
  expect(supportedDeliveries(DEFAULT_VOICE)).toEqual(["saved"]);
 });
 it("resolves each approved line without altering the saved profile",()=>{
  const plan=sceneAudioPlan([{id:1,kind:"dialogue",text:"Hello Aelthar",speaker:"jane",reason:"Author assigned",delivery:"sarcasm"}],DEFAULT_VOICE,[{id:"jane",name:"Jane",voice:jane}]);
  expect(plan[0]?.profile.voice).toBe("gb_jane_sarcasm");expect(plan[0]?.baseProfile.voice).toBe("gb_jane_neutral");expect(plan[0]?.delivery).toBe("sarcasm");
 });
 it("rejects fabricated delivery directions",()=>{
  const id="00000000-0000-4000-8000-000000000001";
  expect(narrationRequest.safeParse({projectId:id,chapterId:id,text:"Hello",speaker:{kind:"character",entryId:id},delivery:"unsupported"}).success).toBe(false);
 });
});
