import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { loreFields, appendBody, mergeFacts } from "../lore-write";
import type { Database } from "@/integrations/supabase/types";

export default defineAppTool({
  name: "update_lore_entry", title: "Update lore entry",
  description: "Admin-only: update name, summary, tags or facts and append text in your own world. Existing body, secrets, artwork and links are preserved. Read the entry first; supply its updated_at to prevent overwriting newer edits.",
  enabled: ({ appContext }) => appContext.canWriteLore,
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  inputSchema: { project_id: worldIdArg, entry_id: z.string().uuid(), expected_updated_at: z.string().datetime({ offset: true }), name: loreFields.name.optional(), summary: loreFields.summary.optional(), tags: loreFields.tags.optional(), properties: loreFields.properties.optional(), append_text: z.string().min(1).max(24000).optional() },
  handler: async ({ project_id, entry_id, expected_updated_at, append_text, properties, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    const { data: old, error: readError } = await db.from("lore_entries").select("body,body_text,properties,updated_at").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (readError || !old) fail("Entry not found in your world.");
    if (Date.parse(old.updated_at) !== Date.parse(expected_updated_at)) fail("This entry changed. Read it again before updating.");
    const patch: Database["public"]["Tables"]["lore_entries"]["Update"] = { ...fields };
    if (properties) patch.properties = mergeFacts(old.properties, properties);
    if (append_text) { patch.body = appendBody(old.body, append_text); patch.body_text = [old.body_text, append_text].filter(Boolean).join("\n\n"); }
    if (!Object.keys(patch).length) fail("Provide at least one field to update.");
    const { data, error } = await db.from("lore_entries").update(patch).eq("project_id", project_id).eq("id", entry_id).eq("updated_at", expected_updated_at).select("id,name,type,updated_at").maybeSingle();
    if (error || !data) fail("The entry changed or could not be saved. Read it again before retrying.");
    return reply({ entry: data });
  },
});