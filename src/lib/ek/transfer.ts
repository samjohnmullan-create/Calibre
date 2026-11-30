/** World import/export helpers (pure, tested in src/test/transfer.test.ts). */
import { identitySlots } from "./character-identity";
import { OUTFIT_LIBRARY_KEY } from "./clothing";
export const BACKUP_TABLES = ["realms", "lore_types", "lore_entries", "entity_relationships", "calendars", "eras", "overlay_layers", "maps", "map_assets", "map_anchors", "map_features", "saved_views", "manuscripts", "chapters", "lore_gallery_images"] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];
export type Backup = { schema: string; schema_version: number; project?: { name?: string; template?: string; description?: string | null } } & Partial<Record<BackupTable, Record<string, unknown>[]>>;
type Prop = { key: string; value: string };

export function isBackup(x: unknown): x is Backup {
  return !!x && typeof x === "object" && ["everkindle.project", "forgeandink.project"].includes((x as Backup).schema);
}

const DROP = new Set(["search", "created_by", "updated_at"]);
const SELF_PARENT: Partial<Record<BackupTable, string>> = { realms: "parent_realm_id", maps: "parent_map_id" };

/** Copies a backup into another project: every ID gets a fresh UUID and every reference (FKs, mentions, rich-text links, style refs) follows it. */
export function remapBackup(b: Backup, projectId: string, opts: { existingTypeKeys?: string[]; newId?: () => string } = {}) {
  const newId = opts.newId ?? (() => crypto.randomUUID());
  const ids = new Map<string, string>();
  for (const t of BACKUP_TABLES) for (const r of b[t] ?? []) if (typeof r.id === "string") ids.set(r.id, newId());
  const swap = (v: unknown): unknown => typeof v === "string" ? ids.get(v) ?? v : Array.isArray(v) ? v.map(swap) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v;
  const taken = new Set(opts.existingTypeKeys ?? []);
  const out = {} as Record<BackupTable, Record<string, unknown>[]>;
  for (const t of BACKUP_TABLES) {
    let rows = (b[t] ?? []).filter((r) => t !== "map_assets" && t !== "lore_gallery_images").map((r) => {
      const row = swap(Object.fromEntries(Object.entries(r).filter(([k]) => !DROP.has(k)))) as Record<string, unknown>;
      row.project_id = projectId;
      // Private files stay in the source world's storage; links to them can't be read from another world.
      for (const k of ["image_path", "cover_path"]) if (k in row) row[k] = null;
      if (t === "lore_entries" && Array.isArray(row.properties)) row.properties = row.properties.filter(p => p?.key !== OUTFIT_LIBRARY_KEY && !identitySlots.some(slot => slot.key === p?.key));
      if (t === "calendars" && taken.size) row.is_default = false;
      return row;
    });
    if (t === "lore_types") rows = rows.filter((r) => !taken.has(String(r.key)));
    const parent = SELF_PARENT[t];
    if (parent) rows = sortParentsFirst(rows, parent);
    out[t] = rows;
  }
  return out;
}

function sortParentsFirst(rows: Record<string, unknown>[], key: string) {
  const done = new Set<unknown>(); const out: Record<string, unknown>[] = []; let left = rows;
  while (left.length) {
    const ready = left.filter((r) => !r[key] || done.has(r[key]) || !rows.some((o) => o.id === r[key]));
    if (!ready.length) { out.push(...left); break; }
    ready.forEach((r) => { done.add(r.id); out.push(r); });
    left = left.filter((r) => !ready.includes(r));
  }
  return out;
}

