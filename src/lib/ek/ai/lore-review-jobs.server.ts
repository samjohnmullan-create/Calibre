import { randomUUID } from "node:crypto";
import { openSparkJobDatabase, sparkJobDatabasePath } from "./spark-job-database.server";
import type { LoreReview } from "@/lib/ek/lore-review";
import type { ReviewJob } from "@/lib/ek/review-queue";
import { createSupabaseReviewStore } from "./postgres-review-jobs.server";
import type { SparkMode } from "@/lib/ek/spark-modes";

const REVIEW_TIMEOUT = 5 * 60 * 1000;
const REVIEW_RETENTION = 7 * 24 * 60 * 60 * 1000;

export type SparkReviewJob<T> = Omit<ReviewJob, "review"> & { review?: T };
type JobRow = Omit<ReviewJob, "review"> & { result: string | null };
export type ReviewJobInput = Pick<ReviewJob, "projectId" | "entryId" | "name" | "snapshot"> & { payload?: unknown };
type JobInput = ReviewJobInput;
type Awaitable<T> = T | Promise<T>;
export type ReviewJobStart<T> = { ok: true; job: SparkReviewJob<T> } | { ok: false; error: string };

export type ReviewCharge = { status: "reserved"; ledger: string } | { status: "stale" | "limited" | "insufficient" };

/** Storage contract: SQLite remains synchronous locally; a shared database may perform I/O. */
export interface ReviewJobStore<T> {
  start(owner: string, input: ReviewJobInput): Awaitable<ReviewJobStart<T>>;
  beginRetry(owner: string, projectId: string, id: string, expectedAt: number, payload?: unknown): Awaitable<ReviewJobStart<T>>;
  list(owner: string, projectId: string): Awaitable<SparkReviewJob<T>[]>;
  clear(owner: string, projectId: string, id: string): Awaitable<boolean>;
  reserveCharge?(owner: string, id: string, attemptAt: number, mode: SparkMode): Promise<ReviewCharge>;
  rememberCharge(id: string, ledger: string, attemptAt?: number): Awaitable<boolean>;
  finish(id: string, result: { ok: true; review: T } | { ok: false; error: string }, attemptAt?: number): Awaitable<void>;
  refunds(owner: string): Awaitable<{ id: string; ledger: string }[]>;
  settleRefund(id: string, ledger: string): Awaitable<void>;
}

