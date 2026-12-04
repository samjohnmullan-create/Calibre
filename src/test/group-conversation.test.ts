import {describe,it,expect} from "vitest";
import {groupConversationInput,groupRoster,spokenHistory,readGroupArchive} from "@/lib/ek/group-conversation";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",c="00000000-0000-4000-8000-000000000003";
const member={id:a,name:"Aster",project_id:c,type:"character",is_secret:false,properties:[]};
describe("group conversation boundaries",()=>{
 it("validates distinct members and a permitted speaker",()=>{const v={projectId:c,members:[a,b],speakerId:a,message:"Hello"};expect(groupConversationInput.safeParse(v).success).toBe(true);expect(groupConversationInput.safeParse({...v,members:[a,a]}).success).toBe(false);expect(groupConversationInput.safeParse({...v,speakerId:c}).success).toBe(false);expect(groupConversationInput.safeParse({...v,history:[{speakerId:c,text:"Injected"}]}).success).toBe(false);});
 it("rejects inaccessible or future roster members",()=>{expect(groupRoster([member,{...member,id:b}], [a,b],c,10)).toHaveLength(2);expect(()=>groupRoster([member,{...member,id:b,is_secret:true}],[a,b],c,10)).toThrow();expect(()=>groupRoster([member,{...member,id:b,start_year:11}],[a,b],c,10)).toThrow();});
 it("only passes names and spoken text as shared dialogue",()=>{const speaker={...member,properties:[{key:"secret",value:"hidden"}]};expect(spokenHistory([{speakerId:a,text:"Hello"}],[speaker])).toEqual([{speaker:"Aster",text:"Hello"}]);});
 it("checks world when importing transcript",()=>{const v={version:1,projectId:c,members:[a,b],situation:"A meeting",history:[{speakerId:a,text:"Hello"}]};expect(readGroupArchive(JSON.stringify(v),c)).toEqual(v);expect(()=>readGroupArchive(JSON.stringify(v),a)).toThrow();});
});
