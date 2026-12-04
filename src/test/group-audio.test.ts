import {describe,it,expect} from "vitest";
import {groupAudioPlan} from "@/lib/ek/group-audio";
import {writeVoiceProfile,DEFAULT_VOICE} from "@/lib/ek/character-voice";
const person={id:"a",name:"Aster",type:"character",project_id:"world",is_secret:false,properties:writeVoiceProfile([],DEFAULT_VOICE)};
describe("group audio plan",()=>{
 it("preserves dialogue order and skips author directions",()=>{const r=groupAudioPlan([{speakerId:null,text:"Enter"},{speakerId:"a",text:"Hello"},{speakerId:"a",text:"Goodbye"}],[person],"world");expect(r.parts.map(p=>p.text)).toEqual(["Hello","Goodbye"]);expect(r.unavailable).toEqual([]);});
 it("reports missing, secret and foreign speakers instead of silently substituting",()=>{const h=[{speakerId:"a",text:"Hello"}];expect(groupAudioPlan(h,[{...person,is_secret:true}],"world").unavailable).toHaveLength(1);expect(groupAudioPlan(h,[person],"other").parts).toEqual([]);expect(groupAudioPlan(h,[{...person,properties:[]}],"world").unavailable).toHaveLength(1);});
});
