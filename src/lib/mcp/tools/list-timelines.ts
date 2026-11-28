import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, READ, reply } from "../common";
export default defineTool({
  name: "list_timelines", title: "List calendars and eras",
  description: "List a world's fictional calendars (months, weekdays, year suffix) and named eras. Years throughout Forge & Ink are integers in the world's own calendar, not Gregorian dates.",
  inputSchema: { project_id: worldIdArg }, annotations: READ,
  handler: async ({ project_id }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    const [{ data: cals }, { data: eras }] = await Promise.all([
      db.from("calendars").select("id,name,year_suffix,months,weekdays,is_default,updated_at").eq("project_id", project_id).limit(50),
      db.from("eras").select("id,name,calendar_id,start_year,end_year,color,description").eq("project_id", project_id).order("start_year").limit(300),
    ]);
    return reply({ calendars: (cals ?? []).map((c) => ({ id: c.id, world_id: project_id, object_type: "calendar", name: c.name, year_suffix: c.year_suffix, is_default: c.is_default, updated_at: c.updated_at, months: c.months as never, weekdays: c.weekdays as never })), eras: (eras ?? []).map((e) => ({ id: e.id, object_type: "era", name: e.name, calendar_id: e.calendar_id, start_year: e.start_year, end_year: e.end_year, description: e.description })), events_tool: "list_timeline_events" });
  },
});
