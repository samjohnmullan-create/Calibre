import {describe,it,expect} from "vitest";
import {knowledgeAtYear,knowledgeSchema,readKnowledge,writeKnowledge,KNOWLEDGE_KEY} from "../lib/ek/character-knowledge";
const id="00000000-0000-4000-8000-000000000001";
const record=knowledgeSchema.parse({id,statement:"The king survived",state:"Heard a rumour",learnedYear:12,source:"A letter"});
describe("character knowledge",()=>{
 it("preserves unrelated properties and personal beliefs",()=>{
  const other={key:"Age",value:"30"};
  const props=writeKnowledge([other],[record]);
  expect(props).toContainEqual(other);
  expect(readKnowledge(props)).toEqual([record]);
  expect(readKnowledge(writeKnowledge(props,[]))).toEqual([]);
 });
 it("excludes future and undated knowledge in historical mode",()=>{
  const undated={...record,id:"00000000-0000-4000-8000-000000000002",learnedYear:undefined};
  expect(knowledgeAtYear([record,undated],11)).toEqual([]);
  expect(knowledgeAtYear([record,undated],12)).toEqual([record]);
  expect(knowledgeAtYear([record,undated])).toHaveLength(2);
 });
 it("rejects duplicates and invalid records",()=>{
  expect(()=>writeKnowledge([],[record,record])).toThrow();
  expect(knowledgeSchema.safeParse({...record,state:"Truth"}).success).toBe(false);
  expect(readKnowledge([{key:KNOWLEDGE_KEY,value:"broken"}])).toEqual([]);
 });
});
