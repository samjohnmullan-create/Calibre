import {describe,it,expect} from "vitest";
import {ATLAS_MAP_TEST_MODELS,atlasBenchmarkSettings,atlasBenchmarkPrompt,supportsAtlasBenchmark} from "@/lib/ek/ai/atlas-map-benchmark";
import {builtinStyle} from "@/lib/ek/map-styles";
import {imagePromptBytes,imagePromptBudget,budgetArtworkPrompt} from "@/lib/ek/ai/image-prompt-budget";
describe("fixed world map comparisons",()=>{
 it("supports only known candidates and standard native aspect ratios",()=>{
  for(const model of ATLAS_MAP_TEST_MODELS){
   expect(atlasBenchmarkSettings(model.id,"2048x1024")?.aspectRatio).toBe("2:1");
   expect(atlasBenchmarkSettings(model.id,"1536x1024")?.aspectRatio).toBe("3:2");
   expect(atlasBenchmarkSettings(model.id,"4096x2048")).toBeNull();
   expect(atlasBenchmarkSettings(model.id,"__proto__")).toBeNull();
  }
  expect(atlasBenchmarkSettings("unknown","2048x1024")).toBeNull();
  expect(supportsAtlasBenchmark("4096x2048")).toBe(false);
 });
 it("keeps the same shared prompt within every model's local budget",()=>{
  const style=builtinStyle("builtin:painted")!.rules;
  const prompt=atlasBenchmarkPrompt({...style,notes:"🌏".repeat(300),terrain:"mountains ".repeat(500)},"河川".repeat(500),true);
  expect(prompt).toContain("2:1 equirectangular");
  expect(prompt).toContain("every coastline, island, lake, river course");
  for(const m of ATLAS_MAP_TEST_MODELS){
   expect(imagePromptBytes(prompt)).toBeLessThanOrEqual(imagePromptBudget(m.id)??Infinity);
   expect(budgetArtworkPrompt(prompt,prompt,m.id).prompt).toBe(prompt);
  }
 });
});
