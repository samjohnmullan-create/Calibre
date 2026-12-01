// @vitest-environment node
import {describe,it,expect} from "vitest";
import {emptyScene,newSceneMember,stagePlacement,updatePlacement,positionForPlacement,sceneSchema,scenePrompt,readStoryboard,writeStoryboard,sceneFingerprint} from "@/lib/ek/scene-studio";
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222";
const plan={...emptyScene(),cast:[newSceneMember(a,0)]};
describe("interactive scene stage",()=>{
 it("keeps old scene plans valid and defaults new environment fields",()=>{const {props,weather,timeOfDay,atmosphere,...legacy}=plan;const saved=sceneSchema.parse(legacy);expect(saved.props).toEqual([]);expect(saved.weather).toBe("Automatic");expect(stagePlacement(saved.cast[0])).toEqual({x:20,y:78,scale:100});});
 it("clamps positions and relative scales, maps stage coordinates to coarse zones",()=>{const p=updatePlacement(stagePlacement(plan.cast[0]),{x:200,y:-10,scale:250});expect(p).toEqual({x:95,y:5,scale:180});expect(positionForPlacement(p)).toBe("right background");});
 it("includes positioning, environment and props in the compiled prompt",()=>{const m={...plan.cast[0],placement:{x:70,y:22,scale:80}};const text=scenePrompt({...plan,weather:"Fog",timeOfDay:"Dawn"},[{name:"Hero",member:m,profile:"Green eyes"}],undefined,[{name:"Lantern",context:"Brass",placement:{x:40,y:70,scale:100},notes:"On table"}]);expect(text).toContain("70% from left");expect(text).toContain("weather Fog");expect(text).toContain("Lantern");expect(text).toContain("On table");});
 it("persists independent ordered snapshots and rejects duplicate IDs",()=>{const shot={id:b,name:"Arrival",plan};const p=writeStoryboard([],[shot]);expect(readStoryboard(p)).toEqual([shot]);expect(sceneFingerprint(readStoryboard(p)[0].plan)).toBe(sceneFingerprint(plan));expect(()=>writeStoryboard([],[shot,shot])).toThrow();});
});
