// @vitest-environment node
import {describe,it,expect} from "vitest";
import {sceneSchema,emptyScene,newSceneMember,saveScene,readScene,sceneReferenceError,sceneEntry,scenePrompt,sceneReferenceDirection} from "@/lib/ek/scene-studio";
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222",c="33333333-3333-4333-8333-333333333333";
const plan={...emptyScene(),cast:[newSceneMember(a,0),newSceneMember(b,1)]};
describe("scene studio",()=>{
 it("stores plans and rejects repeated cast members",()=>{expect(readScene(saveScene([],plan))).toEqual(plan);expect(sceneSchema.safeParse({...plan,cast:[plan.cast[0],plan.cast[0]]}).success).toBe(false);});
 it("reserves reference capacity for each individual and the location",()=>{expect(sceneReferenceError({...plan,model:"x-ai/grok-imagine-image-2.0",cast:[...plan.cast,newSceneMember(c,2)],locationReference:true,locationId:a})).toContain("3 references");});
 it("rejects foreign or secret entries",()=>{const p={id:a,project_id:"w",name:"A",type:"character"};expect(sceneEntry([p],a,"w",["character"])).toEqual(p);expect(()=>sceneEntry([{...p,is_secret:true}],a,"w",["character"])).toThrow();expect(()=>sceneEntry([p],a,"other",["character"])).toThrow();});
 it("keeps named cast assignments separate",()=>{const prompt=scenePrompt(plan,[{name:"A",member:plan.cast[0],profile:"Green eyes"},{name:"B",member:plan.cast[1],profile:"Silver hair"}]);expect(prompt).toContain("Exactly 2 distinct");expect(prompt).toContain("CAST 1: A");expect(prompt).toContain("CAST 2: B");expect(sceneReferenceDirection([{path:"a",label:"Cast 1: A",kind:"scene-cast"},{path:"b",label:"Location",kind:"scene-location"}])).toContain("setting only");});
});
