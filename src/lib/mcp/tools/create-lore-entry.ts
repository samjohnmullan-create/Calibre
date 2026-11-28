import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { loreFields, validateFacts, validateType, appendBody } from "../lore-write";

export default defineAppTool({
  name: "create_lore_entry", title: "Create lore entry",
  description: "Admin-only: save a lore entry in a world you own. Read existing lore first and obtain the user's instruction to save. Does not generate artwork or spend coins.",
  enabled: ({ appContext }) => appContext.canWriteLore,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  inputSchema: { project_id: worldIdArg, entry_id: z.string().uuid().describe("New UUID; reuse this ID when retrying to avoid duplicates."), type: z.string().min(1).max(80), ...loreFields, text: z.string().max(24000).default("") },
  handler: async ({ project_id, entry_id, type, text, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    validateFacts(fields.properties);
    await validateType(db, project_id, type);
    const { data: existing, error: lookupError } = await db.from("lore_entries").select("id,name,type").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (lookupError) fail("Could not check for an existing entry. Please retry.");
    if (existing) return reply({ entry: existing, already_exists: true });
    const { data, error } = await db.from("lore_entries").insert({ ...fields, id: entry_id, project_id, type, body: appendBody(null, text), body_text: text, created_by: ctx.getUserId() })
      .select("id,name,type,updated_at").single();
    if (error || !data) fail("Could not save the lore entry. Check the world and entry ID, then retry.");
    return reply({ entry: data });
  },
});