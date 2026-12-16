// Strict style rulebooks for AI-generated maps. Built-ins live in code; custom and
// map-derived styles are rows in `map_styles`. A map's `style_ref` is "builtin:<key>" or a style row id.
export interface StyleRules {
  palette: { land: string; water: string; ink: string; accent: string; paper: string };
  linework: string;
  terrain: string;
  typography: "none" | "minimal";
  texture: string;
  view: string;
  forbidden: string[];
  notes: string;
}
export interface StyleDef { ref: string; name: string; rules: StyleRules; version: number; builtin: boolean }

const TOP_DOWN = "Strictly flat orthographic top-down view, no perspective tilt, no horizon, no border frame, no compass rose, no legend, no cartouche.";
const NO_TEXT = ["any text, letters, numbers or labels", "watermarks or signatures"];

export const BUILTIN_STYLES: StyleDef[] = [
  { ref: "builtin:parchment", name: "Antique parchment ink", version: 1, builtin: true, rules: {
    palette: { land: "#d9c49a", water: "#b8c2b0", ink: "#3b2a1a", accent: "#8a3b23", paper: "#e8d8b4" },
    linework: "Fine sepia pen lines of even weight; coastlines with 2-3 thin parallel ripple lines offshore; hatching for shading.",
    terrain: "Mountains as small hand-inked side-profile peaks with hatched east faces; forests as clusters of tiny round tree symbols; marsh as short horizontal tufts; rivers as single tapering ink lines.",
    typography: "none", texture: "Aged parchment grain, faint stains, soft vignette at the far edges only.", view: TOP_DOWN,
    forbidden: [...NO_TEXT, "photographic textures", "saturated colours", "3D rendering", "drop shadows"], notes: "" } },
  { ref: "builtin:painted", name: "Painted fantasy atlas", version: 1, builtin: true, rules: {
    palette: { land: "#9fb27a", water: "#3f6f8f", ink: "#2b2b2b", accent: "#c8913a", paper: "#e9e1cc" },
    linework: "Soft painted edges with a thin dark outline on coasts; no hard vector strokes.",
    terrain: "Illustrated painted mountains with light from the north-west; lush painted forest canopies; sandy deserts with dune ripples; shallow water lighter near coasts.",
    typography: "none", texture: "Subtle brush texture, gentle light, no heavy vignette.", view: TOP_DOWN,
    forbidden: [...NO_TEXT, "photographic realism", "neon colours", "visible UI"], notes: "" } },
  { ref: "builtin:topographic", name: "Topographic relief", version: 1, builtin: true, rules: {
    palette: { land: "#cfd8b6", water: "#a9c8de", ink: "#4a4a40", accent: "#a0522d", paper: "#f2efe6" },
    linework: "Thin brown contour lines at regular intervals; blue hairline rivers; clean coastlines.",
    terrain: "Hypsometric tints from green lowlands to tan and white highlands with soft hillshading from the north-west; forests as light green tint, no tree icons.",
    typography: "none", texture: "Clean, no paper texture.", view: TOP_DOWN,
    forbidden: [...NO_TEXT, "pictorial icons", "painterly brushwork"], notes: "" } },
  { ref: "builtin:modern", name: "Clean modern cartographic", version: 1, builtin: true, rules: {
    palette: { land: "#ecebe4", water: "#b9d3e3", ink: "#5b6470", accent: "#d08a3b", paper: "#ecebe4" },
    linework: "Crisp uniform vector-like strokes; simplified coastlines; roads as thin light lines.",
    terrain: "Flat fills only: forests as muted green, deserts as pale sand, mountains as subtle grey shading; no icons.",
    typography: "none", texture: "None, perfectly flat.", view: TOP_DOWN,
    forbidden: [...NO_TEXT, "textures", "hand-drawn wobble", "gradients beyond subtle hillshade"], notes: "" } },
  { ref: "builtin:sketch", name: "Hand-drawn sketch", version: 1, builtin: true, rules: {
    palette: { land: "#f4f1ea", water: "#dde6ea", ink: "#2f2f2f", accent: "#8c6a3f", paper: "#f4f1ea" },
    linework: "Graphite pencil lines with slight wobble; light cross-hatching for shading.",
    terrain: "Sketched mountain chevrons, scribbled tree clumps, wavy pencil rivers.",
    typography: "none", texture: "Off-white sketchbook paper grain.", view: TOP_DOWN,
    forbidden: [...NO_TEXT, "colour fills beyond pale washes", "digital gradients"], notes: "" } },
  { ref: "builtin:satellite", name: "Satellite-like realism", version: 3, builtin: true, rules: {
    palette: { land: "#6b7a4a", water: "#1f3f5a", ink: "#000000", accent: "#c9b98a", paper: "#1f3f5a" },
    linework: "No drawn lines at all; boundaries are natural.",
    terrain: "Photoreal orbital terrain. At world and continental scales use fine, low-contrast variation. No individual trees, leaves, rocks, ripples or repeating tiles at these scales.",
    typography: "none", texture: "Ocean fills all open water to the edges, blue depths to shallows. No black or transparent background. Dark green canopies, ochre deserts, snowy peaks, sediment in river mouths.", view: "Strictly nadir (straight down) orbital view of the supplied fictional planet, no curvature, no frame. Never invent features or substitute real-world geography.",
    forbidden: [...NO_TEXT, "drawn borders", "icons", "painterly style"], notes: "" } },
];
export const DEFAULT_STYLE_REF = "builtin:parchment";

export function builtinStyle(ref: string | null | undefined) { return BUILTIN_STYLES.find((s) => s.ref === ref) ?? null; }

/** The single place where style rules become prompt text. */
export function rulesToPrompt(r: StyleRules): string {
  return [
    "STYLE RULES — follow exactly:",
    `MUST use this palette: land ${r.palette.land}, water ${r.palette.water}, ink ${r.palette.ink}, accent ${r.palette.accent}, paper/background ${r.palette.paper}.`,
    `MUST use this linework: ${r.linework}`,
    `MUST draw terrain like this: ${r.terrain}`,
    `MUST use this texture and lighting: ${r.texture}`,
    `MUST use this view: ${r.view}`,
    r.typography === "none" ? "MUST NOT contain any text or lettering." : "Text only as tiny unobtrusive marks; prefer none.",
    `MUST NOT include: ${r.forbidden.join("; ")}.`,
    r.notes ? `Additional rules: ${r.notes}` : "",
  ].filter(Boolean).join("\n");
}

export function isStyleRules(x: unknown): x is StyleRules {
  const r = x as StyleRules;
  return !!r && typeof r === "object" && !!r.palette && typeof r.linework === "string" && typeof r.terrain === "string" && Array.isArray(r.forbidden);
}
