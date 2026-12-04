import {describe,it,expect} from "vitest";
import {PERSONALITY_FIELDS,writePersonalityHistory,personalityAtYear,personalConversationContext} from "@/lib/ek/character-personality";
import {recordedStageAtYear,saveLifeStage} from "@/lib/ek/character-evolution";
import {loadConversationArchive} from "@/lib/ek/character-conversation";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002";
const field=PERSONALITY_FIELDS[1].key;
const records=[{id:a,field,year:10,value:"Loyal"},{id:b,field,year:20,value:"Independent"}];
describe("historical character projection",()=>{
 it("uses only the latest dated trait for historical dialogue",()=>{const properties=writePersonalityHistory([{key:field,value:"Present day"}],records);expect(personalityAtYear(properties,5)).toEqual([]);expect(personalityAtYear(properties,15)[0]?.value).toBe("Loyal");expect(personalityAtYear(properties,20)[0]?.value).toBe("Independent");expect(personalityAtYear(properties)[0]?.value).toBe("Present day");expect(personalConversationContext({id:a,project_id:"world",type:"character",name:"Test",properties},[],"world",15).personality[0]?.value).toBe("Loyal");});
 it("rejects duplicate trait/year snapshots",()=>{expect(()=>writePersonalityHistory([],[records[0]!,{...records[0]!,id:b}])).toThrow();});
 it("never chooses a future or undated appearance",()=>{let p=saveLifeStage([],{id:a,name:"Youth",age:10,year:10,notes:"",changes:{}});p=saveLifeStage(p,{id:b,name:"Later",age:20,year:20,notes:"",changes:{}});expect(recordedStageAtYear(p,9)).toBeUndefined();expect(recordedStageAtYear(p,15)?.id).toBe(a);expect(recordedStageAtYear(p,20)?.id).toBe(b);});
 it("preserves selected model in exported conversation",()=>{const v={version:1,projectId:a,entryId:a,model:"auto",mode:"interview",year:10,history:[{role:"user",text:"Hello"},{role:"assistant",text:"Hi"}]};expect(loadConversationArchive(JSON.stringify(v),a,a)).toEqual(v);});
});
