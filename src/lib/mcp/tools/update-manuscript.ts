import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { recordId, expectedVersion, title, WRITE, EDIT, requireReference, checkVersion, nonempty } from "../world-write";
export default defineAppTool({
  name: "update_manuscript", title: "Update manuscript",
  description: "Admin-only: update manuscript in your own world. Read first and supply updated_at to protect newer edits. No deletion or coin spending.",
  enabled: ({ appContext }) => appContext.canWriteLore,
  annotations: EDIT,
  inputSchema: { project_id: worldIdArg, manuscript_id: recordId, expected_updated_at: expectedVersion, title: title.optional(), synopsis: z.string().max(12000).optional(), status: z.enum(["outline","drafting","revising","complete"]).optional(), target_word_count: z.number().int().positive().max(10000000).nullable().optional() },
  handler: async ({ project_id, manuscript_id, expected_updated_at, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    
    const { data: old, error: readError } = await db.from("manuscripts").select("id,title,synopsis,status,target_word_count,updated_at").eq("project_id", project_id).eq("id", manuscript_id).maybeSingle();
    if (readError) fail("Could not read the manuscript.");
    if (!old) fail("Record not found in your world.");
    checkVersion(old.updated_at, expected_updated_at); nonempty(fields);
    const { data, error } = await db.from("manuscripts").update(fields).eq("project_id", project_id).eq("id", manuscript_id).eq("updated_at", expected_updated_at).select("id,title,synopsis,status,target_word_count,updated_at").maybeSingle();
    if (error || !data) fail("Could not save the manuscript; check limits or concurrent edits and retry.");
    return reply({ manuscript: data });
  },
});
