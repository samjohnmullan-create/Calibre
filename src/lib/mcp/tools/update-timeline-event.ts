import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { loreFields, appendBody, mergeFacts } from "../lore-write";
import { recordId, expectedVersion, year, EDIT, checkYears, checkVersion, nonempty } from "../world-write";
import type { Database } from "@/integrations/supabase/types";
export default defineAppTool({
  name: "update_timeline_event", title: "Update timeline event",
  description: "Admin-only: update a canonical event in your world, including fictional years; append text without erasing secrets or mentions. Supply last-read updated_at.",
  enabled: ({ appContext }) => appContext.canWriteLore, annotations: EDIT,
  inputSchema: { project_id: worldIdArg, event_id: recordId, expected_updated_at: expectedVersion, name: loreFields.name.optional(), summary: loreFields.summary.optional(), tags: loreFields.tags.optional(), properties: loreFields.properties.optional(), append_text: z.string().min(1).max(24000).optional(), start_year: year.optional(), end_year: year.nullable().optional() },
  handler: async ({ project_id, event_id, expected_updated_at, append_text, properties, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    const { data: old, error: readError } = await db.from("lore_entries").select("body,body_text,properties,start_year,end_year,updated_at").eq("project_id", project_id).eq("id", event_id).eq("type", "event").maybeSingle();
    if (readError || !old) fail("Event not found in your world."); checkVersion(old.updated_at, expected_updated_at);
    checkYears(fields.start_year ?? old.start_year, fields.end_year === undefined ? old.end_year : fields.end_year);
    const patch: Database["public"]["Tables"]["lore_entries"]["Update"] = { ...fields };
    if (properties) patch.properties = mergeFacts(old.properties, properties);
    if (append_text) { patch.body = appendBody(old.body, append_text); patch.body_text = [old.body_text, append_text].filter(Boolean).join("\n\n"); }
    nonempty(patch);
    const { data, error } = await db.from("lore_entries").update(patch).eq("project_id", project_id).eq("id", event_id).eq("type", "event").eq("updated_at", expected_updated_at).select("id,name,start_year,end_year,updated_at").maybeSingle();
    if (error || !data) fail("Event changed or could not be saved."); return reply({ event: data });
  },
});
