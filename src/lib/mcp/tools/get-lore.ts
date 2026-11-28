import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";
import { safeLoreText } from "../lore-text";
import { safeProps, namesFor, ref } from "../common";
export default defineTool({
  name: "get_lore_entry", title: "Read lore entry", description: "Read one lore entry: text (hidden sections omitted), structured properties, tags, years, mentions, relationship count and maps it is placed on. Use get_lore_relationships for links.",
  inputSchema: { project_id: z.string().uuid().describe("World ID."), entry_id: z.string().uuid().describe("Entry ID returned by search_lore.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ project_id, entry_id }, ctx) => {
    const db = await supabaseForUser(ctx);
    const { data, error } = await db.from("lore_entries").select("id,name,type,summary,body,tags,start_year,end_year,properties,realm_id,mentions,is_favorite,created_at,updated_at").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (error || !data) throw new ToolError("This entry is unavailable or you do not have permission to read it.");
    const [{ count: rels }, { data: maps }] = await Promise.all([
      db.from("entity_relationships").select("id", { count: "exact", head: true }).eq("project_id", project_id).or(`source_id.eq.${entry_id},target_id.eq.${entry_id}`),
      db.from("map_features").select("map_id").eq("lore_entry_id", entry_id).limit(200),
    ]);
    const names = await namesFor(db, data.mentions ?? []);
    const entry = { id: data.id, world_id: project_id, object_type: "lore_entry", name: data.name, type: data.type, summary: data.summary, text: safeLoreText(data.body).slice(0, 24000), tags: data.tags, start_year: data.start_year, end_year: data.end_year, realm_id: data.realm_id, properties: safeProps(data.properties), mentions: (data.mentions ?? []).slice(0, 100).map((id) => ref(names, id)), relationship_count: rels ?? 0, placed_on_map_ids: [...new Set((maps ?? []).map((m) => m.map_id))], created_at: data.created_at, updated_at: data.updated_at };
    return { content: [{ type: "text", text: JSON.stringify(entry) }], structuredContent: { entry } };
  },
});
