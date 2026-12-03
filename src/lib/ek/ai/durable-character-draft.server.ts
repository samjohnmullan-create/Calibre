import type { CharacterDraftResult } from "@/lib/ek/character-draft-queue";
import type { ReviewJobInput, ReviewJobStore } from "./lore-review-jobs.server";
import type { PreparedCharacterDraft } from "./character-draft-prepared.server";
import type { DurableLoreRef } from "./durable-lore-review.server";
import { callSupabaseReviewQueue, createSupabaseReviewStore } from "./postgres-review-jobs.server";
import { refundFailedReviews, runChargedReviewAttempt } from "./lore-review-runner.server";

export type DurableCharacterRef = DurableLoreRef;
type Retry = { id: string; expectedAt: number };
type LoadResult = {status:"ready";payload:PreparedCharacterDraft} | {status:"stale"|"denied"|"missing"};
type WorkerDeps = {
  store: ReviewJobStore<CharacterDraftResult>;
  load: (ref: DurableCharacterRef) => Promise<LoadResult>;
  execute: typeof import("./character-draft-prepared.server").executePreparedCharacterDraft;
};

export async function startDurableCharacterDraft(owner: string, input: ReviewJobInput, payload: PreparedCharacterDraft, retry?: Retry) {
  const store = createSupabaseReviewStore<CharacterDraftResult>("character");
  const result = retry
    ? await store.beginRetry(owner, input.projectId, retry.id, retry.expectedAt, payload)
    : await store.start(owner, { ...input, payload });
  if (!result.ok) return result;
  const ref: DurableCharacterRef = {owner, projectId: input.projectId, id: result.job.id, attemptAt: result.job.startedAt};
  try {
    const [{start}, {sparkCharacterDraftWorkflow}] = await Promise.all([
      import("workflow/api"), import("@/workflows/spark-character-draft")
    ]);
    await start(sparkCharacterDraftWorkflow, [ref]);
  } catch {
    // Do not start another paid call if delivery may already have been accepted.
    console.warn("Spark character workflow dispatch was not confirmed", ref.id);
  }
  return result;
}

export async function executeDurableCharacterDraft(ref: DurableCharacterRef, deps?: WorkerDeps): Promise<void> {
  const worker = deps ?? {
    store: createSupabaseReviewStore<CharacterDraftResult>("character"),
    load: async (key: DurableCharacterRef) => await callSupabaseReviewQueue("load", "character", key) as LoadResult,
    execute: (await import("./character-draft-prepared.server")).executePreparedCharacterDraft,
  };
  const loaded = await worker.load(ref);
  if (loaded.status === "stale") {
    await refundFailedReviews(ref.owner, worker.store);
    return;
  }
  if (loaded.status !== "ready" || loaded.payload?.version !== 1) {
    await worker.store.finish(ref.id, {ok:false,error:"The character draft context is unavailable, changed, or access was revoked."}, ref.attemptAt);
    await refundFailedReviews(ref.owner, worker.store);
    return;
  }
  await runChargedReviewAttempt(worker.store, ref.owner, ref.id, ref.attemptAt, async mode => {
    const result = await worker.execute(loaded.payload, mode);
    const current = await worker.load(ref);
    if (current.status !== "ready") return {ok:false,error:"The character or access changed while Spark was drafting. Start a new draft."};
    return result;
  });
}
