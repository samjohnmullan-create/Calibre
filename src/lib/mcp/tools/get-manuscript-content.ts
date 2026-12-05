import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, READ, reply, fail, safeLoreText } from "../common";
export default defineTool({
  name: "get_manuscript_content", title: "Read chapter text",
  description: "Read one chapter's prose in bounded sections. Use offset/max_chars and next_offset to continue; hidden sections are omitted.",
  inputSchema: { project_id: worldIdArg, chapter_id: z.string().uuid().describe("Chapter ID from get_manuscript_structure."), offset: z.number().int().min(0).default(0).describe("Character offset to start from."), max_chars: z.number().int().min(500).max(20000).default(12000).describe("Maximum characters to return.") }, annotations: READ,
  handler: async ({ project_id, chapter_id, offset, max_chars }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    const { data: c } = await db.from("chapters").select("id,manuscript_id,title,content,content_text,word_count,updated_at").eq("project_id", project_id).eq("id", chapter_id).maybeSingle();
    if (!c) fail("Chapter not found in this world, or you do not have access to it.");
    // An entirely hidden rich document must not fall back to its unfiltered text index.
    const full = c.content == null ? c.content_text : safeLoreText(c.content);
    const text = full.slice(offset, offset + max_chars);
    const end = offset + text.length;
    return reply({ chapter: { id: c.id, object_type: "chapter", manuscript_id: c.manuscript_id, title: c.title, updated_at: c.updated_at, word_count: c.word_count }, text, section: { offset, returned_chars: text.length, total_chars: full.length, has_more: end < full.length, next_offset: end < full.length ? end : null } });
  },
});