const props = (p: unknown): Prop[] => Array.isArray(p) ? (p as Prop[]).filter((x) => x && x.key) : [];
const yaml = (s: string) => /[:#\n"']/.test(s) ? JSON.stringify(s) : s;

/** One Markdown codex: YAML frontmatter per entry, @mentions as [[Wikilinks]]. */
export function toMarkdown(entries: { id: string; name: string; type: string; summary?: string | null; body_text?: string | null; properties?: unknown; tags?: string[] | null }[]) {
  const names = new Map(entries.map((e) => [e.id, e.name]));
  return entries.map((e) => {
    const fm = [`name: ${yaml(e.name)}`, `type: ${e.type}`, ...(e.summary ? [`summary: ${yaml(e.summary)}`] : []), ...(e.tags?.length ? [`tags: [${e.tags.map(yaml).join(", ")}]`] : []),
      ...props(e.properties).filter((p) => p.value).map((p) => `${yaml(p.key)}: ${yaml(p.value)}`)];
    const body = (e.body_text ?? "").replace(/@\[([^\]]+)\]\(([\w-]+)\)/g, (_m, n, id) => `[[${names.get(id) ?? n}]]`);
    return `---\n${fm.join("\n")}\n---\n\n# ${e.name}\n\n${body.trim()}\n`;
  }).join("\n");
}

export type ParsedNote = { name: string; type: string; summary: string; text: string; properties: Prop[] };
const unq = (s: string) => { const t = s.trim(); try { return t.startsWith('"') ? JSON.parse(t) : t; } catch { return t; } };

/** Reads Markdown notes: frontmatter blocks (as exported) or plain "# Heading" sections. */
export function parseMarkdown(src: string, fallbackType = "concept"): ParsedNote[] {
  const text = src.replace(/\r\n/g, "\n");
  const notes: ParsedNote[] = [];
  for (const m of text.matchAll(/^---\n([\s\S]*?)\n---\n([\s\S]*?)(?=^---\n|(?![\s\S]))/gm)) {
    const fm: Record<string, string> = {}; const extra: Prop[] = [];
    for (const line of m[1].split("\n")) { const i = line.indexOf(":"); if (i < 1) continue; const k = unq(line.slice(0, i)); const v = unq(line.slice(i + 1)); if (["name", "type", "summary", "tags"].includes(k)) fm[k] = v; else if (v) extra.push({ key: k, value: v }); }
    const body = m[2].replace(/^\s*#\s+.*\n/, "").trim();
    const name = fm.name || m[2].match(/^\s*#\s+(.+)/)?.[1]?.trim();
    if (name) notes.push({ name, type: fm.type || fallbackType, summary: fm.summary ?? "", text: body, properties: extra });
  }
  if (notes.length) return notes;
  for (const sec of text.split(/^#{1,2}\s+/m).slice(1)) {
    const [head, ...rest] = sec.split("\n"); const body = rest.join("\n").trim();
    if (head.trim()) notes.push({ name: head.trim(), type: fallbackType, summary: body.split("\n")[0]?.slice(0, 300) ?? "", text: body, properties: [] });
  }
  return notes;
}

/** Notes from an imported document: its headings or frontmatter, else the whole file as one note. */
export function documentNotes(src: string, fallbackName: string, fallbackType = "concept"): ParsedNote[] {
  const notes = parseMarkdown(src, fallbackType);
  if (notes.length) return notes;
  const text = src.replace(/\r\n/g, "\n").trim();
  if (!text) return [];
  return [{ name: fallbackName.trim() || "Imported notes", type: fallbackType, summary: text.split("\n")[0].slice(0, 300), text, properties: [] }];
}

/** Plain-text manuscript: book title, then each chapter in order. */
export function manuscriptText(books: { id: string; title: string; synopsis?: string | null; sort_order: number }[], chapters: { manuscript_id: string; title: string; content_text: string; sort_order: number }[]) {
  return [...books].sort((a, b) => a.sort_order - b.sort_order).map((b) => [`# ${b.title}`, b.synopsis ?? "", ...chapters.filter((c) => c.manuscript_id === b.id).sort((x, y) => x.sort_order - y.sort_order).map((c) => `## ${c.title}\n\n${c.content_text.trim()}`)].filter(Boolean).join("\n\n")).join("\n\n\n");
}
