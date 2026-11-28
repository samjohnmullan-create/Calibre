import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";
import { paged, reply } from "../common";
export default defineTool({
  name: "search_lore", title: "Find lore", description: "Find accessible lore by name in a world; hidden entries remain governed by your permissions.",
  inputSchema: { project_id: z.string().uuid().describe("World ID returned by list_worlds."), query: z.string().max(160).default("").describe("Part of an entry name; empty lists entries."), type: z.string().max(60).optional().describe("Optional exact lore type, such as character, settlement or road."), limit: z.number().int().min(1).max(100).default(30).describe("Maximum entries to return."), offset: z.number().int().min(0).max(10000).default(0).describe("Pagination offset.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ project_id, query, type, limit, offset }, ctx) => {
    const db = await supabaseForUser(ctx);
    let request = db.from("lore_entries").select("id,name,type,summary,start_year,end_year").eq("project_id", project_id);
    if (query) request = request.ilike("name", `%${query.replace(/[\\%_]/g, "\\$&")}%`);
    if (type !== undefined) request = request.eq("type", type);
    const { data, error } = await request.order("name").order("id").range(offset, offset + limit);
    if (error) throw new ToolError("Could not read lore for this world.");
    const { items, page } = paged(data, limit, offset);
    return reply({ entries: items.map(e => ({ id: e.id, world_id: project_id, object_type: "lore_entry", name: e.name, type: e.type, summary: e.summary, start_year: e.start_year, end_year: e.end_year })), page });
  },
});
