import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, READ, reply, type JObj } from "../common";
const TABLES = ["lore_entries", "entity_relationships", "maps", "map_features", "manuscripts", "chapters", "calendars", "eras", "realms"] as const;
export default defineTool({
  name: "get_world_overview", title: "World overview",
  description: "Summarise one world: name, description, content counts per area and lore counts per category. Start here after list_worlds.",
  inputSchema: { project_id: worldIdArg }, annotations: READ,
  handler: async ({ project_id }, ctx) => {
    const { db, world } = await openWorld(ctx, project_id);
    const counts: JObj = {};
    await Promise.all(TABLES.map(async (t) => {
      const { count } = await db.from(t).select("id", { count: "exact", head: true }).eq("project_id", project_id);
      counts[t === "entity_relationships" ? "relationships" : t === "map_features" ? "map_placements" : t] = count ?? 0;
    }));
    const { count: events } = await db.from("lore_entries").select("id", { count: "exact", head: true }).eq("project_id", project_id).eq("type", "event");
    counts.timeline_events = events ?? 0;
    const { data: types } = await db.from("lore_entries").select("type").eq("project_id", project_id).limit(5000);
    const byType: JObj = {};
    for (const r of types ?? []) byType[r.type] = ((byType[r.type] as number) ?? 0) + 1;
    return reply({ world: { id: world.id, world_id: world.id, object_type: "world", name: world.name, description: world.description, template: world.template }, counts, lore_by_type: byType, next_tools: ["get_world_structure", "list_lore_entries", "list_maps", "list_timelines", "list_manuscripts"] });
  },
});
