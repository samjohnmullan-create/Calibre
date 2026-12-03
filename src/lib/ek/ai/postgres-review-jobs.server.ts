import type { ReviewJobInput, ReviewJobStart, ReviewJobStore, SparkReviewJob } from "./lore-review-jobs.server";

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
    start: (owner: string, input: ReviewJobInput) => start("start", { owner, ...input }),
    beginRetry: (owner, projectId, id, expectedAt) => start("retry", { owner, projectId, id, expectedAt }),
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
