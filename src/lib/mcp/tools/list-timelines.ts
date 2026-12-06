import { defineTool } from "../tool-contract";
import { z } from "zod";
import { openWorld, worldIdArg, READ, reply } from "../common";
export default defineTool({
  name: "list_timelines", title: "List calendars and eras",
  description: "List project calendars, owning realms, era labels, named eras, and saved temporal anchors. Local year coordinates are not directly comparable across realms; Gregorian coordinates use astronomical year numbering.",
  inputSchema: { project_id: worldIdArg }, annotations: READ,
  handler: async ({ project_id }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    const [{ data: cals, error: calError }, { data: eras, error: eraError }, { data: anchors, error: anchorError }] = await Promise.all([
      db.from("calendars").select("id,name,realm_id,year_format,before_year_label,year_zero_label,year_suffix,months,weekdays,is_default,updated_at").eq("project_id", project_id).limit(50),
      db.from("eras").select("id,name,calendar_id,start_year,end_year,color,description").eq("project_id", project_id).order("start_year").limit(300),
      db.from("chronology_anchors").select("*").eq("project_id",project_id).limit(300),
    ]);
    if(calError || eraError || anchorError) throw new Error("Could not load chronology.");
    return reply({ calendars: (cals ?? []).map((c) => ({ id: c.id, world_id: project_id, object_type: "calendar", name: c.name, realm_id:c.realm_id, year_format:c.year_format, before_year_label:c.before_year_label, year_zero_label:c.year_zero_label, year_suffix: c.year_suffix, is_default: c.is_default, updated_at: c.updated_at, months: c.months as never, weekdays: c.weekdays as never })), eras: (eras ?? []).map((e) => ({ id: e.id, object_type: "era", name: e.name, calendar_id: e.calendar_id, start_year: e.start_year, end_year: e.end_year, description: e.description })), anchors: anchors ?? [], events_tool: "list_timeline_events" });
  },
});
