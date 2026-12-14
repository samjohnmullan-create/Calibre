import { describe, expect, it } from "vitest";
import { adjacentAtlasImportStep, atlasImportSteps } from "@/lib/ek/atlas-import-steps";

describe("Atlas map save flow", () => {
  it("takes a generated top-level world directly from details to review and preserves the way back to its builder", () => {
    const steps = atlasImportSteps({ building: true, editing: false, needsImage: true, hasParent: false });
    expect(steps.map(step => step.id)).toEqual(["source", "details", "review"]);
    expect(steps[0].label).toBe("Map builder");
    expect(adjacentAtlasImportStep(steps, "details", 1)).toBe("review");
    expect(adjacentAtlasImportStep(steps, "details", -1)).toBe("source");
  });

  it("includes positioning and optional alignment only for nested maps", () => {
    const steps = atlasImportSteps({ building: false, editing: false, needsImage: true, hasParent: true });
    expect(steps.map(step => step.id)).toEqual(["source", "details", "position", "align", "review"]);
    expect(adjacentAtlasImportStep(steps, "details", 1)).toBe("position");
    expect(adjacentAtlasImportStep(steps, "review", -1)).toBe("align");
    expect(adjacentAtlasImportStep(steps, "align", 1)).toBe("review");
  });

  it("does not ask an existing map to upload its image again", () => {
    const steps = atlasImportSteps({ building: false, editing: true, needsImage: false, hasParent: false });
    expect(steps.map(step => step.id)).toEqual(["details", "review"]);
    expect(adjacentAtlasImportStep(steps, "details", -1)).toBe("details");
    expect(adjacentAtlasImportStep(steps, "review", 1)).toBe("review");
    expect(atlasImportSteps({ building: false, editing: true, needsImage: true, hasParent: false })[0].id).toBe("source");
  });

  it("removes nested-map pages when the user makes the map top-level again", () => {
    const steps = atlasImportSteps({ building: false, editing: true, needsImage: false, hasParent: false });
    expect(adjacentAtlasImportStep(steps, "details", 1)).toBe("review");
    expect(adjacentAtlasImportStep(steps, "review", -1)).toBe("details");
  });
});