export function openLoreReviewJobs<T = LoreReview>(path: string, now = Date.now, noun = "review") {
  const db = openSparkJobDatabase(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS lore_review_jobs (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, projectId TEXT NOT NULL, entryId TEXT NOT NULL,
      name TEXT NOT NULL, snapshot TEXT NOT NULL, startedAt INTEGER NOT NULL,
      status TEXT NOT NULL, result TEXT, error TEXT, ledger TEXT,
      UNIQUE(owner, projectId, entryId)
    );
  `);

  function expire(owner: string) {
    const time = now();
    db.prepare(`
      UPDATE lore_review_jobs SET status = CASE WHEN result IS NULL THEN 'failed' ELSE 'ready' END, error = ?
      WHERE owner = ? AND status = 'running' AND startedAt < ?
    `).run(`The ${noun} was interrupted. You can start it again.`, owner, time - REVIEW_TIMEOUT);
    db.prepare("DELETE FROM lore_review_jobs WHERE ledger IS NULL AND startedAt < ?").run(time - REVIEW_RETENTION);
  }

  return {
    close: () => db.close(),
    start(owner: string, input: JobInput) {
      db.exec("BEGIN IMMEDIATE");
      try {
        expire(owner);
        const existing = db.prepare("SELECT status, ledger FROM lore_review_jobs WHERE owner = ? AND projectId = ? AND entryId = ?")
          .get(owner, input.projectId, input.entryId);
        const counts = db.prepare("SELECT count(*) AS total, sum(status = 'running') AS running FROM lore_review_jobs WHERE owner = ?")
          .get(owner);
        if (existing?.status === "running") return { ok: false as const, error: `A ${noun} is already running. Open Spark Activity to check it.` };
        if (existing?.status === "ready") return { ok: false as const, error: `Open or discard the completed ${noun} in Spark Activity first.` };
        if (existing?.ledger) return { ok: false as const, error: `The previous ${noun} is still being refunded. Try again shortly.` };
        if (Number(counts?.running) >= 3) return { ok: false as const, error: `Three ${noun}s are already running.` };
        if (!existing && Number(counts?.total) >= 20) return { ok: false as const, error: `The ${noun} queue is full. Apply or discard a finished draft first.` };
        const {payload: _privatePayload, ...publicInput} = input;
        const job: SparkReviewJob<T> = { ...publicInput, id: randomUUID(), startedAt: now(), status: "running" };
        db.prepare("DELETE FROM lore_review_jobs WHERE owner = ? AND projectId = ? AND entryId = ?")
          .run(owner, input.projectId, input.entryId);
        db.prepare("INSERT INTO lore_review_jobs (id, owner, projectId, entryId, name, snapshot, startedAt, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
          .run(job.id, owner, job.projectId, job.entryId, job.name, job.snapshot, job.startedAt, job.status);
        return { ok: true as const, job };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      } finally {
        if (db.isTransaction) db.exec("COMMIT");
      }
    },
    beginRetry(owner: string, projectId: string, id: string, expectedAt: number) {
      expire(owner);
      const row = db.prepare(`
        UPDATE lore_review_jobs
        SET status = 'running', error = NULL, startedAt = max(startedAt + 1, ?)
        WHERE owner = ? AND projectId = ? AND id = ? AND startedAt = ?
          AND status = 'ready' AND result IS NOT NULL AND ledger IS NULL
          AND (SELECT count(*) FROM lore_review_jobs WHERE owner = ? AND status = 'running') < 3
        RETURNING id, projectId, entryId, name, snapshot, startedAt, status
      `).get(now(), owner, projectId, id, expectedAt, owner) as SparkReviewJob<T> | undefined;
      return row ? { ok: true as const, job: row } :
        { ok: false as const, error: "This draft changed or the queue is busy. Refresh and try again." };
    },
    list(owner: string, projectId: string): SparkReviewJob<T>[] {
      expire(owner);
      const rows = db.prepare("SELECT id, projectId, entryId, name, snapshot, startedAt, status, result, error FROM lore_review_jobs WHERE owner = ? AND projectId = ? ORDER BY startedAt DESC")
        .all(owner, projectId) as unknown as JobRow[];
      return rows.map(({ result, ...row }) => ({ ...row, review: result ? JSON.parse(result) as T : undefined }));
    },
    clear(owner: string, projectId: string, id: string) {
      const result = db.prepare("DELETE FROM lore_review_jobs WHERE owner = ? AND projectId = ? AND id = ? AND status <> 'running' AND ledger IS NULL")
        .run(owner, projectId, id);
      return result.changes > 0;
    },
    rememberCharge(id: string, ledger: string, attemptAt?: number) {
      const result = db.prepare("UPDATE lore_review_jobs SET ledger = ? WHERE id = ? AND status = 'running' AND (? IS NULL OR startedAt = ?)").run(ledger, id, attemptAt ?? null, attemptAt ?? null);
      return result.changes > 0;
    },
    finish(id: string, result: { ok: true; review: T } | { ok: false; error: string }, attemptAt?: number) {
      db.prepare(`
        UPDATE lore_review_jobs
        SET status = CASE WHEN ? OR result IS NOT NULL THEN 'ready' ELSE 'failed' END,
            result = coalesce(?, result), error = ?, ledger = CASE WHEN ? THEN NULL ELSE ledger END
        WHERE id = ? AND status = 'running' AND (? IS NULL OR startedAt = ?)
      `).run(Number(result.ok), result.ok ? JSON.stringify(result.review) : null,
        result.ok ? null : result.error, Number(result.ok), id, attemptAt ?? null, attemptAt ?? null);
    },
    refunds(owner: string) {
      return db.prepare("SELECT id, ledger FROM lore_review_jobs WHERE owner = ? AND status <> 'running' AND ledger IS NOT NULL")
        .all(owner) as { id: string; ledger: string }[];
    },
    settleRefund(id: string, ledger: string) {
      db.prepare("UPDATE lore_review_jobs SET ledger = NULL WHERE id = ? AND ledger = ? AND status <> 'running'").run(id, ledger);
    },
  };
}

let store: ReturnType<typeof openLoreReviewJobs<LoreReview>> | undefined;
let durableStore: ReviewJobStore<LoreReview> | undefined;

export function loreReviewJobs(): ReviewJobStore<LoreReview> {
  if (process.env.CALIBRE_DURABLE_LORE_REVIEWS === "1") return durableStore ??= createSupabaseReviewStore<LoreReview>("lore");
  // Keep private drafts outside the served and deployed application directories.
  return store ??= openLoreReviewJobs<LoreReview>(process.env.CALIBRE_REVIEW_DB_PATH ?? sparkJobDatabasePath("reviews.sqlite"));
}
