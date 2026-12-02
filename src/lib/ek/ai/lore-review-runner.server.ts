import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import type { ReviewResult } from "@/lib/ek/review-queue";
import type { SparkMode } from "@/lib/ek/spark-modes";
import { refundCoins, reserveCoins, sparkModeOf } from "./coins.server";
import { loreReviewJobs, openLoreReviewJobs } from "./lore-review-jobs.server";

type JobInput = Parameters<ReturnType<typeof loreReviewJobs>["start"]>[1];

export async function refundFailedReviews<T>(owner: string, store: ReturnType<typeof openLoreReviewJobs<T>>) {
  await Promise.all(store.refunds(owner).map(async ({ id, ledger }) => {
    if (await refundCoins(ledger)) store.settleRefund(id, ledger);
  }));
}

export async function listLoreReviewJobs(owner: string, projectId: string) {
  const store = loreReviewJobs();
  const jobs = store.list(owner, projectId);
  // A prior process may have stopped after recording the charge or failure.
  await refundFailedReviews(owner, store).catch(() => {});
  return jobs;
}

export function startLoreReviewJob(owner: string, input: JobInput, review: (mode: SparkMode) => Promise<ReviewResult>) {
  return startChargedReviewJob(loreReviewJobs(), owner, input, review);
}

export function startChargedReviewJob<T>(
  store: ReturnType<typeof openLoreReviewJobs<T>>, owner: string, input: JobInput,
  review: (mode: SparkMode) => Promise<{ ok: true; review: T } | { ok: false; error: string }>,
  retry?: { id: string; expectedAt: number },
) {
  const result = retry ? store.beginRetry(owner, input.projectId, retry.id, retry.expectedAt) : store.start(owner, input);
  if (!result.ok) return result;

  const { id, startedAt } = result.job;
  const chargeRef = retry ? crypto.randomUUID() : id;
  // The provider request has its own timeout and does not use the browser's signal.
  setImmediate(() => {
    void run().catch((error: unknown) => {
      console.error("Spark review worker failed", id, error instanceof Error ? error.name : "Unknown error");
    });
  });
  return result;

  async function run() {
    let ledger: string | undefined;
    let chargeRecorded = false;
    try {
      const mode = await sparkModeOf(owner);
      const reserved = await reserveCoins(owner, "write", mode, chargeRef);
      if (!reserved || reserved === "limited") {
        store.finish(id, { ok: false, error: reserved === "limited" ? RATE_LIMITED : NOT_ENOUGH_COINS }, startedAt);
        return;
      }
      ledger = reserved;
      chargeRecorded = store.rememberCharge(id, ledger, startedAt);
      if (!chargeRecorded) return;
      store.finish(id, await review(mode), startedAt);
    } catch {
      store.finish(id, { ok: false, error: "Spark could not finish this job. You can start it again." }, startedAt);
    } finally {
      if (ledger && !chargeRecorded) await refundCoins(ledger);
      if (chargeRecorded) await refundFailedReviews(owner, store);
    }
  }
}
