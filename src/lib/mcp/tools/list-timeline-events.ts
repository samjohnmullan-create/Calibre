import { defineTool } from "../tool-contract";
import { z } from "zod";
import { openWorld, worldIdArg, pageArgs, READ, reply, paged } from "../common";
export default defineTool({
  name: "list_timeline_events", title: "List timeline events",
  description: "Page through event lore entries in local-year order, optionally within a realm, year range or era. Without a realm these raw coordinates are not a synchronised chronology.",
  inputSchema: { project_id: worldIdArg, realm_id: z.string().uuid().optional(), from_year: z.number().int().optional().describe("Earliest start year."), to_year: z.number().int().optional().describe("Latest start year."), era_id: z.string().uuid().optional().describe("Limit to an era's year span."), ...pageArgs }, annotations: READ,
  handler: async ({ project_id, realm_id, from_year, to_year, era_id, limit, offset }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    let from = from_year, to = to_year;
    if (era_id) { const { data: era } = await db.from("eras").select("start_year,end_year").eq("project_id", project_id).eq("id", era_id).maybeSingle(); if (era) { from = era.start_year; to = era.end_year ?? to; } }
    let q = db.from("lore_entries").select("id,name,summary,realm_id,start_year,end_year,tags,updated_at").eq("project_id", project_id).eq("type", "event");
    if (realm_id) q=q.eq("realm_id",realm_id);
    if (from !== undefined) q = q.gte("start_year", from);
    if (to !== undefined && to !== null) q = q.lte("start_year", to);
    const { data, error } = await q.order("start_year", { nullsFirst: false }).order("id").range(offset, offset + limit);
    if (error) throw new Error("Could not read timeline events.");
    const { items, page } = paged(data, limit, offset);
    return reply({ events: items.map((e) => ({ id: e.id, world_id: project_id, object_type: "timeline_event", name: e.name, realm_id:e.realm_id, updated_at: e.updated_at, summary: e.summary, start_year: e.start_year, end_year: e.end_year, tags: e.tags })), page });
  },
});
