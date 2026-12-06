import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { appendBody } from "../lore-write";
import { recordId, title, year, expectedVersion, EDIT, requireReference, checkVersion, nonempty } from "../world-write";
import { wordCount } from "@/lib/ek/writing";
import type { Database } from "@/integrations/supabase/types";
export default defineAppTool({
  name: "update_chapter", title: "Update chapter",
  description: "Admin-only: edit chapter metadata and append writing in your world without replacing hidden content. Supply updated_at; POV and location reference canonical lore in this world.",
  enabled: ({ appContext }) => appContext.canWriteLore, annotations: EDIT,
  inputSchema: { project_id: worldIdArg, chapter_id: recordId, expected_updated_at: expectedVersion, title: title.optional(), summary: z.string().max(4000).optional(), append_text: z.string().min(1).max(24000).optional(), status: z.enum(["outline","drafting","revising","complete"]).optional(), year: year.nullable().optional(), year_realm_id:recordId.nullable().optional(), pov_character_id: recordId.nullable().optional(), location_id: recordId.nullable().optional() },
  handler: async ({ project_id, chapter_id, expected_updated_at, append_text, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    if(fields.year_realm_id){const r=await db.from("realms").select("id").eq("project_id",project_id).eq("id",fields.year_realm_id).maybeSingle();if(r.error||!r.data)fail("Chapter calendar is not in this project.");}
    for (const id of [fields.pov_character_id, fields.location_id]) if (id) await requireReference(db, project_id, "lore_entries", id);
    const { data: old, error: readError } = await db.from("chapters").select("content,content_text,updated_at").eq("project_id", project_id).eq("id", chapter_id).maybeSingle();
    if (readError || !old) fail("Chapter not found in your world."); checkVersion(old.updated_at, expected_updated_at);
    const patch: Database["public"]["Tables"]["chapters"]["Update"] = { ...fields };
    if (append_text) { patch.content = appendBody(old.content, append_text); patch.content_text = [old.content_text, append_text].filter(Boolean).join("\n\n"); patch.word_count = wordCount(patch.content_text); }
    nonempty(patch);
    const { data, error } = await db.from("chapters").update(patch).eq("project_id", project_id).eq("id", chapter_id).eq("updated_at", expected_updated_at).select("id,title,year,year_realm_id,word_count,updated_at").maybeSingle();
    if (error || !data) fail("Chapter changed or could not be saved; check account limits."); return reply({ chapter: data });
  },
});
