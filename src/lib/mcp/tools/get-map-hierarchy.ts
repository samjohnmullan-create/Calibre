import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, READ, reply, type J } from "../common";
export default defineTool({
  name: "get_map_hierarchy", title: "Map hierarchy",
  description: "Return the nested parent/child map tree for a world (world map down to regions and towns), up to 500 maps.",
  inputSchema: { project_id: worldIdArg }, annotations: READ,
  handler: async ({ project_id }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    const { data } = await db.from("maps").select("id,name,scale,span_km,parent_map_id,lore_entry_id,calibration_status").eq("project_id", project_id).limit(500);
    const rows = data ?? []; const ids = new Set(rows.map((r) => r.id));
    const build = (pid: string | null, d: number): J[] => d > 12 ? [] : rows.filter((r) => ((r.parent_map_id && ids.has(r.parent_map_id)) ? r.parent_map_id : null) === pid).map((r) => ({ id: r.id, object_type: "map", name: r.name, scale: r.scale, span_km: r.span_km === null ? null : Number(r.span_km), lore_entry_id: r.lore_entry_id, calibration_status: r.calibration_status, depth: d, children: build(r.id, d + 1) }));
    return reply({ world_id: project_id, map_count: rows.length, roots: build(null, 0) });
  },
});
