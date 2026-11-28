import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { recordId, expectedVersion, title, WRITE, EDIT, requireReference, checkVersion, nonempty } from "../world-write";
export default defineAppTool({
  name: "update_map", title: "Update map",
  description: "Admin-only: update map metadata (upload its image separately; nesting and calibration stay in the app). Read first and supply updated_at to protect newer edits. No deletion or coin spending.",
  enabled: ({ appContext }) => appContext.canWriteLore,
  annotations: EDIT,
  inputSchema: { project_id: worldIdArg, map_id: recordId, expected_updated_at: expectedVersion, name: title.optional(), description: z.string().max(4000).optional(), scale: z.enum(["world","continent","kingdom","region","province","settlement","district","building","other"]).optional(), span_km: z.number().positive().max(1000000000).nullable().optional(), lore_entry_id: recordId.nullable().optional() },
  handler: async ({ project_id, map_id, expected_updated_at, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    if (fields.lore_entry_id) await requireReference(db, project_id, "lore_entries", fields.lore_entry_id);
    const { data: old, error: readError } = await db.from("maps").select("id,name,description,scale,span_km,lore_entry_id,updated_at").eq("project_id", project_id).eq("id", map_id).maybeSingle();
    if (readError) fail("Could not read the map.");
    if (!old) fail("Record not found in your world.");
    checkVersion(old.updated_at, expected_updated_at); nonempty(fields);
    const { data, error } = await db.from("maps").update(fields).eq("project_id", project_id).eq("id", map_id).eq("updated_at", expected_updated_at).select("id,name,description,scale,span_km,lore_entry_id,updated_at").maybeSingle();
    if (error || !data) fail("Could not save the map; check limits or concurrent edits and retry.");
    return reply({ map: data });
  },
});
