import {describe,it,expect} from "vitest";
import {readPersonality,writePersonality,personalConversationContext,personalityEditorOwnsDeepField,personalityBaseline} from "../lib/ek/character-personality";
import {SPECIES_LINK_KEY} from "../lib/ek/visual-lore";
import {writeKnowledge,knowledgeSchema} from "../lib/ek/character-knowledge";
import {writeMemories,memorySchema} from "../lib/ek/character-memories";
import {deepKey,activePacks} from "../lib/ek/deep-dive";
const id="00000000-0000-4000-8000-000000000001",id2="00000000-0000-4000-8000-000000000002",id3="00000000-0000-4000-8000-000000000003";
describe("character personality and personal context",()=>{
 it("reuses the existing desire and psychology fields",()=>{
  const props=writePersonality([{key:"Desire",value:"Freedom"},{key:"Age",value:"30"}],deepKey("psychology","temper"),"Dry humour","character");
  expect(readPersonality(props).map(f=>f.value)).toEqual(["Freedom","Dry humour"]);
  expect(props).toContainEqual({key:"Age",value:"30"});
  expect(activePacks(props,"character")).toContain("psychology");
 });
 it("excludes future knowledge, private memory and objective event text",()=>{
  let props=writeKnowledge([{key:"Desire",value:"Freedom"},{key:"Secrets",value:"Author-only detail"}],[knowledgeSchema.parse({id,statement:"A rumour",state:"Heard a rumour",learnedYear:15})]);
  props=writeMemories(props,[memorySchema.parse({id:id2,title:"A private event",kind:"Personal memory",year:1,account:"Private account",emotion:"",effect:"",private:true}),memorySchema.parse({id:id3,title:"Witnessed event",kind:"Past event",year:2,eventId:id,account:"Personal perspective",emotion:"",effect:"",private:false})]);
  const subject={id,project_id:"world",type:"character",name:"Test",properties:props};
  const events=[{id,project_id:"world",type:"event",name:"Event",is_secret:false,summary:"Objective secret detail",properties:[],start_year:2}];
  const ctx=personalConversationContext(subject,events,"world",10);
  expect(ctx.personality).toEqual([]);expect(ctx.personalKnowledge).toEqual([]);expect(ctx.personalMemories).toHaveLength(1);
  expect(JSON.stringify(ctx)).not.toMatch(/Private account|Objective secret detail|Author-only detail/);
  expect(personalConversationContext(subject,events,"world",15).personalKnowledge[0]?.state).toBe("Heard a rumour");
  expect(()=>personalConversationContext(subject,events,"other",10)).toThrow();
 });
});


describe("personality field ownership",()=>{
 it("only reserves the exact duplicated individual fields",()=>{
  expect(personalityEditorOwnsDeepField("character","psychology","instincts")).toBe(true);
  expect(personalityEditorOwnsDeepField("ruler","psychology","compass")).toBe(true);
  expect(personalityEditorOwnsDeepField("species","psychology","instincts")).toBe(false);
  expect(personalityEditorOwnsDeepField("character","psychology","self")).toBe(false);
  expect(personalityEditorOwnsDeepField("character","psychology","desires")).toBe(false);
 });
 it("shows inherited tendencies without claiming them as personal beliefs",()=>{
  const key=deepKey("psychology","instincts");
  const props=[{key:SPECIES_LINK_KEY,value:id}];
  const entries=[{id,type:"species",name:"Moon folk",properties:[{key,value:"Curious"}]}];
  expect(personalityBaseline(props,key,entries)).toEqual({value:"Curious",source:"Moon folk"});
  expect(readPersonality(props)).toEqual([]);
  const own=writePersonality(props,key,"Cautious","character");
  expect(personalityBaseline(own,key,entries)).toBeNull();
  expect(readPersonality(own)[0]?.value).toBe("Cautious");
 });
 it("preserves the ability to shorten a pre-existing long deep-dive value",()=>{
  const key=deepKey("psychology","instincts");
  const props=[{key,value:"a".repeat(1500)}];
  expect(writePersonality(props,key,"b".repeat(1400),"character").find(p=>p.key===key)?.value.length).toBe(1400);
  expect(()=>writePersonality([],key,"a".repeat(1201),"character")).toThrow();
 });
});
