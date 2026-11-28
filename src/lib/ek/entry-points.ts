import type { Edge } from "./graph";

type DocNode = { type?: string; text?: string; attrs?: { label?: unknown }; content?: DocNode[] };
/** Readable text of a lore body with @mention names, leaving out secret sections so context never leaks spoilers. */
export function publicMentionText(doc: unknown): string {
  const parts: string[] = [];
  const walk = (n?: DocNode) => {
    if (!n || n.type === "secret") return;
    if (n.text) parts.push(n.text);
    if (n.type === "mention") parts.push(String(n.attrs?.label ?? ""));
    n.content?.forEach(walk);
    if (n.type === "paragraph" || n.type === "heading") parts.push(" ");
  };
  walk(doc as DocNode);
  return parts.join("").replace(/\s+/g, " ").trim();
}

/** The sentence around the first mention of any of the names, for "Mentioned in" context. Nothing is stored. */
export function mentionSnippet(text: string | null | undefined, names: string[], radius = 90): string | null {
  const body = (text ?? "").replace(/\s+/g, " ").trim();
  if (!body) return null;
  const lower = body.toLowerCase();
  let at = -1; let len = 0;
  for (const n of names.map((x) => x.trim()).filter(Boolean)) {
    const i = lower.indexOf(n.toLowerCase());
    if (i >= 0 && (at < 0 || i < at)) { at = i; len = n.length; }
  }
  if (at < 0) return null;
  let start = Math.max(0, at - radius); let end = Math.min(body.length, at + len + radius);
  // Snap to whole words so the context never opens or closes mid-word.
  if (start > 0) { const sp = body.indexOf(" ", start); start = sp >= 0 && sp < at ? sp + 1 : start; }
  if (end < body.length) { const sp = body.lastIndexOf(" ", end); end = sp > at + len ? sp : end; }
  return `${start > 0 ? "…" : ""}${body.slice(start, end).trim()}${end < body.length ? "…" : ""}`;
}

export type ChapterRole = "POV" | "Setting" | "Mentioned";
/** How an entry appears in a chapter: point of view, setting and/or @mention. */
export function chapterRoles(ch: { pov_character_id: string | null; location_id: string | null; mentions: string[] | null }, entryId: string): ChapterRole[] {
  const out: ChapterRole[] = [];
  if (ch.pov_character_id === entryId) out.push("POV");
  if (ch.location_id === entryId) out.push("Setting");
  if ((ch.mentions ?? []).includes(entryId)) out.push("Mentioned");
  return out;
}

/** Events this entry took part in or hosted, oldest first (undated last). Derived from canonical relationships. */
export function historyFor<E extends { id: string; type: string; start_year: number | null; end_year: number | null }>(entryId: string, rels: Edge[], lore: E[]): { event: E; rel: Edge; incoming: boolean }[] {
  const byId = new Map(lore.map((e) => [e.id, e]));
  const seen = new Set<string>();
  const out: { event: E; rel: Edge; incoming: boolean }[] = [];
  for (const r of rels) {
    const incoming = r.target_id === entryId;
    if (!incoming && r.source_id !== entryId) continue;
    const other = byId.get(incoming ? r.source_id : r.target_id);
    if (!other || other.type !== "event" || other.id === entryId || seen.has(other.id)) continue;
    seen.add(other.id); out.push({ event: other, rel: r, incoming });
  }
  return out.sort((a, b) => (a.event.start_year ?? Infinity) - (b.event.start_year ?? Infinity) || a.event.id.localeCompare(b.event.id));
}
