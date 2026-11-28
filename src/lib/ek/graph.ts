// Pure layouts for the relationship web, family trees and lore containment tree.
// All derive from canonical relationships; nothing here is stored.
export interface Edge { source_id: string; target_id: string; rel_type: string; valid_from?: number | null; valid_to?: number | null }
export interface Pt { x: number; y: number }

/** Relationship active in `year` (null year = always). */
export function activeIn(e: Edge, year: number | null): boolean {
  if (year === null) return true;
  return (e.valid_from ?? -Infinity) <= year && (e.valid_to ?? Infinity) >= year;
}

/** Deterministic force layout in a width×height box. */
export function forceLayout(ids: string[], edges: Edge[], width = 1000, height = 700, iterations = 250): Record<string, Pt> {
  const n = ids.length; const pos: Record<string, Pt> = {};
  const cx = width / 2, cy = height / 2, r0 = Math.min(width, height) * 0.38;
  ids.forEach((id, i) => { const a = (i / Math.max(1, n)) * Math.PI * 2; pos[id] = { x: cx + r0 * Math.cos(a), y: cy + r0 * Math.sin(a) }; });
  if (n < 2) { if (n === 1) pos[ids[0]] = { x: cx, y: cy }; return pos; }
  const k = Math.sqrt((width * height) / n) * 0.6;
  const links = edges.filter((e) => pos[e.source_id] && pos[e.target_id] && e.source_id !== e.target_id);
  let t = width / 10;
  for (let it = 0; it < iterations; it++) {
    const d: Record<string, Pt> = {}; ids.forEach((id) => (d[id] = { x: 0, y: 0 }));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = pos[ids[i]], b = pos[ids[j]]; let dx = a.x - b.x, dy = a.y - b.y;
      let dist = Math.hypot(dx, dy); if (dist < 0.01) { dx = 0.01 * (i - j); dy = 0.01; dist = Math.hypot(dx, dy); }
      const f = (k * k) / dist; d[ids[i]].x += (dx / dist) * f; d[ids[i]].y += (dy / dist) * f; d[ids[j]].x -= (dx / dist) * f; d[ids[j]].y -= (dy / dist) * f;
    }
    for (const e of links) {
      const a = pos[e.source_id], b = pos[e.target_id]; const dx = a.x - b.x, dy = a.y - b.y; const dist = Math.max(0.01, Math.hypot(dx, dy));
      const f = (dist * dist) / k; d[e.source_id].x -= (dx / dist) * f; d[e.source_id].y -= (dy / dist) * f; d[e.target_id].x += (dx / dist) * f; d[e.target_id].y += (dy / dist) * f;
    }
    for (const id of ids) {
      const p = pos[id], v = d[id]; v.x += (cx - p.x) * 0.02 * k / 50; v.y += (cy - p.y) * 0.02 * k / 50;
      const m = Math.max(0.01, Math.hypot(v.x, v.y)); p.x += (v.x / m) * Math.min(m, t); p.y += (v.y / m) * Math.min(m, t);
      p.x = Math.min(width - 30, Math.max(30, p.x)); p.y = Math.min(height - 30, Math.max(30, p.y));
    }
    t = Math.max(1, t * 0.97);
  }
  return pos;
}

