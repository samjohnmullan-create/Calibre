import {syncGeographicLocation} from "@/lib/ek/geographic-realm-data";
import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { recordId, title, year, EDIT, checkYears, nonempty } from "../world-write";
const snapshot = z.object({ rel_type: title, notes: z.string().nullable(), valid_from: year.nullable(), valid_to: year.nullable() });
export default defineAppTool({
  name: "update_relationship", title: "Update relationship",
  description: "Admin-only: edit a relationship's type, notes or historical years in your own world, never its endpoints. Supply the last-read fields as expected to prevent lost edits.",
  enabled: ({ appContext }) => appContext.canWriteLore, annotations: EDIT,
  inputSchema: { project_id: worldIdArg, relationship_id: recordId, expected: snapshot, rel_type: title.optional(), notes: z.string().max(4000).optional(), valid_from: year.nullable().optional(), valid_to: year.nullable().optional() },
  handler: async ({ project_id, relationship_id, expected, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id); nonempty(fields);
    const { data: old, error: readError } = await db.from("entity_relationships").select("id,source_id,target_id,rel_type,notes,valid_from,valid_to").eq("project_id", project_id).eq("id", relationship_id).maybeSingle();
    if (readError || !old) fail("Relationship not found in your world.");
    for (const key of ["rel_type", "notes", "valid_from", "valid_to"] as const) if (old[key] !== expected[key]) fail("Relationship changed; read again before editing.");
    checkYears(fields.valid_from === undefined ? old.valid_from : fields.valid_from, fields.valid_to === undefined ? old.valid_to : fields.valid_to);
    let q = db.from("entity_relationships").update(fields).eq("project_id", project_id).eq("id", relationship_id);
    for (const key of ["rel_type", "notes", "valid_from", "valid_to"] as const) { const value = expected[key]; q = value === null ? q.is(key, null) : q.eq(key, value); }
    const { data, error } = await q.select("id,source_id,target_id,rel_type,notes,valid_from,valid_to").maybeSingle();
    if (error || !data) fail("Relationship changed or could not be saved.");
    const realmSync=await syncGeographicLocation(db,project_id,data);
    return reply({ relationship: data, realm_sync: realmSync });
  },
});
