import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { BUILTIN_TYPES } from "@/lib/ek/lore-types";
import { openWorld, worldIdArg, READ, reply } from "../common";
export default defineTool({
  name: "audit_world_links", title: "Check world consistency",
  description: "Read-only consistency report for a world: orphaned lore (no relationships, mentions or map placements), mentions/chapter links pointing at missing or inaccessible entries, lore types without a category definition, maps not linked to lore, events without years or ending before they start, and chapters whose year falls outside known eras. Reports findings only; never fixes anything. Scans up to 3000 entries.",
  inputSchema: { project_id: worldIdArg }, annotations: READ,
  handler: async ({ project_id }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    const [lore, rels, feats, types, maps, chapters, eras] = await Promise.all([
      db.from("lore_entries").select("id,name,type,mentions,start_year,end_year").eq("project_id", project_id).limit(3000),
      db.from("entity_relationships").select("source_id,target_id,valid_from,valid_to,id").eq("project_id", project_id).limit(5000),
      db.from("map_features").select("lore_entry_id").eq("project_id", project_id).not("lore_entry_id", "is", null).limit(10000),
      db.from("lore_types").select("key").eq("project_id", project_id).limit(500),
      db.from("maps").select("id,name,lore_entry_id,parent_map_id").eq("project_id", project_id).limit(500),
      db.from("chapters").select("id,title,manuscript_id,mentions,pov_character_id,location_id,year").eq("project_id", project_id).limit(2000),
      db.from("eras").select("start_year,end_year").eq("project_id", project_id).limit(300),
    ]);
    const L = lore.data ?? []; const ids = new Set(L.map((e) => e.id));
    const linked = new Set<string>();
    for (const r of rels.data ?? []) { linked.add(r.source_id); linked.add(r.target_id); }
    for (const f of feats.data ?? []) if (f.lore_entry_id) linked.add(f.lore_entry_id);
    for (const e of L) for (const m of e.mentions ?? []) { linked.add(m); linked.add(e.id); }
    for (const c of chapters.data ?? []) for (const m of [...(c.mentions ?? []), c.pov_character_id, c.location_id]) if (m) linked.add(m);
    const missing = (id: string | null) => !!id && !ids.has(id);
    const typeKeys = new Set([...(types.data ?? []).map((t) => t.key), ...BUILTIN_TYPES.map((b) => b.key)]);
    const E = eras.data ?? [];
    const cap = <T,>(a: T[]) => a.slice(0, 100);
    const findings = {
      orphaned_entries: cap(L.filter((e) => e.type !== "world" && !linked.has(e.id)).map((e) => ({ id: e.id, name: e.name, type: e.type }))),
      broken_mentions: cap(L.flatMap((e) => (e.mentions ?? []).filter(missing).map((m) => ({ entry_id: e.id, entry_name: e.name, missing_id: m })))),
      relationships_to_missing_entries: cap((rels.data ?? []).filter((r) => missing(r.source_id) || missing(r.target_id)).map((r) => ({ relationship_id: r.id }))),
      relationships_with_reversed_years: cap((rels.data ?? []).filter((r) => r.valid_from !== null && r.valid_to !== null && r.valid_to < r.valid_from).map((r) => ({ relationship_id: r.id, valid_from: r.valid_from, valid_to: r.valid_to }))),
      types_without_category_definition: [...new Set(L.map((e) => e.type))].filter((k) => !typeKeys.has(k)),
      maps_without_lore_link: cap((maps.data ?? []).filter((m) => !m.lore_entry_id).map((m) => ({ id: m.id, name: m.name, is_root: !m.parent_map_id }))),
      maps_linked_to_missing_lore: cap((maps.data ?? []).filter((m) => missing(m.lore_entry_id)).map((m) => ({ id: m.id, name: m.name }))),
      events_without_year: cap(L.filter((e) => e.type === "event" && e.start_year === null).map((e) => ({ id: e.id, name: e.name }))),
      events_ending_before_start: cap(L.filter((e) => e.start_year !== null && e.end_year !== null && e.end_year < e.start_year).map((e) => ({ id: e.id, name: e.name, start_year: e.start_year, end_year: e.end_year }))),
      chapters_with_unresolved_lore: cap((chapters.data ?? []).map((c) => ({ chapter_id: c.id, title: c.title, manuscript_id: c.manuscript_id, unresolved: [...(c.mentions ?? []), c.pov_character_id, c.location_id].filter(missing) as string[] })).filter((c) => c.unresolved.length)),
      chapters_outside_eras: E.length ? cap((chapters.data ?? []).filter((c) => c.year !== null && !E.some((a) => a.start_year <= c.year! && (a.end_year === null || a.end_year >= c.year!))).map((c) => ({ chapter_id: c.id, title: c.title, year: c.year }))) : [],
    };
    return reply({ world_id: project_id, scanned: { lore_entries: L.length, relationships: rels.data?.length ?? 0, maps: maps.data?.length ?? 0, chapters: chapters.data?.length ?? 0 }, findings, note: "Missing can also mean hidden from your role. Each list is capped at 100 items. This checks stored data only, not whether the app's screens work." });
  },
});
