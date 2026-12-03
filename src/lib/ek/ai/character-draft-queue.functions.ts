import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CharacterDraftDetails, CharacterDraftJob } from "@/lib/ek/character-draft-queue";

const projectInput = z.object({ projectId: z.string().uuid() });
const jobInput = projectInput.extend({ id: z.string().uuid() });

export const listCharacterDraftJobs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator(projectInput)
  .handler(async ({ data, context }): Promise<CharacterDraftJob[]> => {
    const allowed = await context.supabase.rpc("can_edit_project", { _project: data.projectId });
    if (allowed.error) throw new Error("Character drafts could not be loaded.");
    if (!allowed.data) return [];
    const { readCharacterDraftJobs } = await import("./character-draft-jobs.server");
    return (await readCharacterDraftJobs(context.userId, data.projectId)).map(({ id, entryId, name, startedAt, status, error }) =>
      ({ id, entryId: entryId || null, name, startedAt, status, error }));
  });

export const getCharacterDraftJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator(jobInput)
  .handler(async ({ data, context }) => {
    const allowed = await context.supabase.rpc("can_edit_project", { _project: data.projectId });
    if (allowed.error || !allowed.data) return null;
    const { readCharacterDraftJobs } = await import("./character-draft-jobs.server");
    const job = (await readCharacterDraftJobs(context.userId, data.projectId)).find((item) => item.id === data.id);
    if (!job) return null;
    if (job.entryId) {
      const entry = await context.supabase.from("lore_entries").select("id")
        .eq("project_id", data.projectId).eq("id", job.entryId).in("type", ["character", "ruler"]).maybeSingle();
      if (entry.error || !entry.data) return null;
    }
    return { id: job.id, startedAt: job.startedAt, status: job.status, entryId: job.entryId || null, result: job.review,
      details: JSON.parse(job.snapshot) as CharacterDraftDetails, error: job.error };
  });

export const discardCharacterDraftJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator(jobInput)
  .handler(async ({ data, context }) => {
    const allowed = await context.supabase.rpc("can_edit_project", { _project: data.projectId });
    if (allowed.error || !allowed.data) return false;
    const { characterDraftJobs } = await import("./character-draft-jobs.server");
    return characterDraftJobs().clear(context.userId, data.projectId, data.id);
  });
