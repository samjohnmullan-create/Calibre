import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { projectInput, reviewInput } from "./lore-review-input";

async function checkEditor(supabase: SupabaseClient<Database>, projectId: string) {
  const { data, error } = await supabase.rpc("can_edit_project", { _project: projectId });
  return !error && data === true;
}

export const reviewLore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(reviewInput)
  .handler(async ({ data, context }) => {
    if (!await checkEditor(context.supabase, data.projectId)) {
      return { ok: false as const, error: "Only world editors can review lore." };
    }
    const { data: source, error } = await context.supabase.from("lore_entries")
      .select("id,type,properties").eq("project_id", data.projectId).eq("id", data.entryId).maybeSingle();
    if (!source || error) return { ok: false as const, error: "This lore entry could not be read." };
    if (source.type !== data.type) return { ok: false as const, error: "Save the entry type before reviewing." };

    const { startLoreReviewJob } = await import("./lore-review-runner.server");
    const { prepareLoreReview, executePreparedLoreReview } = await import("./lore-review-prepared.server");
    const { projectId, entryId, name, snapshot } = data;
    if (process.env.CALIBRE_DURABLE_LORE_REVIEWS === "1") {
      const prepared = await prepareLoreReview(data, context, source.properties);
      if (!prepared.ok) return prepared;
      const { startDurableLoreReview } = await import("./durable-lore-review.server");
      return startDurableLoreReview(context.userId, { projectId, entryId, name, snapshot }, prepared.payload);
    }
    return startLoreReviewJob(context.userId, { projectId, entryId, name, snapshot }, async (mode) => {
      const prepared = await prepareLoreReview(data, context, source.properties);
      return prepared.ok ? executePreparedLoreReview(prepared.payload, mode) : prepared;
    });
  });

export const listLoreReviews = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(projectInput)
  .handler(async ({ data, context }) => {
    if (!await checkEditor(context.supabase, data.projectId)) return [];
    const { listLoreReviewJobs } = await import("./lore-review-runner.server");
    const jobs = await listLoreReviewJobs(context.userId, data.projectId);
    if (!jobs.length) return jobs;
    const entries = await context.supabase.from("lore_entries").select("id,name")
      .eq("project_id", data.projectId).in("id", jobs.map((job) => job.entryId));
    if (entries.error) throw new Error("Spark reviews could not be loaded.");
    const names = new Map(entries.data.map((entry) => [entry.id, entry.name]));
    return jobs.flatMap((job) => {
      const name = names.get(job.entryId);
      return name === undefined ? [] : [{ ...job, name }];
    });
  });

export const discardLoreReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(projectInput.extend({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    if (!await checkEditor(context.supabase, data.projectId)) return false;
    const { loreReviewJobs } = await import("./lore-review-jobs.server");
    return loreReviewJobs().clear(context.userId, data.projectId, data.id);
  });

