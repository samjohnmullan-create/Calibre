// @vitest-environment node
import {expect,it} from "vitest";
import {BUILTIN_STYLES,isStyleRules,rulesToPrompt,builtinStyle,type StyleRules} from "@/lib/ek/map-styles";
import {globeSurfaceStyle,plannedWorldArtworkPrompt} from "@/lib/ek/world-artwork-prompt";
import {atlasBenchmarkPrompt} from "@/lib/ek/ai/atlas-map-benchmark";
import {atlasRenderPrompt} from "@/lib/ek/ai/atlas-render-prompt";
import {finalAtlasImagePrompt} from "@/lib/ek/ai/atlas-layer-image.server";
import {drawLandStylePrompt} from "@/lib/ek/ai/atlas-draw-request.server";
import {makeWorldPlan} from "@/lib/ek/world-plan";
import {tokenPrompt} from "@/lib/ek/token";
const style=builtinStyle("builtin:painted")!.rules;
const legacy:StyleRules={...style,palette:{land:"#aabbc1",water:"#aabbc2",ink:"#aabbc3",accent:"#aabbc4",paper:"#aabbc5"}};
const plan=makeWorldPlan({lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:"",landmasses:[[{x:.2,y:.2},{x:.8,y:.2},{x:.8,y:.8},{x:.2,y:.8}]]},{north:90,south:-90},40000);

it("has no built-in colour swatches, and reads both legacy and new custom rulebooks",()=>{
 expect(isStyleRules(legacy)).toBe(true);
 expect(isStyleRules(null)).toBe(false);
 for(const preset of BUILTIN_STYLES){
  expect(preset.rules.palette).toBeUndefined();
  expect(isStyleRules(preset.rules)).toBe(true);
  expect(rulesToPrompt(preset.rules)).toContain(preset.rules.linework);
  expect(rulesToPrompt(preset.rules)).not.toMatch(/#[0-9a-f]{6}/i);
 }
});

it("never forwards saved legacy style swatches to Atlas render paths",()=>{
 const compact=atlasRenderPrompt({full:"🌏".repeat(2000),model:"bytedance-seed/seedream-5-5",kind:"region",size:"1024x1024",styleRef:"custom",rules:legacy,brief:"Red dunes",globe:false,scale:"region",widthKm:20,guide:"Paint colours: #ff00ff dune placement guide."});
 expect(compact).not.toBeNull();
 expect(compact).toContain("#ff00ff");
 expect(compact).toContain("Red dunes");
 for(const prompt of [
  rulesToPrompt(legacy),
  globeSurfaceStyle(legacy,"custom"),
  plannedWorldArtworkPrompt({project:{name:"Annwn",description:null},rules:legacy,styleRef:"custom",plan,brief:"Red dunes",context:"",globeMap:true}),
  atlasBenchmarkPrompt(legacy,"Red dunes",true,plan),
  drawLandStylePrompt(legacy,"custom","precise"),
  finalAtlasImagePrompt(legacy,"Red dunes",plan),
  compact!,
  tokenPrompt({name:"Dune",type:"landmark",summary:"Red dunes"},legacy,""),
 ]){
  expect(prompt).not.toMatch(/#aabbc[1-5]/i);
  expect(prompt).not.toContain("MUST use this palette");
 }
 expect(compact).toContain(style.linework);
 expect(rulesToPrompt(legacy)).toContain(style.terrain);
});
