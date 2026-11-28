import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { loreFields, validateFacts, appendBody } from "../lore-write";
import { recordId, year, WRITE, checkYears } from "../world-write";
export default defineAppTool({
  name: "create_timeline_event", title: "Create timeline event",
  description: "Admin-only: create a canonical event lore entry with fictional start/end years in your own world. Link participants separately with relationships; no duplicate event table.",
  enabled: ({ appContext }) => appContext.canWriteLore, annotations: WRITE,
  inputSchema: { project_id: worldIdArg, event_id: recordId, ...loreFields, start_year: year, end_year: year.nullable().default(null), text: z.string().max(24000).default("") },
  handler: async ({ project_id, event_id, text, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id); checkYears(fields.start_year, fields.end_year); validateFacts(fields.properties);
    const { data: old, error: readError } = await db.from("lore_entries").select("id,type").eq("project_id", project_id).eq("id", event_id).maybeSingle();
    if (readError) fail("Could not check event.");
    if (old) { if (old.type !== "event") fail("This ID belongs to non-event lore."); return reply({ event: old, already_exists: true }); }
    const { data, error } = await db.from("lore_entries").insert({ ...fields, id: event_id, project_id, type: "event", body: appendBody(null, text), body_text: text, created_by: ctx.getUserId() }).select("id,name,type,start_year,end_year,updated_at").single();
    if (error || !data) fail("Could not save event."); return reply({ event: data });
  },
});
