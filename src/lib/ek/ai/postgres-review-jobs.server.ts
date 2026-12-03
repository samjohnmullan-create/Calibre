import type { ReviewCharge, ReviewJobInput, ReviewJobStart, ReviewJobStore, SparkReviewJob } from "./lore-review-jobs.server";

export type ReviewQueueKind = "lore" | "character";
export type ReviewQueueRpc = (operation: string, kind: ReviewQueueKind, args: Record<string, unknown>) => Promise<unknown>;
type Row<T> = {
  id: string; project_id: string; entry_id: string; name: string; snapshot: string;
  started_at: number | string; status: "running" | "ready" | "failed";
  result: T | null; error: string | null;
};
function toJob<T>(row: Row<T>): SparkReviewJob<T> {
  return { id: row.id, projectId: row.project_id, entryId: row.entry_id, name: row.name,
    snapshot: row.snapshot, startedAt: Number(row.started_at), status: row.status,
    ...(row.result === null ? {} : { review: row.result }), error: row.error };
}

/** Requires the reviewed server-only database contract in docs/spark-review-queue-proposal.sql.
 * Not selected by production yet: deploy the database contract and worker lifecycle together.
 */
export function createPostgresReviewStore<T>(kind: ReviewQueueKind, rpc: ReviewQueueRpc): ReviewJobStore<T> {
  const call = (operation: string, args: Record<string, unknown>) => rpc(operation, kind, args);
  async function start(operation: string, args: Record<string, unknown>): Promise<ReviewJobStart<T>> {
    const value = await call(operation, args) as { ok: true; job: Row<T> } | { ok: false; error: string };
    return value.ok ? { ok: true, job: toJob(value.job) } : value;
  }
  return {
    async reserveCharge(owner, id, attemptAt, mode) {
      const value = await call("reserve", { owner, id, attemptAt, mode }) as ReviewCharge;
      if (value?.status === "reserved" && typeof value.ledger === "string" && value.ledger) return value;
      if (value?.status === "stale" || value?.status === "limited" || value?.status === "insufficient") return value;
      throw new Error("Spark charge reservation returned an invalid result.");
    },
    start: (owner: string, input: ReviewJobInput) => start("start", { owner, ...input }),
    beginRetry: (owner, projectId, id, expectedAt, payload) => start("retry", { owner, projectId, id, expectedAt, ...(payload === undefined ? {} : { payload }) }),
    async list(owner, projectId) {
      return (await call("list", { owner, projectId }) as Row<T>[]).map(toJob);
    },
    async clear(owner, projectId, id) { return await call("clear", { owner, projectId, id }) === true; },
    async rememberCharge(id, ledger, attemptAt) {
      return await call("charge", { id, ledger, attemptAt: attemptAt ?? null }) === true;
    },
    async finish(id, result, attemptAt) {
      await call("finish", { id, ...result, attemptAt: attemptAt ?? null });
    },
    async refunds(owner) { return await call("refunds", { owner }) as { id: string; ledger: string }[]; },
    async settleRefund(id, ledger) { await call("settle", { id, ledger }); },
  };
}

/** Server-only Supabase transport. Do not select until the schema and execution lifecycle are verified. */
export function createSupabaseReviewStore<T>(kind: ReviewQueueKind): ReviewJobStore<T> {
  return createPostgresReviewStore<T>(kind, callSupabaseReviewQueue);
}

export async function callSupabaseReviewQueue(operation: string, queueKind: ReviewQueueKind, args: Record<string, unknown>) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const client = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
    const { data, error } = await client.rpc("calibre_spark_review_queue", {
      operation, queue_kind: queueKind, args,
    });
    if (error) throw new Error("Spark job storage is temporarily unavailable.");
    return data;
}
