import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, pageArgs, READ, reply, paged } from "../common";
export default defineTool({
  name: "list_lore_entries", title: "List lore entries",
  description: "Page through a world's lore entries, optionally filtered by type or tag, sorted by name. Returns IDs, summaries, tags and years; use get_lore_entry for full text.",
  inputSchema: { project_id: worldIdArg, type: z.string().max(60).optional().describe("Exact lore type key, e.g. character, settlement, event."), tag: z.string().max(80).optional().describe("Only entries carrying this exact tag."), ...pageArgs }, annotations: READ,
  handler: async ({ project_id, type, tag, limit, offset }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    let q = db.from("lore_entries").select("id,name,type,summary,tags,start_year,end_year,realm_id,updated_at").eq("project_id", project_id);
    if (type) q = q.eq("type", type);
    if (tag) q = q.contains("tags", [tag]);
    const { data, error } = await q.order("name").order("id").range(offset, offset + limit);
    if (error) throw new Error("Could not read lore entries.");
    const { items, page } = paged(data, limit, offset);
    return reply({ entries: items.map((e) => ({ id: e.id, world_id: project_id, object_type: "lore_entry", name: e.name, type: e.type, summary: e.summary, tags: e.tags, start_year: e.start_year, end_year: e.end_year, realm_id: e.realm_id, updated_at: e.updated_at })), page });
  },
});
