import { z } from "zod";
import { ToolError } from "@lovable.dev/mcp-js";
import type { Json } from "@/integrations/supabase/types";
import { BUILTIN_TYPES } from "@/lib/ek/lore-types";
import type { Db } from "./common";

export const loreFields = {
  name: z.string().trim().min(1).max(200),
  summary: z.string().max(4000),
  tags: z.array(z.string().trim().min(1).max(40)).max(40),
  properties: z.array(z.object({ key: z.string().trim().min(1).max(100), value: z.string().max(4000) })).max(60),
};
export function validateFacts(properties: { key: string; value: string }[]) {
  for (const p of properties) {
    if (p.key.trim().startsWith("_") || /path|url|image|banner|figure|artwork|overlay|clothing|sigil|portrait|token|culture|wardrobe/i.test(p.key)) {
      throw new ToolError("Use lore facts only; artwork and system properties cannot be changed by assistants.");
    }
  }
}
export async function validateType(db: Db, projectId: string, type: string) {
  if (BUILTIN_TYPES.some(t => t.key === type)) return;
  const { data, error } = await db.from("lore_types").select("id").eq("project_id", projectId).eq("key", type).maybeSingle();
  if (error || !data) throw new ToolError("Choose a built-in lore type or a custom type in this world.");
}
export function paragraphs(text: string): Json[] {
  return text.split(/\n\s*\n/).filter(s => s.trim()).map(s => ({ type: "paragraph", content: [{ type: "text", text: s.trim() }] }));
}
/** Append instead of replace: assistants never erase hidden sections or existing mentions. */
export function appendBody(body: Json | null, text: string): Json {
  const doc = body && typeof body === "object" && !Array.isArray(body) ? body : { type: "doc", content: [] };
  return { ...doc, content: [...(Array.isArray(doc.content) ? doc.content : []), ...paragraphs(text)] };
}
export function mergeFacts(existing: Json, incoming: { key: string; value: string }[]): Json {
  validateFacts(incoming);
  if (!Array.isArray(existing)) throw new ToolError("This entry uses an unsupported facts format; edit its facts in Forge & Ink.");
  const keys = new Set(incoming.map(p => p.key.toLowerCase()));
  return [...existing.filter(p => !(p && typeof p === "object" && !Array.isArray(p) && typeof p.key === "string" && keys.has(p.key.toLowerCase()))), ...incoming];
}