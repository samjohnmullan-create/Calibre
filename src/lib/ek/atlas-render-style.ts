import type { Brush } from "./atlas-drawing";

/** Nature should be interpreted by default. Precise is an explicit choice
 * to keep the editor's literal painted-material appearance. */
export type TerrainInterpretation = "natural" | "precise";
export function terrainInterpretation(value?: string | null): TerrainInterpretation {
  return value === "precise" ? "precise" : "natural";
}

export function preserveTerrainBrush(brush: Brush, mode: TerrainInterpretation) {
  return brush !== "erase" && (mode === "precise" || brush === "beach" || brush === "river" || brush === "lake");
}

/** Natural vegetation, rock and relief come from the generated artwork.
 * The lighter correction keeps narrow sand/water visible without flattening it. */
export function terrainCorrectionOpacity(mode: TerrainInterpretation) {
  return mode === "precise" ? 0.72 : 0.42;
}
