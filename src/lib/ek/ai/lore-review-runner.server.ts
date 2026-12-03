import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import type { ReviewResult } from "@/lib/ek/review-queue";
import type { SparkMode } from "@/lib/ek/spark-modes";
import { refundCoins, reserveCoins, sparkModeOf } from "./coins.server";
import { loreReviewJobs, type ReviewJobStore, type ReviewJobInput } from "./lore-review-jobs.server";

type JobInput = ReviewJobInput;

export async function refundFailedReviews<T>(owner: string, store: ReviewJobStore<T>) {
  await Promise.all((await store.refunds(owner)).map(async ({ id, ledger }) => {
    if (await refundCoins(ledger)) await store.settleRefund(id, ledger);
  }));
}

export async function listLoreReviewJobs(owner: string, projectId: string) {
  const store = loreReviewJobs();
  const jobs = await store.list(owner, projectId);
  // A prior process may have stopped after recording the charge or failure.
  await refundFailedReviews(owner, store).catch(() => {});
  return jobs;
}

export function startLoreReviewJob(owner: string, input: JobInput, review: (mode: SparkMode) => Promise<ReviewResult>) {
  return startChargedReviewJob(loreReviewJobs(), owner, input, review);
}

export async function startChargedReviewJob<T>(
  store: ReviewJobStore<T>, owner: string, input: JobInput,
  review: (mode: SparkMode) => Promise<{ ok: true; review: T } | { ok: false; error: string }>,
  retry?: { id: string; expectedAt: number },
) {
  const result = await (retry ? store.beginRetry(owner, input.projectId, retry.id, retry.expectedAt) : store.start(owner, input));
  if (!result.ok) return result;

  const { id, startedAt } = result.job;
  const chargeRef = retry ? crypto.randomUUID() : id;
  // The provider request has its own timeout and does not use the browser's signal.
  setImmediate(() => {
    void runChargedReviewAttempt(store, owner, id, startedAt, review, chargeRef).catch((error: unknown) => {
      console.error("Spark review worker failed", id, error instanceof Error ? error.name : "Unknown error");
    });
  });
  return result;

}

export async function runChargedReviewAttempt<T>(
  store: ReviewJobStore<T>, owner: string, id: string, startedAt: number,
  review: (mode: SparkMode) => Promise<{ ok: true; review: T } | { ok: false; error: string }>,
  chargeRef = id,
) {
    let ledger: string | undefined;
    let chargeRecorded = false;
    try {
      const mode = await sparkModeOf(owner);
      if (store.reserveCharge) {
        const reserved = await store.reserveCharge(owner, id, startedAt, mode);
        if (reserved.status === "stale") return;
        if (reserved.status !== "reserved") {
          await store.finish(id, { ok: false, error: reserved.status === "limited" ? RATE_LIMITED : NOT_ENOUGH_COINS }, startedAt);
          return;
        }
        chargeRecorded = true;
      } else {
        const reserved = await reserveCoins(owner, "write", mode, chargeRef);
        if (!reserved || reserved === "limited") {
          await store.finish(id, { ok: false, error: reserved === "limited" ? RATE_LIMITED : NOT_ENOUGH_COINS }, startedAt);
          return;
        }
        ledger = reserved;
        chargeRecorded = await store.rememberCharge(id, ledger, startedAt);
        if (!chargeRecorded) return;
      }
      await store.finish(id, await review(mode), startedAt);
    } catch {
      await store.finish(id, { ok: false, error: "Spark could not finish this job. You can start it again." }, startedAt);
    } finally {
      if (ledger && !chargeRecorded) await refundCoins(ledger);
      // A reservation can commit even if its response is interrupted.
      if (chargeRecorded || store.reserveCharge) await refundFailedReviews(owner, store);
    }
  }
