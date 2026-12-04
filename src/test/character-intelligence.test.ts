import {describe,it,expect} from "vitest";
import {writingCharacterContext} from "@/lib/ek/character-intelligence";
import {writeKnowledge,knowledgeSchema} from "@/lib/ek/character-knowledge";
import {writeMemories,memorySchema} from "@/lib/ek/character-memories";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",c="00000000-0000-4000-8000-000000000003";
const props=writeMemories(writeKnowledge([{key:"Desire",value:"Freedom"}],[knowledgeSchema.parse({id:a,statement:"A rumour",state:"Heard a rumour",learnedYear:5}),knowledgeSchema.parse({id:b,statement:"Future secret",state:"Knows",learnedYear:20})]),[memorySchema.parse({id:c,title:"Private memory",kind:"Personal memory",year:2,account:"Do not expose",emotion:"",effect:"",private:true})]);
const subject={id:a,name:"Aster",type:"character",project_id:"world",is_secret:false,properties:props};
describe("writing character perspective",()=>{
 it("keeps beliefs personal and filters future knowledge and private memory",()=>{const r=writingCharacterContext([subject],[],{projectId:"world",year:10,castIds:[],povId:a});expect(r[0]?.personalKnowledge[0]?.state).toBe("Heard a rumour");expect(r[0]?.personality).toEqual([]);expect(JSON.stringify(r)).not.toMatch(/Future secret|Do not expose/);});
 it("does not auto-include unrelated, excluded, secret or foreign characters",()=>{expect(writingCharacterContext([subject],[],{projectId:"world",castIds:[]})).toEqual([]);expect(writingCharacterContext([subject],[],{projectId:"world",castIds:[a],excludedIds:[a]})).toEqual([]);expect(writingCharacterContext([{...subject,is_secret:true}],[],{projectId:"world",castIds:[a]})).toEqual([]);expect(writingCharacterContext([subject],[],{projectId:"other",castIds:[a]})).toEqual([]);});
 it("prioritizes viewpoint and preserves a whole-record byte limit",()=>{const other={...subject,id:b,name:"Bram"};const r=writingCharacterContext([other,subject],[],{projectId:"world",castIds:[b,a],povId:a,maxBytes:800});expect(r[0]?.id).toBe(a);expect(new TextEncoder().encode(JSON.stringify(r)).length).toBeLessThanOrEqual(800);});
});
