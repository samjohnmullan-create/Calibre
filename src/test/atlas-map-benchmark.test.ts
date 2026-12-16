import {describe,it,expect} from "vitest";
import {ATLAS_MAP_TEST_MODELS,atlasBenchmarkSettings,atlasBenchmarkPrompt,supportsAtlasBenchmark} from "@/lib/ek/ai/atlas-map-benchmark";
import {builtinStyle} from "@/lib/ek/map-styles";
import type {WorldPlan} from "@/lib/ek/world-plan";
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
  expect(prompt).toContain("ORBITAL SCALE");
  expect(prompt).toContain("Masks are broad zones, not giant objects");
  for(const m of ATLAS_MAP_TEST_MODELS){
   expect(imagePromptBytes(prompt)).toBeLessThanOrEqual(imagePromptBudget(m.id)??Infinity);
   expect(budgetArtworkPrompt(prompt,prompt,m.id).prompt).toBe(prompt);
  }
 });
 it("keeps orbital scale and a polar geography plan inside the tightest model budget",()=>{
  const style=builtinStyle("builtin:satellite")!.rules;
  const plan={spanKm:40000,landmasses:[[[.1,.1],[.9,.1],[.9,.9],[.1,.9]]],rivers:[],lakes:[],polarSettings:{north:"land",south:"land"}} as WorldPlan;
  const prompt=atlasBenchmarkPrompt({...style,notes:"🌏".repeat(500),terrain:"mountains ".repeat(500),linework:"detail ".repeat(500),texture:"water ".repeat(500)},"河川".repeat(500),true,plan,2048);
  expect(prompt).toContain("19.53 km per pixel");
  expect(prompt).toContain("No individual trees");
  expect(prompt).toContain("never a closer camera");
  expect(prompt).toContain("north pole:");
  expect(imagePromptBytes(prompt)).toBeLessThanOrEqual(3500);
 });
});
