import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, READ, reply, type J } from "../common";
export default defineTool({
  name: "get_world_structure", title: "World structure",
  description: "Return a world's hierarchy: realms (nested planes/regions), the map tree with linked lore, books with chapter counts, calendars and eras. Bounded to 300 items per area.",
  inputSchema: { project_id: worldIdArg }, annotations: READ,
  handler: async ({ project_id }, ctx) => {
    const { db, world } = await openWorld(ctx, project_id);
    const [realms, maps, books, chapters, calendars, eras] = await Promise.all([
      db.from("realms").select("id,name,kind,parent_realm_id,coordinate_system,description").eq("project_id", project_id).limit(300),
      db.from("maps").select("id,name,parent_map_id,realm_id,lore_entry_id,scale").eq("project_id", project_id).limit(300),
      db.from("manuscripts").select("id,title,status,sort_order").eq("project_id", project_id).order("sort_order").limit(300),
      db.from("chapters").select("manuscript_id").eq("project_id", project_id).limit(5000),
      db.from("calendars").select("id,name,is_default,year_suffix").eq("project_id", project_id).limit(50),
      db.from("eras").select("id,name,calendar_id,start_year,end_year").eq("project_id", project_id).order("start_year").limit(300),
    ]);
    const tree = <T extends { id: string }>(rows: T[], parent: (r: T) => string | null, fmt: (r: T) => { [k: string]: J }): J[] => {
      const ids = new Set(rows.map((r) => r.id));
      const build = (pid: string | null, depth: number): J[] => depth > 12 ? [] : rows.filter((r) => (parent(r) && ids.has(parent(r)!) ? parent(r) : null) === pid).map((r) => ({ ...fmt(r), children: build(r.id, depth + 1) }));
      return build(null, 0);
    };
    const perBook = new Map<string, number>();
    for (const c of chapters.data ?? []) perBook.set(c.manuscript_id, (perBook.get(c.manuscript_id) ?? 0) + 1);
    return reply({
      world: { id: world.id, name: world.name },
      realms: tree(realms.data ?? [], (r) => r.parent_realm_id, (r) => ({ id: r.id, object_type: "realm", name: r.name, kind: r.kind, coordinate_system: r.coordinate_system, description: r.description })),
      maps: tree(maps.data ?? [], (m) => m.parent_map_id, (m) => ({ id: m.id, object_type: "map", name: m.name, scale: m.scale, realm_id: m.realm_id, lore_entry_id: m.lore_entry_id })),
      manuscripts: (books.data ?? []).map((b) => ({ id: b.id, object_type: "manuscript", title: b.title, status: b.status, chapter_count: perBook.get(b.id) ?? 0 })),
      calendars: (calendars.data ?? []).map((c) => ({ id: c.id, object_type: "calendar", name: c.name, is_default: c.is_default, year_suffix: c.year_suffix, eras: (eras.data ?? []).filter((e) => e.calendar_id === c.id).map((e) => ({ id: e.id, name: e.name, start_year: e.start_year, end_year: e.end_year })) })),
      eras_without_calendar: (eras.data ?? []).filter((e) => !e.calendar_id).map((e) => ({ id: e.id, name: e.name, start_year: e.start_year, end_year: e.end_year })),
    });
  },
});
