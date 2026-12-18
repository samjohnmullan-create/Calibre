// @vitest-environment node
import { describe, expect, it } from "vitest";
import { plannedWorldArtworkPrompt, ATLAS_TERRAIN_ONLY } from "@/lib/ek/world-artwork-prompt";
import { atlasBenchmarkPrompt, ATLAS_MAP_TEST_MODELS } from "@/lib/ek/ai/atlas-map-benchmark";
import { finalAtlasImagePrompt } from "@/lib/ek/ai/atlas-layer-image.server";
import { budgetArtworkPrompt, imagePromptBytes } from "@/lib/ek/ai/image-prompt-budget";
import { builtinStyle } from "@/lib/ek/map-styles";
import { makeWorldPlan } from "@/lib/ek/world-plan";

const styleRef = "builtin:painted";
const rules = {
  ...builtinStyle(styleRef)!.rules,
  notes: "Illustrate towns and castles beside the rivers.",
};
const plan = {
  ...makeWorldPlan(
    {
      lowlandM: 80,
      peaks: [],
      ridges: [],
      plateaus: [],
      rivers: [],
      lakes: [],
      biomes: [],
      notes: "",
      landmasses: [
        [
          { x: 0.15, y: 0.15 },
          { x: 0.85, y: 0.15 },
          { x: 0.85, y: 0.85 },
          { x: 0.15, y: 0.85 },
        ],
      ],
    },
    { north: 90, south: -90 },
    40000,
  ),
  polarSettings: { north: "land", south: "land" } as const,
};
const brief = "Draw towns on every shoreline.";

describe("Atlas terrain without settlement placements", () => {
  it.each([true, false])(
    "overrides settlement requests in lore, brief and style (globe=%s)",
    (globeMap) => {
      const prompt = plannedWorldArtworkPrompt({
        project: { name: "Coast", description: null },
        rules,
        styleRef,
        plan,
        brief,
        context: "Our capital is on a river.",
        globeMap,
      });
      expect(ATLAS_TERRAIN_ONLY).toMatch(/Do not add towns, cities, villages, buildings/);
      expect(prompt.indexOf(ATLAS_TERRAIN_ONLY)).toBeGreaterThan(prompt.indexOf("Our capital"));
      expect(prompt).toContain("Preserve the exact location");
    },
  );
  it("keeps fine orbital textures in world, globe, guided and comparison prompts", () => {
    const satellite = builtinStyle("builtin:satellite")!;
    const input = {
      project: { name: "Coast", description: null },
      rules: satellite.rules,
      styleRef: satellite.ref,
      plan,
      brief,
      context: "",
    };
    for (const prompt of [
      plannedWorldArtworkPrompt({ ...input, globeMap: false }),
      plannedWorldArtworkPrompt({ ...input, globeMap: true }),
      atlasBenchmarkPrompt(satellite.rules, brief, true, plan),
      finalAtlasImagePrompt(satellite.rules, brief, plan),
    ]) {
      expect(prompt).toContain("fine, low-contrast variation");
      expect(prompt).toContain("No individual trees, leaves, rocks, ripples");
      expect(prompt).toContain("Ocean fills all open water");
      expect(prompt).toContain("No black or transparent background");
      expect(prompt).toContain(ATLAS_TERRAIN_ONLY);
    }
    const photographic=finalAtlasImagePrompt(satellite.rules,brief,plan);
    expect(photographic).toContain("Output true-colour satellite photography");
    expect(photographic).not.toContain("polished cartographic illustration");
    const limited = finalAtlasImagePrompt(satellite.rules, "x".repeat(250), plan);
    expect(limited).toContain("No individual trees, leaves, rocks, ripples");
    expect(imagePromptBytes(limited)).toBeLessThanOrEqual(3500);
  });
  it("keeps terrain restrictions inside the model budget on guided and comparison renders", () => {
    const large = "🌏".repeat(500);
    const style = { ...rules, notes: large, linework: large, terrain: large, texture: large };
    for (const prompt of [
      atlasBenchmarkPrompt(style, large, true, plan),
      finalAtlasImagePrompt(style, large, plan),
    ]) {
      expect(prompt).toContain(ATLAS_TERRAIN_ONLY);
      expect(imagePromptBytes(prompt)).toBeLessThanOrEqual(3500);
      for (const model of ATLAS_MAP_TEST_MODELS)
        expect(budgetArtworkPrompt(prompt, prompt, model.id).prompt).toBe(prompt);
    }
  });
});
