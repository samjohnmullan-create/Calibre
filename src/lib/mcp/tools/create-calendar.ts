import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { recordId, title, WRITE, calendarJson } from "../world-write";
export default defineAppTool({
  name: "create_calendar", title: "Create calendar",
  description: "Admin-only: create calendar in your own world. Supply a new UUID; retries return the existing record. No deletion or coin spending.",
  enabled: ({ appContext }) => appContext.canWriteLore,
  annotations: WRITE,
  inputSchema: { project_id: worldIdArg, calendar_id: recordId, name: title, year_suffix: z.string().max(40).nullable(), months: z.array(z.object({ name: title, days: z.number().int().min(1).max(1000) })).min(1).max(100), weekdays: z.array(title).min(1).max(100) },
  handler: async ({ project_id, calendar_id, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    
    const { data: old, error: readError } = await db.from("calendars").select("id,name,months,weekdays,year_suffix,is_default,updated_at").eq("project_id", project_id).eq("id", calendar_id).maybeSingle();
    if (readError) fail("Could not read the calendar.");
    if (old) return reply({ calendar: calendarJson(old), already_exists: true });
    const { data, error } = await db.from("calendars").insert({ ...fields, id: calendar_id, project_id }).select("id,name,months,weekdays,year_suffix,is_default,updated_at").single();
    if (error || !data) fail("Could not save the calendar; check limits or concurrent edits and retry.");
    return reply({ calendar: calendarJson(data) });
  },
});
