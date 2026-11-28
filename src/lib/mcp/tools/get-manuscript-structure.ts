import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { openWorld, worldIdArg, READ, reply, fail, namesFor, ref } from "../common";
export default defineTool({
  name: "get_manuscript_structure", title: "Book outline",
  description: "Return a book's ordered chapter outline: titles, summaries, status, word counts, POV character, setting, in-world year and @mentioned lore (unresolvable mentions flagged available:false). No chapter text.",
  inputSchema: { project_id: worldIdArg, manuscript_id: z.string().uuid().describe("Manuscript ID from list_manuscripts.") }, annotations: READ,
  handler: async ({ project_id, manuscript_id }, ctx) => {
    const { db } = await openWorld(ctx, project_id);
    const { data: m } = await db.from("manuscripts").select("id,title,synopsis,status,target_word_count,updated_at").eq("project_id", project_id).eq("id", manuscript_id).maybeSingle();
    if (!m) fail("Book not found in this world, or you do not have access to it.");
    const { data: ch } = await db.from("chapters").select("id,title,summary,status,word_count,sort_order,pov_character_id,location_id,year,mentions,updated_at").eq("manuscript_id", manuscript_id).order("sort_order").limit(500);
    const names = await namesFor(db, (ch ?? []).flatMap((c) => [c.pov_character_id, c.location_id, ...(c.mentions ?? [])]));
    return reply({ manuscript: { id: m.id, world_id: project_id, object_type: "manuscript", title: m.title, updated_at: m.updated_at, synopsis: m.synopsis, status: m.status, target_word_count: m.target_word_count }, chapters: (ch ?? []).map((c, i) => ({ id: c.id, object_type: "chapter", number: i + 1, title: c.title, updated_at: c.updated_at, summary: c.summary, status: c.status, word_count: c.word_count, year: c.year, pov_character: ref(names, c.pov_character_id), setting: ref(names, c.location_id), mentions: (c.mentions ?? []).slice(0, 100).map((id) => ref(names, id)) })) });
  },
});