export interface FamilyNode { id: string; generation: number; x: number; spouses: string[] }
export const FAMILY_RELS = new Set(["parent_of", "adoptive_parent_of", "married_to", "formerly_married_to", "betrothed_to", "sibling_of", "half_sibling_of"]);
const PARENT_RELS = new Set(["parent_of", "adoptive_parent_of"]);
const SPOUSE_RELS = new Set(["married_to", "formerly_married_to", "betrothed_to"]);
const SIBLING_RELS = new Set(["sibling_of", "half_sibling_of"]);
/** Generational layout from parent/spouse/sibling edges, rooted on the family of `focus`. */
export function familyLayout(focus: string, edges: Edge[]): { nodes: FamilyNode[]; parentLinks: [string, string][]; marriages: [string, string][]; siblings: [string, string][] } {
  const parentsOf = new Map<string, Set<string>>(), childrenOf = new Map<string, Set<string>>(), spouses = new Map<string, Set<string>>(), sibs = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, v: string) => { if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(v); };
  for (const e of edges) {
    if (PARENT_RELS.has(e.rel_type)) { add(childrenOf, e.source_id, e.target_id); add(parentsOf, e.target_id, e.source_id); }
    if (SPOUSE_RELS.has(e.rel_type)) { add(spouses, e.source_id, e.target_id); add(spouses, e.target_id, e.source_id); }
    if (SIBLING_RELS.has(e.rel_type)) { add(sibs, e.source_id, e.target_id); add(sibs, e.target_id, e.source_id); }
  }
  const gen = new Map<string, number>([[focus, 0]]); const queue = [focus];
  while (queue.length) {
    const id = queue.shift()!; const g = gen.get(id)!;
    const visit = (o: string, og: number) => { if (!gen.has(o)) { gen.set(o, og); queue.push(o); } };
    parentsOf.get(id)?.forEach((p) => visit(p, g - 1)); childrenOf.get(id)?.forEach((c) => visit(c, g + 1)); spouses.get(id)?.forEach((s) => visit(s, g)); sibs.get(id)?.forEach((s) => visit(s, g));
  }
  const rows = new Map<number, string[]>();
  [...gen.entries()].sort((a, b) => a[1] - b[1]).forEach(([id, g]) => { if (!rows.has(g)) rows.set(g, []); rows.get(g)!.push(id); });
  // keep spouses adjacent
  for (const [g, list] of rows) {
    const out: string[] = [];
    for (const id of list) { if (out.includes(id)) continue; out.push(id); spouses.get(id)?.forEach((s) => { if (gen.get(s) === g && !out.includes(s)) out.push(s); }); }
    rows.set(g, out);
  }
  const nodes: FamilyNode[] = [];
  for (const [g, list] of rows) list.forEach((id, i) => nodes.push({ id, generation: g, x: i - (list.length - 1) / 2, spouses: [...(spouses.get(id) ?? [])].filter((s) => gen.has(s)) }));
  const parentLinks: [string, string][] = []; const marriages: [string, string][] = []; const siblings: [string, string][] = [];
  for (const e of edges) {
    if (!gen.has(e.source_id) || !gen.has(e.target_id)) continue;
    if (PARENT_RELS.has(e.rel_type)) parentLinks.push([e.source_id, e.target_id]);
    if (SPOUSE_RELS.has(e.rel_type)) marriages.push([e.source_id, e.target_id]);
    if (SIBLING_RELS.has(e.rel_type) && gen.get(e.source_id) === gen.get(e.target_id)) siblings.push([e.source_id, e.target_id]);
  }
  return { nodes, parentLinks, marriages, siblings };
}

export interface TreeNode { id: string; children: TreeNode[] }
/** Containment tree from `located_within` (source inside target). Cycles are broken; roots are uncontained entries. */
export function containmentTree(ids: string[], edges: Edge[]): TreeNode[] {
  const set = new Set(ids); const parent = new Map<string, string>();
  for (const e of edges) if (e.rel_type === "located_within" && set.has(e.source_id) && set.has(e.target_id) && e.source_id !== e.target_id && !parent.has(e.source_id)) parent.set(e.source_id, e.target_id);
  // break cycles
  for (const id of ids) { const seen = new Set([id]); let p = parent.get(id); while (p) { if (seen.has(p)) { parent.delete(id); break; } seen.add(p); p = parent.get(p); } }
  const kids = new Map<string, string[]>(); for (const [c, p] of parent) { if (!kids.has(p)) kids.set(p, []); kids.get(p)!.push(c); }
  const build = (id: string): TreeNode => ({ id, children: (kids.get(id) ?? []).map(build) });
  return ids.filter((id) => !parent.has(id)).map(build);
}

/** Outward "located within" chain, nearest container first (a town → its region → its kingdom). Cycle-safe and bounded. */
export function ancestry(id: string, edges: Edge[], max = 6): string[] {
  const out: string[] = []; const seen = new Set([id]);
  let cur = id;
  while (out.length < max) {
    const up = edges.find((e) => e.rel_type === "located_within" && e.source_id === cur && !seen.has(e.target_id));
    if (!up) break;
    out.push(up.target_id); seen.add(up.target_id); cur = up.target_id;
  }
  return out;
}
