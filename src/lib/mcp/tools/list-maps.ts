import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";
import { paged, reply } from "../common";
export default defineTool({
  name: "list_maps", title: "List maps", description: "Read map hierarchy and calibrated scales in a world without returning private images or storage paths.",
  inputSchema: { project_id: z.string().uuid().describe("World ID."), limit: z.number().int().min(1).max(100).default(30).describe("Maximum maps to return."), offset: z.number().int().min(0).max(10000).default(0).describe("Pagination offset.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ project_id, limit, offset }, ctx) => {
    const db = await supabaseForUser(ctx);
    const { data, error } = await db.from("maps").select("id,name,description,parent_map_id,lore_entry_id,realm_id,scale,span_km,width,height,calibration_status,updated_at").eq("project_id", project_id).order("name").order("id").range(offset, offset + limit);
    if (error) throw new ToolError("Could not read maps for this world.");
    const { items, page } = paged(data, limit, offset);
    return reply({ maps: items.map(m => ({ id: m.id, world_id: project_id, object_type: "map", name: m.name, updated_at: m.updated_at, description: m.description, parent_map_id: m.parent_map_id, lore_entry_id: m.lore_entry_id, realm_id: m.realm_id, scale: m.scale, span_km: m.span_km === null ? null : Number(m.span_km), width_px: m.width, height_px: m.height, calibration_status: m.calibration_status })), page });
  },
});
