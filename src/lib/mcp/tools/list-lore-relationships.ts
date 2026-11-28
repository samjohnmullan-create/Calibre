import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { relLabel } from "@/lib/ek/lore-types";
import { openWorld, worldIdArg, pageArgs, READ, reply, paged, namesFor, ref } from "../common";
export default defineTool({
  name: "list_lore_relationships", title: "List relationships",
  description: "Page through all typed relationships between lore entries in a world (e.g. controls, connects, member_of), with source/target names and validity years.",
  inputSchema: { project_id: worldIdArg, rel_type: z.string().max(60).optional().describe("Only this relationship type."), ...pageArgs }, annotations: READ,
  handler: async ({ project_id, rel_type, limit, offset }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    let q = db.from("entity_relationships").select("id,source_id,target_id,rel_type,valid_from,valid_to,notes").eq("project_id", project_id);
    if (rel_type) q = q.eq("rel_type", rel_type);
    const { data, error } = await q.order("created_at").order("id").range(offset, offset + limit);
    if (error) throw new Error("Could not read relationships.");
    const { items, page } = paged(data, limit, offset);
    const names = await namesFor(db, items.flatMap((r) => [r.source_id, r.target_id]));
    return reply({ relationships: items.map((r) => ({ id: r.id, world_id: project_id, object_type: "relationship", rel_type: r.rel_type, label: relLabel(r.rel_type, false), inverse_label: relLabel(r.rel_type, true), source: ref(names, r.source_id), target: ref(names, r.target_id), valid_from: r.valid_from, valid_to: r.valid_to, notes: r.notes })), page });
  },
});
