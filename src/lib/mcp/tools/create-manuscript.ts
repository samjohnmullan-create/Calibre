import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, reply, fail } from "../common";
import { recordId, expectedVersion, title, WRITE, EDIT, requireReference, checkVersion, nonempty } from "../world-write";
export default defineAppTool({
  name: "create_manuscript", title: "Create manuscript",
  description: "Admin-only: create manuscript in your own world. Supply a new UUID; retries return the existing record. No deletion or coin spending.",
  enabled: ({ appContext }) => appContext.canWriteLore,
  annotations: WRITE,
  inputSchema: { project_id: worldIdArg, manuscript_id: recordId, title: title, synopsis: z.string().max(12000), status: z.enum(["outline","drafting","revising","complete"]), target_word_count: z.number().int().positive().max(10000000).nullable() },
  handler: async ({ project_id, manuscript_id, ...fields }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    
    const { data: old, error: readError } = await db.from("manuscripts").select("id,title,synopsis,status,target_word_count,updated_at").eq("project_id", project_id).eq("id", manuscript_id).maybeSingle();
    if (readError) fail("Could not read the manuscript.");
    if (old) return reply({ manuscript: old, already_exists: true });
    const { data, error } = await db.from("manuscripts").insert({ ...fields, id: manuscript_id, project_id }).select("id,title,synopsis,status,target_word_count,updated_at").single();
    if (error || !data) fail("Could not save the manuscript; check limits or concurrent edits and retry.");
    return reply({ manuscript: data });
  },
});
