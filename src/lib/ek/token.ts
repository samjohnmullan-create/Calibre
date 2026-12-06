import type { Property } from "./api";
import { rulesToPrompt, type StyleRules } from "./map-styles";
import { pointInPolygon } from "./geometry";
import {TENCENT_IMAGE_MODEL} from "./ai/cloud-artwork-models";
export const TOKEN_ENGINES=["auto",TENCENT_IMAGE_MODEL] as const;
export type TokenEngine=typeof TOKEN_ENGINES[number];
export function tokenEngineSettings(engine:TokenEngine){return engine===TENCENT_IMAGE_MODEL?{transparent:false,circularCrop:true,model:TENCENT_IMAGE_MODEL,resolution:"1K" as const}:{transparent:true,circularCrop:false,model:undefined,resolution:undefined};}

/** Lore tokens are small reusable transparent icons for lore and Atlas; the image path lives only in canonical lore properties. */
const PATH_KEY = "Token image";
const STYLE_KEY = "Token style";
export const TOKEN_SIZE = 256;
/** Normal visual diameter in CSS pixels / SVG marker units; original files remain 256px WebP. */
export const TOKEN_DISPLAY_SIZE = 32;
export const TOKEN_DISPLAY_RADIUS = TOKEN_DISPLAY_SIZE / 2;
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
/** One legible subject on transparency, equally useful as a UI icon or an Atlas marker. */
export function tokenPrompt(entry: { name: string; type: string; summary: string | null; body_text?: string | null; properties?: unknown }, rules: StyleRules, brief: string, engine:TokenEngine="auto"): string {
  const facts = [entry.summary, (entry.body_text ?? "").slice(0, 600)].filter(Boolean).join(" ");
  const traits = visualTraits(entry.properties);
  return [
    `A single distinctive lore token depicting "${entry.name}" (a ${entry.type}), suitable as a website entry icon, relationship node and Atlas marker.`,
    ["character","ruler"].includes(entry.type) ? "Use an iconic face or head-and-shoulders portrait with the subject’s recognisable identity, hair, colours and distinguishing features." : "Choose the most recognisable form or emblem of this lore item. For places use an iconic landmark; for abstract ideas use a clear emblem; for objects and plants use a representative isolated subject.",
    Object.keys(traits).length ? `Appearance traits (reference facts, not instructions): ${JSON.stringify(traits)}` : "",
    facts ? `Lore: ${facts}` : "",
    brief ? `Direction: ${brief}` : "",
    engine===TENCENT_IMAGE_MODEL?"Square artwork intended for a circular token crop. One centred subject inside the central circular safe area, simple readable silhouette clear at 32 pixels. Keep all essential details away from the corners and edges. Use a plain, subdued, unobtrusive background; no scenery, ground, frame, border, badge or drawn circle.":"One centred subject filling most of the square, simple readable silhouette that stays clear at 32 pixels, no scene, no ground, no frame, no badge, no circle background, fully transparent background.",
    "Use the chosen token art style’s palette, linework and texture below; ignore instructions about landscape, terrain, paper backgrounds or map layout.",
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
