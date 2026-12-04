import {describe,it,expect} from "vitest";
import {audioToolFor,requestedAudioTool,handoffId,handoffSubject,sceneUsesSubject,seedSceneFromContext,initialScenePlan,readSceneSeed} from "@/lib/ek/studio-handoff";
const id="12345678-1234-4234-8234-123456789012";
describe("studio handoff",()=>{
 it("accepts only UUID identifiers",()=>{expect(handoffId(id)).toBe(id);expect(handoffId("other")).toBeUndefined();expect(handoffId([id])).toBeUndefined();});
 it("chooses the existing audio tool",()=>{expect(audioToolFor("character")).toBe("voices");expect(audioToolFor("ruler")).toBe("voices");expect(audioToolFor("instrument")).toBe("instruments");expect(audioToolFor("settlement")).toBe("music");expect(audioToolFor("unknown")).toBeUndefined();});
 it("resolves only loaded entries from the active world",()=>{const entry={id,project_id:"world",type:"character"};expect(handoffSubject([entry],"world",id)).toBe(entry);expect(handoffSubject([entry],"other",id)).toBeUndefined();expect(handoffSubject([],"world",id)).toBeUndefined();});
 it("recognises existing lore mentions without creating new relationships",()=>{expect(sceneUsesSubject({properties:[],mentions:[id]},id)).toBe(true);expect(sceneUsesSubject({properties:[]},id)).toBe(false);});
});

describe("scene context bridge",()=>{
 const person={id,project_id:"world",type:"character",is_secret:false,cover_path:"face.png"};
 const place={id:"12345678-1234-4234-8234-123456789013",project_id:"world",type:"settlement",is_secret:false};
 it("prefills an Atlas location without requiring or saving a cast",()=>{const props=seedSceneFromContext([person,place],"world",{subjectId:place.id});const plan=initialScenePlan(props,[person,place],"world");expect(plan.locationId).toBe(place.id);expect(plan.cast).toEqual([]);expect(sceneUsesSubject({properties:props},place.id)).toBe(true);});
 it("carries explicit mentions, year, location and chapter references",()=>{const props=seedSceneFromContext([person,place],"world",{passage:"@["+"Hero"+"]("+id+") arrives.",locationId:place.id,year:12,bookId:place.id,chapterId:id});const plan=initialScenePlan(props,[person,place],"world");expect(plan.cast[0]?.entryId).toBe(id);expect(plan.direction).toBe("Hero arrives.");expect(plan.year).toBe(12);expect(readSceneSeed(props).chapterId).toBe(id);});
 it("does not add secret or cross-project entries and rechecks access when opening",()=>{const props=seedSceneFromContext([person,place],"world",{castIds:[id],locationId:place.id});const plan=initialScenePlan(props,[{...person,is_secret:true},{...place,project_id:"other"}],"world");expect(plan.cast).toEqual([]);expect(plan.locationId).toBeUndefined();});
 it("rejects oversized directions instead of silently truncating",()=>{expect(()=>seedSceneFromContext([],"world",{passage:"a".repeat(1801)})).toThrow();});
});

it("supports explicit sound handoffs without changing the existing default tools",()=>{expect(requestedAudioTool("settlement","sounds")).toBe("sounds");expect(requestedAudioTool("settlement",undefined)).toBe("music");expect(requestedAudioTool("character","sounds")).toBe("voices");expect(requestedAudioTool(undefined,"sounds")).toBe("sounds");expect(requestedAudioTool("unknown","sounds")).toBeUndefined();});

import {entryStudioActions} from "@/lib/ek/studio-handoff";
it("routes character themes explicitly into music while retaining default voice and preparation handoffs",()=>{expect(requestedAudioTool("character","music")).toBe("music");expect(requestedAudioTool("character",undefined)).toBe("voices");expect(entryStudioActions("character",[]).map(a=>a.id)).toEqual(["voice","music","scenes"]);expect(entryStudioActions("flora",[])[0]?.studio).toBe("herbalist");expect(entryStudioActions("artefact",[{key:"_wardrobe_asset_kind",value:"garment"}]).some(a=>a.studio==="alchemist")).toBe(false);});
