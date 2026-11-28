import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, pageArgs, READ, reply, paged, namesFor, ref } from "../common";
export default defineTool({
  name: "list_map_lore_links", title: "Map lore links",
  description: "List which lore entries are placed on which maps. Give map_id for one map or entry_id to find every map an entry appears on.",
  inputSchema: { project_id: worldIdArg, map_id: z.string().uuid().optional().describe("Restrict to one map."), entry_id: z.string().uuid().optional().describe("Restrict to one lore entry."), ...pageArgs }, annotations: READ,
  handler: async ({ project_id, map_id, entry_id, limit, offset }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    let q = db.from("map_features").select("id,map_id,kind,lore_entry_id,label").eq("project_id", project_id).not("lore_entry_id", "is", null);
    if (map_id) q = q.eq("map_id", map_id);
    if (entry_id) q = q.eq("lore_entry_id", entry_id);
    const { data, error } = await q.order("id").range(offset, offset + limit);
    if (error) throw new Error("Could not read map links.");
    const { items, page } = paged(data, limit, offset);
    const [names, { data: maps }] = await Promise.all([namesFor(db, items.map((f) => f.lore_entry_id)), db.from("maps").select("id,name").eq("project_id", project_id).limit(500)]);
    const mapName = new Map((maps ?? []).map((m) => [m.id, m.name]));
    return reply({ links: items.map((f) => ({ placement_id: f.id, kind: f.kind, map: { id: f.map_id, name: mapName.get(f.map_id) ?? null }, lore_entry: ref(names, f.lore_entry_id), label: f.label })), page });
  },
});
