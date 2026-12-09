import {syncGeographicLocation} from "@/lib/ek/geographic-realm-data";
import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { recordId, title, year, WRITE, requireReference, checkYears } from "../world-write";
export default defineAppTool({
  name: "create_relationship", title: "Create relationship",
  description: "Admin-only: connect two existing lore entries in your own world. Reuse relationship_id on retries; years are fictional integers.",
  enabled: ({ appContext }) => appContext.canWriteLore, annotations: WRITE,
  inputSchema: { project_id: worldIdArg, relationship_id: recordId, source_id: recordId, target_id: recordId, rel_type: title, notes: z.string().max(4000).default(""), valid_from: year.nullable().default(null), valid_to: year.nullable().default(null) },
  handler: async ({ project_id, relationship_id, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    checkYears(fields.valid_from, fields.valid_to);
    await Promise.all([requireReference(db, project_id, "lore_entries", fields.source_id), requireReference(db, project_id, "lore_entries", fields.target_id)]);
    const { data: old, error: readError } = await db.from("entity_relationships").select("id").eq("project_id", project_id).eq("id", relationship_id).maybeSingle();
    if (readError) fail("Could not check relationship.");
    if (old) return reply({ relationship: old, already_exists: true });
    const { data, error } = await db.from("entity_relationships").insert({ ...fields, id: relationship_id, project_id }).select("id,source_id,target_id,rel_type,notes,valid_from,valid_to").single();
    if (error || !data) fail("Could not save relationship.");
    const realmSync=await syncGeographicLocation(db,project_id,data);
    return reply({ relationship: data, realm_sync: realmSync });
  },
});
