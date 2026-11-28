import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, READ, reply, fail, namesFor, ref, safeLoreText } from "../common";
export default defineTool({
  name: "get_timeline_event", title: "Read timeline event",
  description: "Read one event: years, text (hidden sections omitted), participants via relationships, eras it falls in and chapters set in its year.",
  inputSchema: { project_id: worldIdArg, event_id: z.string().uuid().describe("Event ID from list_timeline_events.") }, annotations: READ,
  handler: async ({ project_id, event_id }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    const { data: e } = await db.from("lore_entries").select("id,name,type,summary,body,start_year,end_year,tags,updated_at").eq("project_id", project_id).eq("id", event_id).maybeSingle();
    if (!e) fail("Event not found in this world, or you do not have access to it.");
    const [{ data: rels }, { data: eras }] = await Promise.all([
      db.from("entity_relationships").select("source_id,target_id,rel_type,valid_from,valid_to").eq("project_id", project_id).or(`source_id.eq.${event_id},target_id.eq.${event_id}`).limit(200),
      db.from("eras").select("id,name,start_year,end_year").eq("project_id", project_id).limit(300),
    ]);
    const names = await namesFor(db, (rels ?? []).map((r) => (r.source_id === event_id ? r.target_id : r.source_id)));
    const y = e.start_year;
    return reply({ event: { id: e.id, world_id: project_id, object_type: e.type === "event" ? "timeline_event" : "lore_entry", name: e.name, updated_at: e.updated_at, summary: e.summary, start_year: e.start_year, end_year: e.end_year, tags: e.tags, text: safeLoreText(e.body).slice(0, 16000) }, participants: (rels ?? []).map((r) => ({ rel_type: r.rel_type, direction: r.source_id === event_id ? "outgoing" : "incoming", entry: ref(names, r.source_id === event_id ? r.target_id : r.source_id) })), eras: y === null ? [] : (eras ?? []).filter((a) => a.start_year <= y && (a.end_year === null || a.end_year >= y)).map((a) => ({ id: a.id, name: a.name })) });
  },
});
