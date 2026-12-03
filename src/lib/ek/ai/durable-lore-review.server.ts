import type { LoreReview } from "@/lib/ek/lore-review";
import type { ReviewJobInput, ReviewJobStore } from "./lore-review-jobs.server";
import type { PreparedLoreReview } from "./lore-review-prepared.server";
import { callSupabaseReviewQueue, createSupabaseReviewStore } from "./postgres-review-jobs.server";
import { refundFailedReviews, runChargedReviewAttempt } from "./lore-review-runner.server";

export type DurableLoreRef = { owner: string; projectId: string; id: string; attemptAt: number };
type LoadResult = {status:"ready";payload:PreparedLoreReview} | {status:"stale"|"denied"|"missing"};
type WorkerDeps = {
  store: ReviewJobStore<LoreReview>;
  load: (ref: DurableLoreRef) => Promise<LoadResult>;
  execute: typeof import("./lore-review-prepared.server").executePreparedLoreReview;
};
async function load(ref: DurableLoreRef): Promise<LoadResult> {
  return await callSupabaseReviewQueue("load", "lore", ref) as LoadResult;
}

/** Only opaque identifiers enter the Workflow runtime; all draft content stays in Supabase. */
export async function startDurableLoreReview(owner: string, input: ReviewJobInput, payload: PreparedLoreReview) {
  const store = createSupabaseReviewStore<LoreReview>("lore");
  const result = await store.start(owner, { ...input, payload });
  if (!result.ok) return result;
  const ref = { owner, projectId: input.projectId, id: result.job.id, attemptAt: result.job.startedAt };
  try {
    const [{start}, {sparkLoreReviewWorkflow}] = await Promise.all([
      import("workflow/api"), import("@/workflows/spark-lore-review")
    ]);
    await start(sparkLoreReviewWorkflow, [ref]);
  } catch {
    // An enqueue response may be lost after acceptance. Do not issue another paid request.
    // The existing expiry and reconciliation path recovers unstarted attempts without a charge.
    console.warn("Spark workflow dispatch was not confirmed", ref.id);
  }
  return result;
}

export async function executeDurableLoreReview(ref: DurableLoreRef, deps?: WorkerDeps): Promise<void> {
  const worker = deps ?? {
    store: createSupabaseReviewStore<LoreReview>("lore"),
    load,
    execute: (await import("./lore-review-prepared.server")).executePreparedLoreReview,
  };
  const loaded = await worker.load(ref);
  if (loaded.status === "stale") {
    await refundFailedReviews(ref.owner, worker.store);
    return;
  }
  if (loaded.status !== "ready" || loaded.payload?.version !== 1) {
    await worker.store.finish(ref.id, { ok: false, error: "The review context is unavailable or access has changed." }, ref.attemptAt);
    await refundFailedReviews(ref.owner, worker.store);
    return;
  }
  await runChargedReviewAttempt(worker.store, ref.owner, ref.id, ref.attemptAt, async mode => {
    const result = await worker.execute(loaded.payload, mode);
    // Verify the world and entry are still available before recording any private draft.
    const current = await worker.load(ref);
    if (current.status !== "ready") return { ok: false, error: "Access changed while Spark was reviewing this entry." };
    return result;
  });
}
