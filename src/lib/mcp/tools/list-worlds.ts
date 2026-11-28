import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";
import { paged, reply } from "../common";
export default defineTool({
  name: "list_worlds", title: "List worlds", description: "List worlds you own or have permission to read, with IDs for subsequent tools.",
  inputSchema: { limit: z.number().int().min(1).max(100).default(30).describe("Maximum worlds to return."), offset: z.number().int().min(0).max(10000).default(0).describe("Pagination offset.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ limit, offset }, ctx) => {
    const db = await supabaseForUser(ctx);
    const { data, error } = await db.from("projects").select("id,name,description,template,owner_id,updated_at").order("name").order("id").range(offset, offset + limit);
    if (error) throw new ToolError("Could not read your worlds.");
    const { items, page } = paged(data, limit, offset);
    const me = ctx.getUserId();
    return reply({ worlds: items.map(w => ({ id: w.id, world_id: w.id, object_type: "world", name: w.name, description: w.description, template: w.template, access: w.owner_id === me ? "owner" : "member", updated_at: w.updated_at })), page });
  },
});
