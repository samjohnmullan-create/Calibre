import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, READ, reply, fail, namesFor, ref } from "../common";
export default defineTool({
  name: "get_map_details", title: "Map details",
  description: "Read one map's metadata: scale, real-world span, pixel size, calibration, parent/child maps, the lore entry it depicts, its coverage in the parent and placement counts. Images and storage paths are never returned.",
  inputSchema: { project_id: worldIdArg, map_id: z.string().uuid().describe("Map ID from list_maps.") }, annotations: READ,
  handler: async ({ project_id, map_id }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    const { data: m } = await db.from("maps").select("id,name,description,scale,span_km,width,height,calibration_status,calibration_error,parent_map_id,realm_id,lore_entry_id,coverage,generated,style_ref,created_at,updated_at").eq("project_id", project_id).eq("id", map_id).maybeSingle();
    if (!m) fail("Map not found in this world, or you do not have access to it.");
    const [{ data: kids }, { data: parent }, { data: feats }] = await Promise.all([
      db.from("maps").select("id,name,scale").eq("project_id", project_id).eq("parent_map_id", map_id).limit(200),
      m.parent_map_id ? db.from("maps").select("id,name,scale").eq("id", m.parent_map_id).maybeSingle() : Promise.resolve({ data: null }),
      db.from("map_features").select("kind,lore_entry_id").eq("map_id", map_id).limit(5000),
    ]);
    const byKind: { [k: string]: number } = {};
    for (const f of feats ?? []) byKind[f.kind] = (byKind[f.kind] ?? 0) + 1;
    const names = await namesFor(db, [m.lore_entry_id]);
    return reply({ map: { id: m.id, world_id: project_id, object_type: "map", name: m.name, description: m.description, scale: m.scale, span_km: m.span_km === null ? null : Number(m.span_km), width_px: m.width, height_px: m.height, calibration_status: m.calibration_status, calibration_error: m.calibration_error, generated: m.generated, style_ref: m.style_ref, realm_id: m.realm_id, depicts: ref(names, m.lore_entry_id), coverage_in_parent: Array.isArray(m.coverage) ? m.coverage.slice(0, 64) as never : null, created_at: m.created_at, updated_at: m.updated_at }, parent: parent ? { id: parent.id, name: parent.name, scale: parent.scale } : null, children: (kids ?? []).map((k) => ({ id: k.id, name: k.name, scale: k.scale })), placements: { total: feats?.length ?? 0, linked_to_lore: (feats ?? []).filter((f) => f.lore_entry_id).length, by_kind: byKind }, coordinates_note: "Positions are normalised 0..1 image coordinates (x right, y down)." });
  },
});
