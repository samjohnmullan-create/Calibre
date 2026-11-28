import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { recordId, expectedVersion, title, EDIT, checkVersion, nonempty, calendarJson } from "../world-write";
export default defineAppTool({
  name: "update_calendar", title: "Update calendar",
  description: "Admin-only: update calendar in your own world. Read first and supply updated_at to protect newer edits. No deletion or coin spending.",
  enabled: ({ appContext }) => appContext.canWriteLore,
  annotations: EDIT,
  inputSchema: { project_id: worldIdArg, calendar_id: recordId, expected_updated_at: expectedVersion, name: title.optional(), year_suffix: z.string().max(40).nullable().optional(), months: z.array(z.object({ name: title, days: z.number().int().min(1).max(1000) })).min(1).max(100).optional(), weekdays: z.array(title).min(1).max(100).optional() },
  handler: async ({ project_id, calendar_id, expected_updated_at, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    
    const { data: old, error: readError } = await db.from("calendars").select("id,name,months,weekdays,year_suffix,is_default,updated_at").eq("project_id", project_id).eq("id", calendar_id).maybeSingle();
    if (readError) fail("Could not read the calendar.");
    if (!old) fail("Record not found in your world.");
    checkVersion(old.updated_at, expected_updated_at); nonempty(fields);
    const { data, error } = await db.from("calendars").update(fields).eq("project_id", project_id).eq("id", calendar_id).eq("updated_at", expected_updated_at).select("id,name,months,weekdays,year_suffix,is_default,updated_at").maybeSingle();
    if (error || !data) fail("Could not save the calendar; check limits or concurrent edits and retry.");
    return reply({ calendar: calendarJson(data) });
  },
});
