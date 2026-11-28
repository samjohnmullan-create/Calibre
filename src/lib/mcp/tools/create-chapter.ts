import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { appendBody } from "../lore-write";
import { recordId, title, WRITE, requireReference } from "../world-write";
import { wordCount } from "@/lib/ek/writing";
export default defineAppTool({
  name: "create_chapter", title: "Create chapter",
  description: "Admin-only: create a chapter in an existing manuscript in your world. Reuse chapter_id on retries; text becomes canonical chapter content.",
  enabled: ({ appContext }) => appContext.canWriteLore, annotations: WRITE,
  inputSchema: { project_id: worldIdArg, manuscript_id: recordId, chapter_id: recordId, title, summary: z.string().max(4000).default(""), text: z.string().max(24000).default(""), sort_order: z.number().int().min(0).max(10000) },
  handler: async ({ project_id, chapter_id, text, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id); await requireReference(db, project_id, "manuscripts", fields.manuscript_id);
    const { data: old, error: readError } = await db.from("chapters").select("id,manuscript_id").eq("project_id", project_id).eq("id", chapter_id).maybeSingle();
    if (readError) fail("Could not check chapter."); if (old) return reply({ chapter: old, already_exists: true });
    const { data, error } = await db.from("chapters").insert({ ...fields, id: chapter_id, project_id, content: appendBody(null, text), content_text: text, word_count: wordCount(text) }).select("id,manuscript_id,title,word_count,updated_at").single();
    if (error || !data) fail("Could not save chapter; check account limits."); return reply({ chapter: data });
  },
});
