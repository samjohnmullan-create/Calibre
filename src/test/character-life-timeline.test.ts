import {describe,it,expect} from "vitest";
import {characterLifeTimeline,lifePerspectiveAt} from "@/lib/ek/character-life-timeline";
import {saveLifeStage} from "@/lib/ek/character-evolution";
import {writeMemories,memorySchema} from "@/lib/ek/character-memories";
import {writeKnowledge,knowledgeSchema} from "@/lib/ek/character-knowledge";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",c="00000000-0000-4000-8000-000000000003";
const properties=writeKnowledge(writeMemories(saveLifeStage([],{id:a,name:"Youth",age:10,year:10,notes:"",changes:{}}),[memorySchema.parse({id:b,title:"Later memory",kind:"Personal memory",year:20,account:"Later",emotion:"",effect:"",private:false}),memorySchema.parse({id:c,title:"Private",kind:"Personal memory",year:5,account:"Hidden",emotion:"",effect:"",private:true})]),[knowledgeSchema.parse({id:a,statement:"Rumour",state:"Believes",learnedYear:15})]);
const subject={id:a,project_id:"world",type:"character",name:"Aster",properties,is_secret:false,start_year:0,end_year:50};
describe("character life timeline",()=>{
 it("combines records in chronological order without assuming birth or death",()=>{const rows=characterLifeTimeline(subject,[],"world");expect(rows.map(r=>r.year)).toEqual([0,5,10,15,20,50]);expect(rows[0]?.title).toBe("Recorded active period begins");expect(rows[1]?.excluded).toBe(true);});
 it("previews historical knowledge, memories and recorded appearance",()=>{const r=lifePerspectiveAt(subject,[],"world",15);expect(r?.stage?.name).toBe("Youth");expect(r?.knowledge).toHaveLength(1);expect(r?.memories).toEqual([]);expect(lifePerspectiveAt(subject,[],"world",21)?.memories).toHaveLength(1);});
 it("rejects foreign or unavailable perspectives",()=>{expect(characterLifeTimeline(subject,[],"other")).toEqual([]);expect(lifePerspectiveAt(subject,[],"world",51)).toBeNull();expect(lifePerspectiveAt(subject,[],"world",1.5)).toBeNull();});
});
