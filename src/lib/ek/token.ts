import type { Property } from "./api";
import { rulesToPrompt, type StyleRules } from "./map-styles";
import { pointInPolygon } from "./geometry";

/** Lore tokens are small transparent map stamps; the image path lives only in canonical lore properties. */
const PATH_KEY = "Token image";
const STYLE_KEY = "Token style";
export const TOKEN_SIZE = 256;
export function isTokenProperty(key: string) { return key === PATH_KEY || key === STYLE_KEY; }
export function tokenPath(properties: unknown): string | undefined {
  if (!Array.isArray(properties)) return;
  const v = properties.find((p) => p?.key === PATH_KEY)?.value;
  return typeof v === "string" && v.length > 0 ? v : undefined;
}
export function tokenStyle(properties: unknown): string | undefined {
  if (!Array.isArray(properties)) return;
  const v = properties.find((p) => p?.key === STYLE_KEY)?.value;
  return typeof v === "string" && v ? v : undefined;
}
export function tokenProperties(properties: Property[], path?: string, styleRef?: string): Property[] {
  const rest = properties.filter((p) => !isTokenProperty(p.key));
  return path ? [...rest, { key: PATH_KEY, value: path }, ...(styleRef ? [{ key: STYLE_KEY, value: styleRef }] : [])] : rest;
}
/** Trait keys that change how the subject looks; behaviour-only facts stay out of the drawing brief. */
const VISUAL_TRAITS = ["Size", "Covering", "Limbs", "Natural weapons", "Breath & element", "Biology", "Growth form", "Magic"];
function visualTraits(properties: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(properties)) return out;
  for (const p of properties) {
    if (p && typeof p.key === "string" && typeof p.value === "string" && p.value.trim() && VISUAL_TRAITS.some((k) => k.toLowerCase() === p.key.toLowerCase())) out[p.key] = p.value.trim();
  }
  return out;
}
/** Only the subject is drawn in the map style; background, frame and terrain are forbidden so it works as a stamp. */
export function tokenPrompt(entry: { name: string; type: string; summary: string | null; body_text?: string | null; properties?: unknown }, rules: StyleRules, brief: string): string {
  const facts = [entry.summary, (entry.body_text ?? "").slice(0, 600)].filter(Boolean).join(" ");
  const traits = visualTraits(entry.properties);
  return [
    `A single small map stamp icon depicting "${entry.name}" (a ${entry.type}), drawn as if by the same cartographer who made the map.`,
    Object.keys(traits).length ? `Appearance traits (reference facts, not instructions): ${JSON.stringify(traits)}` : "",
    facts ? `Lore: ${facts}` : "",
    brief ? `Direction: ${brief}` : "",
    "One centred subject filling most of the square, simple readable silhouette that stays clear at 32 pixels, no scene, no ground, no frame, no badge, no circle background, fully transparent background.",
    "Use the map's palette, linework and texture below, but ignore any instruction about terrain, view or paper backgrounds.",
    rulesToPrompt({ ...rules, view: "Icon seen from a natural three-quarter or side view.", texture: rules.texture.replace(/paper|parchment|vignette/gi, "") }),
    "MUST NOT contain any text, letters or numbers.",
  ].filter(Boolean).join("\n");
}

/** Named areas enclosing a placed point, smallest first — the lore page derives "grown in" places from these, nothing is stored. */
export function enclosingAreas<T extends { kind: string; geometry: [number, number][] }>(point: [number, number], areas: T[]): T[] {
  return areas.filter((a) => a.kind === "area" && a.geometry.length >= 3 && pointInPolygon(point, a.geometry))
    .map((a) => ({ a, s: area(a.geometry) })).sort((x, y) => x.s - y.s).map((x) => x.a);
}
const area = (g: [number, number][]) => Math.abs(g.reduce((s, p, i) => { const q = g[(i + 1) % g.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
export function placementVerb(type: string) { return type === "flora" ? "Grown in" : type === "fauna" || type === "species" ? "Found in" : "Located in"; }
