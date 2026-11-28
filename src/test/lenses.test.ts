import { describe, expect, it } from "vitest";
import { isRevealed, layerForTool, lensOf, inLens, toolAllowed } from "@/lib/ek/lenses";

const layers = [
  { id: "s", category: "settlements", locked: false },
  { id: "r", category: "infrastructure", locked: false },
  { id: "f", category: "fog", locked: false },
  { id: "c", category: "custom", locked: false },
];
describe("lenses", () => {
  it("roads layer only allows routes and markers", () => {
    expect(toolAllowed("infrastructure", "line")).toBe(true);
    expect(toolAllowed("infrastructure", "area")).toBe(false);
  });
  it("picking the route tool moves off the settlements layer to roads", () => {
    expect(layerForTool(layers, "line", "s", lensOf("all"))).toBe("r");
  });
  it("keeps the current layer when it allows the tool", () => {
    expect(layerForTool(layers, "marker", "s", lensOf("all"))).toBe("s");
  });
  it("fog lens drawing an area goes to the fog layer", () => {
    expect(layerForTool(layers, "area", "s", lensOf("fog"))).toBe("f");
  });
  it("economy lens hides arcana but keeps custom layers", () => {
    expect(inLens(lensOf("economy"), "magical")).toBe(false);
    expect(inLens(lensOf("economy"), "custom")).toBe(true);
  });
  it("points are revealed only inside a revealed area", () => {
    const sq = [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]] as [number, number][];
    expect(isRevealed([0.25, 0.25], [sq])).toBe(true);
    expect(isRevealed([0.8, 0.8], [sq])).toBe(false);
  });
});
