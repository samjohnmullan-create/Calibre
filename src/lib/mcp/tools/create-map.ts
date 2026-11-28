import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { recordId, expectedVersion, title, WRITE, EDIT, requireReference, checkVersion, nonempty } from "../world-write";
export default defineAppTool({
  name: "create_map", title: "Create map",
  description: "Admin-only: create map metadata (upload its image separately; nesting and calibration stay in the app). Supply a new UUID; retries return the existing record. No deletion or coin spending.",
  enabled: ({ appContext }) => appContext.canWriteLore,
  annotations: WRITE,
  inputSchema: { project_id: worldIdArg, map_id: recordId, name: title, description: z.string().max(4000), scale: z.enum(["world","continent","kingdom","region","province","settlement","district","building","other"]), span_km: z.number().positive().max(1000000000).nullable(), lore_entry_id: recordId.nullable() },
  handler: async ({ project_id, map_id, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    if (fields.lore_entry_id) await requireReference(db, project_id, "lore_entries", fields.lore_entry_id);
    const { data: old, error: readError } = await db.from("maps").select("id,name,description,scale,span_km,lore_entry_id,updated_at").eq("project_id", project_id).eq("id", map_id).maybeSingle();
    if (readError) fail("Could not read the map.");
    if (old) return reply({ map: old, already_exists: true });
    const { data, error } = await db.from("maps").insert({ ...fields, id: map_id, project_id }).select("id,name,description,scale,span_km,lore_entry_id,updated_at").single();
    if (error || !data) fail("Could not save the map; check limits or concurrent edits and retry.");
    return reply({ map: data });
  },
});
