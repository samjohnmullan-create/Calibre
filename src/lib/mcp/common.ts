import { ToolError, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import { supabaseForUser } from "./supabase";
import { safeLoreText } from "./lore-text";

export type Db = Awaited<ReturnType<typeof supabaseForUser>>;
export type J = string | number | boolean | null | J[] | { [k: string]: J };
export type JObj = { [k: string]: J };

export const worldIdArg = z.string().uuid().describe("World ID returned by list_worlds.");
export const pageArgs = {
  limit: z.number().int().min(1).max(100).default(30).describe("Maximum results to return (1-100)."),
  offset: z.number().int().min(0).max(10000).default(0).describe("Pagination offset; use page.next_offset from a previous call."),
};
export const READ = { readOnlyHint: true, idempotentHint: true, openWorldHint: false } as const;

export function reply(payload: JObj) {
  return { content: [{ type: "text" as const, text: JSON.stringify(payload) }], structuredContent: payload };
}
/** Callers fetch limit + 1 rows so has_more is exact without a count query. */
export function paged<T>(rows: T[] | null | undefined, limit: number, offset: number) {
  const list = rows ?? [];
  const more = list.length > limit;
  return { items: list.slice(0, limit), page: { limit, offset, returned: Math.min(list.length, limit), has_more: more, next_offset: more ? offset + limit : null } as JObj };
}
export function fail(message: string): never { throw new ToolError(message); }
export const likeTerm = (q: string) => `%${q.replace(/[\\%_,()]/g, "\\$&")}%`;

export async function openWorld(ctx: ToolContext, projectId: string) {
  const db = await supabaseForUser(ctx);
  const { data, error } = await db.from("projects").select("id,name,description,template").eq("id", projectId).maybeSingle();
  if (error || !data) fail("World not found, or your account does not have access to it.");
  return { db, world: data };
}

const PRIVATE_KEY = /path|url|image|banner|figure|artwork|overlay|clothing|sigil|portrait|token|secret|private|memor(?:y|ies)|spoiler/i;
const privateKey=(key:string)=>key.trim().startsWith("_")||PRIVATE_KEY.test(key);
const PATHLIKE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/|^https?:\/\/|\.(png|jpe?g|webp|gif)$/i;
/** Drops artwork/storage references from structured lore properties, keeping authored facts. */
export function safeProps(value: Json | undefined, depth = 0): J {
  if (value === undefined || value === null || depth > 6) return null;
  if (typeof value === "string") return PATHLIKE.test(value) ? null : value.slice(0, 4000);
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.slice(0, 100).map((v) => safeProps(v, depth + 1)).filter((v) => v !== null);
  // Canonical lore uses an array of {key,value} records. Filter the semantic
  // key before inspecting values, including serialized private studio data.
  if (typeof value.key === "string" && "value" in value && privateKey(value.key)) return null;
  const out: JObj = {};
  for (const [k, v] of Object.entries(value)) {
    if (privateKey(k)) continue;
    const clean = safeProps(v, depth + 1);
    if (clean !== null && clean !== "") out[k] = clean;
  }
  return out;
}
export { safeLoreText };

export async function namesFor(db: Db, ids: (string | null | undefined)[]) {
  const unique = [...new Set(ids.filter((v): v is string => !!v))].slice(0, 500);
  const map = new Map<string, { name: string; type: string }>();
  if (!unique.length) return map;
  const { data } = await db.from("lore_entries").select("id,name,type").in("id", unique);
  for (const r of data ?? []) map.set(r.id, { name: r.name, type: r.type });
  return map;
}
export const ref = (names: Map<string, { name: string; type: string }>, id: string | null | undefined): J =>
  id ? (names.has(id) ? { id, name: names.get(id)!.name, type: names.get(id)!.type } : { id, name: null, type: null, available: false }) : null;

/** Summarises a normalised 0..1 [x,y] geometry without sending large vertex lists. */
export function shape(kind: string, geometry: Json): JObj {
  const pts = Array.isArray(geometry) ? geometry.filter((p): p is [number, number] => Array.isArray(p) && typeof p[0] === "number" && typeof p[1] === "number") as [number, number][] : [];
  if (!pts.length) return { vertex_count: 0, center: null };
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const r = (n: number) => Math.round(n * 10000) / 10000;
  const base: JObj = { vertex_count: pts.length, center: { x: r(xs.reduce((a, b) => a + b, 0) / pts.length), y: r(ys.reduce((a, b) => a + b, 0) / pts.length) } };
  if (pts.length > 1) base.bounds = { min_x: r(Math.min(...xs)), min_y: r(Math.min(...ys)), max_x: r(Math.max(...xs)), max_y: r(Math.max(...ys)) };
  if (kind === "point" || kind === "label" || pts.length === 1) base.position = { x: r(pts[0][0]), y: r(pts[0][1]) };
  return base;
}
