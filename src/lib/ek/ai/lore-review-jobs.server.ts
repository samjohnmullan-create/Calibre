import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { LoreReview } from "@/lib/ek/lore-review";
import type { ReviewJob, ReviewResult } from "@/lib/ek/review-queue";

const REVIEW_TIMEOUT = 5 * 60 * 1000;
const REVIEW_RETENTION = 7 * 24 * 60 * 60 * 1000;

type JobRow = Omit<ReviewJob, "review"> & { result: string | null };
type JobInput = Pick<ReviewJob, "projectId" | "entryId" | "name" | "snapshot">;

export function openLoreReviewJobs(path: string, now = Date.now) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    PRAGMA journal_mode = WAL;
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
      UPDATE lore_review_jobs SET status = 'failed', error = 'The review was interrupted. You can start it again.'
      WHERE owner = ? AND status = 'running' AND startedAt < ?
    `).run(owner, time - REVIEW_TIMEOUT);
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
        if (existing?.status === "running") return { ok: false as const, error: "A review is already running for this entry." };
        if (existing?.status === "ready") return { ok: false as const, error: "Open or discard the completed review first." };
        if (existing?.ledger) return { ok: false as const, error: "The previous review is still being refunded. Try again shortly." };
        if (Number(counts?.running) >= 3) return { ok: false as const, error: "Three reviews are already running." };
        if (!existing && Number(counts?.total) >= 20) return { ok: false as const, error: "The review queue is full. Apply or discard a finished review first." };
        const job: ReviewJob = { ...input, id: randomUUID(), startedAt: now(), status: "running" };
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
    list(owner: string, projectId: string): ReviewJob[] {
      expire(owner);
      const rows = db.prepare("SELECT id, projectId, entryId, name, snapshot, startedAt, status, result, error FROM lore_review_jobs WHERE owner = ? AND projectId = ? ORDER BY startedAt DESC")
        .all(owner, projectId) as unknown as JobRow[];
      return rows.map(({ result, ...row }) => ({ ...row, review: result ? JSON.parse(result) as LoreReview : undefined }));
    },
    clear(owner: string, projectId: string, id: string) {
      const result = db.prepare("DELETE FROM lore_review_jobs WHERE owner = ? AND projectId = ? AND id = ? AND status <> 'running' AND ledger IS NULL")
        .run(owner, projectId, id);
      return result.changes > 0;
    },
    rememberCharge(id: string, ledger: string) {
      const result = db.prepare("UPDATE lore_review_jobs SET ledger = ? WHERE id = ? AND status = 'running'").run(ledger, id);
      return result.changes > 0;
    },
    finish(id: string, result: ReviewResult) {
      db.prepare(`
        UPDATE lore_review_jobs SET status = ?, result = ?, error = ?, ledger = CASE WHEN ? THEN NULL ELSE ledger END
        WHERE id = ? AND status = 'running'
      `).run(result.ok ? "ready" : "failed", result.ok ? JSON.stringify(result.review) : null,
        result.ok ? null : result.error, Number(result.ok), id);
    },
    refunds(owner: string) {
      return db.prepare("SELECT id, ledger FROM lore_review_jobs WHERE owner = ? AND status = 'failed' AND ledger IS NOT NULL")
        .all(owner) as { id: string; ledger: string }[];
    },
    settleRefund(id: string, ledger: string) {
      db.prepare("UPDATE lore_review_jobs SET ledger = NULL WHERE id = ? AND ledger = ? AND status = 'failed'").run(id, ledger);
    },
  };
}

let store: ReturnType<typeof openLoreReviewJobs> | undefined;

export function loreReviewJobs() {
  // Keep private drafts outside the served and deployed application directories.
  const instance = createHash("sha256").update(process.cwd()).digest("hex").slice(0, 16);
  return store ??= openLoreReviewJobs(process.env.CALIBRE_REVIEW_DB_PATH ?? join(homedir(), ".calibre-spark", instance, "reviews.sqlite"));
}
