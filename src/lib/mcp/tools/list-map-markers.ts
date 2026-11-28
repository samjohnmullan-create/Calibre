import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, pageArgs, READ, reply, paged, namesFor, ref, shape } from "../common";
export default defineTool({
  name: "list_map_markers", title: "List map placements",
  description: "Page through markers, areas, routes and labels placed on one map, with normalised 0..1 positions/bounds, layer, linked lore entry and validity years.",
  inputSchema: { project_id: worldIdArg, map_id: z.string().uuid().describe("Map ID."), kind: z.string().max(30).optional().describe("Only this placement kind, e.g. point, polygon, line, label."), ...pageArgs }, annotations: READ,
  handler: async ({ project_id, map_id, kind, limit, offset }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    let q = db.from("map_features").select("id,kind,label,note,geometry,layer_id,lore_entry_id,valid_from,valid_to").eq("project_id", project_id).eq("map_id", map_id);
    if (kind) q = q.eq("kind", kind);
    const { data, error } = await q.order("sort").order("id").range(offset, offset + limit);
    if (error) throw new Error("Could not read map placements.");
    const { items, page } = paged(data, limit, offset);
    const [{ data: layers }, names] = await Promise.all([
      db.from("overlay_layers").select("id,name,category").eq("project_id", project_id).limit(300),
      namesFor(db, items.map((f) => f.lore_entry_id)),
    ]);
    const layer = new Map((layers ?? []).map((l) => [l.id, { id: l.id, name: l.name, category: l.category }]));
    return reply({ map_id, markers: items.map((f) => ({ id: f.id, world_id: project_id, object_type: "map_placement", kind: f.kind, label: f.label, note: f.note, geometry: shape(f.kind, f.geometry), layer: f.layer_id ? layer.get(f.layer_id) ?? null : null, lore_entry: ref(names, f.lore_entry_id), valid_from: f.valid_from, valid_to: f.valid_to })), page });
  },
});
