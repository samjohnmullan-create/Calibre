import type { QueuedReferenceSheet } from "@/lib/ek/reference-sheet";
import { openSparkJobDatabase, sparkJobDatabasePath } from "./spark-job-database.server";
import { refundCoins, reserveCoins, sparkModeOf } from "./coins.server";
import { ArtworkProviderError } from "./openrouter-artwork.server";
import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import { TENCENT_IMAGE_MODEL } from "./cloud-artwork-models";

type JobScope = { userId: string; projectId: string; entryId: string };
type JobInput = JobScope & { id: string; sheet?: QueuedReferenceSheet };
type Job = { id: string; entryId: string; createdAt: string; status: "running" | "completed" | "failed" | "expired"; error: string | null; sheet: string | null };
const deadline = 5 * 60 * 1000;
const retention = 7 * 24 * 60 * 60 * 1000;
const maxResultsPerAccount = 12;
const mimeTypes = new Set(["image/png", "image/jpeg", "image/webp"]);

export function openTencentJobs(path: string, now = Date.now) {
  const db = openSparkJobDatabase(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS tencent_jobs (
      id TEXT PRIMARY KEY, userId TEXT NOT NULL, projectId TEXT NOT NULL, entryId TEXT NOT NULL,
      created INTEGER NOT NULL, status TEXT NOT NULL, error TEXT, ledger TEXT, mime TEXT, result BLOB, sheet TEXT
    );
    CREATE INDEX IF NOT EXISTS tencent_jobs_owner ON tencent_jobs(userId, projectId, entryId, created DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS tencent_jobs_running ON tencent_jobs(userId, projectId, entryId) WHERE status = 'running';
  `);
  db.exec("BEGIN IMMEDIATE");
  try {
    if (!db.prepare("PRAGMA table_info(tencent_jobs)").all().some((column) => column.name === "sheet")) {
      db.exec("ALTER TABLE tencent_jobs ADD COLUMN sheet TEXT");
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    db.close();
    throw error;
  }
  const summary = "id, entryId, strftime('%Y-%m-%dT%H:%M:%fZ', created / 1000.0, 'unixepoch') AS createdAt, status, error, sheet";
  function expire(userId: string) {
    db.prepare("UPDATE tencent_jobs SET status = 'failed', error = ? WHERE userId = ? AND status = 'running' AND created < ?")
      .run("Tencent generation was interrupted. You can queue a new draft.", userId, now() - deadline);
    db.prepare("DELETE FROM tencent_jobs WHERE ledger IS NULL AND created < ?").run(now() - retention);
  }
  function existing({ id, userId, projectId, entryId }: JobInput) {
    return db.prepare(`SELECT ${summary} FROM tencent_jobs WHERE id = ? AND userId = ? AND projectId = ? AND entryId = ?`)
      .get(id, userId, projectId, entryId) as Job | undefined;
  }
  return {
    close: () => db.close(),
    existing,
    start(input: JobInput) {
      db.exec("BEGIN IMMEDIATE");
      try {
        expire(input.userId);
        const prior = existing(input);
        if (prior) return { job: prior, start: false as const };
        const active = db.prepare("SELECT id, projectId, entryId FROM tencent_jobs WHERE userId = ? AND status = 'running'")
          .all(input.userId);
        if (active.some((row) => row.projectId === input.projectId && row.entryId === input.entryId))
          return { error: "A Tencent job is already running for this entry." };
        if (active.length >= 3) return { error: "Three Tencent jobs are already running." };
        const total = db.prepare("SELECT count(*) AS count FROM tencent_jobs WHERE userId = ? AND created >= ? AND status <> 'expired'")
          .get(input.userId, now() - retention);
        if (Number(total?.count) >= maxResultsPerAccount) {
          const expired = db.prepare(`
            UPDATE tencent_jobs SET status = 'expired', mime = NULL, result = NULL
            WHERE id = (SELECT id FROM tencent_jobs WHERE userId = ? AND status IN ('completed', 'failed')
              AND ledger IS NULL ORDER BY created LIMIT 1)
          `).run(input.userId);
          if (!expired.changes) return { error: "The Tencent queue is temporarily full. Refresh the queue before retrying." };
        }
        db.prepare("INSERT INTO tencent_jobs (id, userId, projectId, entryId, created, status, sheet) VALUES (?, ?, ?, ?, ?, 'running', ?)")
          .run(input.id, input.userId, input.projectId, input.entryId, now(), input.sheet ? JSON.stringify(input.sheet) : null);
        return { job: existing(input)!, start: true as const };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      } finally {
        if (db.isTransaction) db.exec("COMMIT");
      }
    },
    list(userId: string, projectId: string, entryId?: string) {
      expire(userId);
      const params = entryId ? [userId, projectId, entryId] : [userId, projectId];
      return db.prepare(`SELECT ${summary} FROM tencent_jobs WHERE userId = ? AND projectId = ? AND status <> 'expired'
        ${entryId ? "AND entryId = ?" : ""} ORDER BY created DESC`).all(...params) as Job[];
    },
    charge(id: string, ledger: string) {
      return db.prepare("UPDATE tencent_jobs SET ledger = ? WHERE id = ? AND status = 'running'").run(ledger, id).changes === 1;
    },
    complete(id: string, mime: string, result: Uint8Array) {
      db.prepare("UPDATE tencent_jobs SET status = 'completed', mime = ?, result = ?, ledger = NULL WHERE id = ? AND status = 'running'")
        .run(mime, result, id);
    },
    fail(id: string, error: string) {
      db.prepare("UPDATE tencent_jobs SET status = 'failed', error = ? WHERE id = ? AND status = 'running'").run(error, id);
    },
    refunds(userId: string) {
      return db.prepare("SELECT id, ledger FROM tencent_jobs WHERE userId = ? AND status = 'failed' AND ledger IS NOT NULL")
        .all(userId) as { id: string; ledger: string }[];
    },
    settle(id: string, ledger: string) {
      db.prepare("UPDATE tencent_jobs SET ledger = NULL WHERE id = ? AND ledger = ? AND status = 'failed'").run(id, ledger);
    },
    result({ id, userId, projectId, entryId }: JobInput) {
      return db.prepare("SELECT mime, result FROM tencent_jobs WHERE id = ? AND userId = ? AND projectId = ? AND entryId = ? AND status = 'completed' AND created >= ?")
        .get(id, userId, projectId, entryId, now() - retention) as { mime: string; result: Uint8Array } | undefined;
    },
  };
}

let db: ReturnType<typeof openTencentJobs> | undefined;
export function tencentJobs() {
  return db ??= openTencentJobs(process.env.CALIBRE_TENCENT_DB_PATH ?? sparkJobDatabasePath("tencent.sqlite"));
}

async function refundFailures(userId: string) {
  const store = tencentJobs();
  await Promise.all(store.refunds(userId).map(async ({ id, ledger }) => {
    if (await refundCoins(ledger)) store.settle(id, ledger);
  }));
}

export async function existingTencentJob(input: JobInput) {
  if(process.env.CALIBRE_DURABLE_TENCENT === "1")return (await import("./durable-tencent-jobs.server")).existingDurableTencentJob(input);
  return tencentJobs().existing(input);
}

export async function listTencentJobs(userId: string, projectId: string, entryId?: string) {
  if(process.env.CALIBRE_DURABLE_TENCENT === "1")return (await import("./durable-tencent-jobs.server")).listDurableTencentJobs(userId,projectId,entryId);
  const jobs = tencentJobs().list(userId, projectId, entryId);
  await refundFailures(userId).catch(() => {});
  return jobs.map(({ sheet, ...job }) => ({ ...job, model: TENCENT_IMAGE_MODEL, sheet: sheet ? JSON.parse(sheet) as QueuedReferenceSheet : null }));
}

export function startTencentJob(input: JobInput, generate: () => Promise<Response>): Response {
  const store = tencentJobs();
  const result = store.start(input);
  if (!result.job) return new Response(result.error, { status: 409 });
  if (result.start) setImmediate(() => {
    void run().catch(() => console.error("Tencent background job could not be updated", input.id));
  });
  return Response.json({ id: result.job.id, status: result.job.status }, { status: 202, headers: { "Cache-Control": "no-store" } });

  async function run() {
    let ledger: string | undefined;
    let recorded = false;
    try {
      const mode = await sparkModeOf(input.userId);
      const reserved = await reserveCoins(input.userId, "cover", mode, input.id);
      if (!reserved || reserved === "limited") {
        store.fail(input.id, reserved === "limited" ? RATE_LIMITED : NOT_ENOUGH_COINS);
        return;
      }
      ledger = reserved;
      recorded = store.charge(input.id, ledger);
      if (!recorded) return;
      const response = await generate();
      const mime = response.headers.get("Content-Type") ?? "";
      if (!response.ok || !mimeTypes.has(mime)) throw new Error("Unsupported Tencent image");
      store.complete(input.id, mime, new Uint8Array(await response.arrayBuffer()));
    } catch (error) {
      store.fail(input.id, error instanceof ArtworkProviderError ? error.message : "Tencent did not finish this artwork. Try again.");
    } finally {
      if (ledger && !recorded) await refundCoins(ledger);
      if (recorded) await refundFailures(input.userId);
    }
  }
}
