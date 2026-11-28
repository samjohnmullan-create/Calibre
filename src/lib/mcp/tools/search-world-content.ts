import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, READ, reply, likeTerm, type JObj } from "../common";
const KINDS = ["lore_entry", "map", "manuscript", "chapter", "era", "calendar"] as const;
export default defineTool({
  name: "search_world_content", title: "Search a world",
  description: "Search names, titles and summaries across lore, maps, books, chapters, eras and calendars in one world. Returns IDs, result types and short summaries for follow-up tools.",
  inputSchema: { project_id: worldIdArg, query: z.string().min(1).max(160).describe("Text to look for."), types: z.array(z.enum(KINDS)).optional().describe("Restrict to these result types."), limit: z.number().int().min(1).max(50).default(20).describe("Maximum results per type.") }, annotations: READ,
  handler: async ({ project_id, query, types, limit }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    const t = likeTerm(query); const want = new Set(types?.length ? types : KINDS);
    const cut = (s: string | null) => (s ? s.slice(0, 280) : null);
    const results: JObj[] = [];
    const jobs: Promise<void>[] = [];
    if (want.has("lore_entry")) jobs.push((async () => { const { data } = await db.from("lore_entries").select("id,name,type,summary").eq("project_id", project_id).or(`name.ilike.${t},summary.ilike.${t},body_text.ilike.${t}`).limit(limit); for (const r of data ?? []) results.push({ id: r.id, world_id: project_id, result_type: "lore_entry", subtype: r.type, title: r.name, summary: cut(r.summary), detail_tool: "get_lore_entry" }); })());
    if (want.has("map")) jobs.push((async () => { const { data } = await db.from("maps").select("id,name,description,scale").eq("project_id", project_id).or(`name.ilike.${t},description.ilike.${t}`).limit(limit); for (const r of data ?? []) results.push({ id: r.id, world_id: project_id, result_type: "map", subtype: r.scale, title: r.name, summary: cut(r.description), detail_tool: "get_map_details" }); })());
    if (want.has("manuscript")) jobs.push((async () => { const { data } = await db.from("manuscripts").select("id,title,synopsis").eq("project_id", project_id).or(`title.ilike.${t},synopsis.ilike.${t}`).limit(limit); for (const r of data ?? []) results.push({ id: r.id, world_id: project_id, result_type: "manuscript", title: r.title, summary: cut(r.synopsis), detail_tool: "get_manuscript_structure" }); })());
    if (want.has("chapter")) jobs.push((async () => { const { data } = await db.from("chapters").select("id,title,summary,manuscript_id").eq("project_id", project_id).or(`title.ilike.${t},summary.ilike.${t},content_text.ilike.${t}`).limit(limit); for (const r of data ?? []) results.push({ id: r.id, world_id: project_id, result_type: "chapter", parent_id: r.manuscript_id, title: r.title, summary: cut(r.summary), detail_tool: "get_manuscript_content" }); })());
    if (want.has("era")) jobs.push((async () => { const { data } = await db.from("eras").select("id,name,description,start_year,end_year").eq("project_id", project_id).or(`name.ilike.${t},description.ilike.${t}`).limit(limit); for (const r of data ?? []) results.push({ id: r.id, world_id: project_id, result_type: "era", title: r.name, summary: cut(r.description), start_year: r.start_year, end_year: r.end_year, detail_tool: "list_timelines" }); })());
    if (want.has("calendar")) jobs.push((async () => { const { data } = await db.from("calendars").select("id,name").eq("project_id", project_id).ilike("name", t).limit(limit); for (const r of data ?? []) results.push({ id: r.id, world_id: project_id, result_type: "calendar", title: r.name, summary: null, detail_tool: "list_timelines" }); })());
    await Promise.all(jobs);
    return reply({ query, result_count: results.length, results });
  },
});
