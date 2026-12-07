import { z } from "zod";
import type { JSONContent } from "@tiptap/react";
import type { Property } from "./api";

export const LORE_REVIEW_MODELS = [
 {id:"deepseek/deepseek-v4.1-flash",label:"DeepSeek V4.1 Flash"},
 {id:"minimax/minimax-m3.1-flash",label:"MiniMax M3.1 Flash"},
 {id:"z-ai/glm-5.3-flash",label:"GLM 5.3 Flash"},
 {id:"moonshotai/kimi-k3.1-pro",label:"Kimi K3.1 Pro"},
] as const;
export const loreReviewModelSchema=z.enum(["auto",...LORE_REVIEW_MODELS.map(m=>m.id)] as const);
export type LoreReviewModel=z.infer<typeof loreReviewModelSchema>;
export const loreReviewScopeSchema=z.enum(["facts","full","revise"]);
export function reviewProperties(properties:Property[]):Property[]{return properties.filter(p=>!p.key.trim().startsWith("_")&&p.value.trim());}

const fact = z.object({ key: z.string(), value: z.string(), evidence: z.string() });
export const loreReviewSchema = z.object({
  summary: z.string(),
  sections: z.array(z.object({ heading: z.string(), text: z.string() })),
  facts: z.array(fact),
  mentions: z.array(z.object({ entryId: z.string(), name: z.string(), evidence: z.string() })),
  entries: z.array(z.object({ key: z.string(), name: z.string(), type: z.string(), summary: z.string(), text: z.string(), evidence: z.string() })),
  relationships: z.array(z.object({ source: z.string(), target: z.string(), type: z.string(), evidence: z.string() })),
  warnings: z.array(z.string()),
});
export const specialistChangeSchema=z.object({id:z.string().max(600),area:z.string().max(240),label:z.string().max(300),before:z.string().max(6000),value:z.string().max(2000),evidence:z.string().max(500)});
export const specialistReviewOutput=loreReviewSchema.extend({changes:z.array(z.object({id:z.string().max(600),value:z.string().max(2000),evidence:z.string().max(500)})).max(240)});
export type LoreReview = z.infer<typeof loreReviewSchema> & {changes?:z.infer<typeof specialistChangeSchema>[];coverage?:{areas:{name:string;targets:number}[];considered:number;unresolved:number;notes:string[]};contextSnapshot?:string};
export type ReviewSubject = { name: string; type: string; summary: string | null; properties: Property[]; body: JSONContent | null; tags?:string[] };

export function reviewChoiceIds(review:LoreReview):string[]{return [...new Set([...(review.sections.length?["organise"]:[]),...(review.summary.trim()?["summary"]:[]),...review.facts.map((_,i)=>"fact:"+i),...(review.changes??[]).map((_,i)=>"change:"+i),...review.mentions.map(m=>"mention:"+m.entryId),...review.entries.map(e=>e.key),...review.relationships.map((_,i)=>"rel:"+i)])];}

/** Only empty facts are filled; authored values remain authoritative. */
export function mergeReviewFacts(properties: Property[], facts: { key: string; value: string }[]): Property[] {
  const out = properties.map((p) => ({ ...p }));
  for (const f of facts) {
    const key = f.key.trim(); if (!key || key.startsWith("_") || !f.value.trim()) continue;
    const existing = out.find((p) => p.key.trim().toLowerCase() === key.toLowerCase());
    if (existing) { if (!existing.value.trim()) {existing.key=key;existing.value=f.value;} }
    else out.push({ key, value: f.value });
  }
  return out;
}

/** Replace whole names in text nodes only; preserve formatting and existing mention nodes. */
export function linkReviewNames(doc: JSONContent | null, entries: { id: string; name: string }[]): JSONContent | null {
  if (!doc || !entries.length) return doc;
  const names = [...entries].filter((e) => e.name.trim()).sort((a, b) => b.name.length - a.name.length);
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${names.map((e) => escape(e.name)).join("|")})(?![\\p{L}\\p{N}_])`, "giu");
  const walk = (node: JSONContent): JSONContent => ({ ...node, ...(node.content ? { content: node.content.flatMap((child) => {
    if (child.type !== "text" || !child.text) return [walk(child)];
    const parts: JSONContent[] = []; let cursor = 0;
    for (const match of child.text.matchAll(pattern)) {
      const index = match.index; const target = names.find((e) => e.name.toLowerCase() === match[0].toLowerCase());
      if (!target) continue;
      if (index > cursor) parts.push({ ...child, text: child.text.slice(cursor, index) });
      parts.push({ type: "mention", attrs: { id: target.id, label: target.name }, ...(child.marks ? { marks: child.marks } : {}) });
      cursor = index + match[0].length;
    }
    if (!cursor) return [child];
    if (cursor < child.text.length) parts.push({ ...child, text: child.text.slice(cursor) });
    return parts;
  }) } : {}) });
  return walk(doc);
}
export function reviewDocument(sections: LoreReview["sections"]): JSONContent {
  return { type: "doc", content: sections.flatMap((s) => [
    ...(s.heading.trim() ? [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: s.heading }] }] : []),
    ...s.text.split(/\n\s*\n/).filter((t) => t.trim()).map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
  ]) };
}