import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, pageArgs, READ, reply, paged } from "../common";
export default defineTool({
  name: "list_manuscripts", title: "List books",
  description: "List a world's manuscripts (books) with status, synopsis, target and current word counts.",
  inputSchema: { project_id: worldIdArg, ...pageArgs }, annotations: READ,
  handler: async ({ project_id, limit, offset }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    const { data } = await db.from("manuscripts").select("id,title,synopsis,status,target_word_count,sort_order,updated_at").eq("project_id", project_id).order("sort_order").order("id").range(offset, offset + limit);
    const { items, page } = paged(data, limit, offset);
    const { data: ch } = items.length ? await db.from("chapters").select("manuscript_id,word_count").in("manuscript_id", items.map((m) => m.id)).limit(5000) : { data: [] };
    return reply({ manuscripts: items.map((m) => { const mine = (ch ?? []).filter((c) => c.manuscript_id === m.id); return { id: m.id, world_id: project_id, object_type: "manuscript", title: m.title, updated_at: m.updated_at, synopsis: m.synopsis, status: m.status, target_word_count: m.target_word_count, word_count: mine.reduce((a, c) => a + c.word_count, 0), chapter_count: mine.length }; }), page });
  },
});
