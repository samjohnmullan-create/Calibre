import type { MapRow } from "./api";
import type { Affine, Pt } from "./geometry";

export function mapChain(maps: MapRow[], id: string): MapRow[] {
  const chain: MapRow[] = []; const seen = new Set<string>();
  let cur = maps.find((m) => m.id === id);
  while (cur && !seen.has(cur.id)) { seen.add(cur.id); chain.unshift(cur); cur = cur.parent_map_id ? maps.find((m) => m.id === cur!.parent_map_id) : undefined; }
  return chain;
}
export function childrenOf(maps: MapRow[], id: string | null) { return maps.filter((m) => m.parent_map_id === id); }
export function coverageOf(m: MapRow): Pt[] | null { return Array.isArray(m.coverage) && m.coverage.length >= 3 ? (m.coverage as unknown as Pt[]) : null; }
export function transformOf(m: MapRow): Affine | null { return Array.isArray(m.transform) && m.transform.length === 6 ? (m.transform as unknown as Affine) : null; }
/** Descendant ids, used to stop a map being made a child of itself. */
export function descendants(maps: MapRow[], id: string): Set<string> {
  const out = new Set<string>([id]); let grew = true;
  while (grew) { grew = false; for (const m of maps) if (m.parent_map_id && out.has(m.parent_map_id) && !out.has(m.id)) { out.add(m.id); grew = true; } }
  return out;
}
