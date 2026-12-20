import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

const MINUTE = 60000, RETENTION = 7 * 24 * 60 * MINUTE;
const ROW_LIMIT = 80, OWNER_LIMIT = 8;
type Queue = "atlas" | "tencent" | "audio" | "lore" | "character";
type CandidateQuery = { queue: Queue; table: string; owner: "owner" | "user_id"; time: "created_at" | "started_at"; filter: string; kind?: "lore" | "character" };

function and(...clauses: string[]) { return "and(" + clauses.join(",") + ")"; }
function or(...clauses: string[]) { return clauses.join(","); }

/** Candidate selection mirrors the deployed RPC timeouts. The RPC, not this
 * read, locks the owner and decides whether a refund or deletion is allowed. */
export function maintenanceQueries(now: number): CandidateQuery[] {
  const at = (age: number) => new Date(now - age).toISOString();
  const expired = "created_at.lt." + at(RETENTION);
  const old = "created_at.lt." + at(15 * MINUTE);
  const image = (queue: "atlas" | "tencent", timeout: number): CandidateQuery => {
    const ledger = queue === "atlas" ? ["ledger.is.null", "planning_ledger.is.null"] : ["ledger.is.null"];
    return { queue, table: "calibre_spark_" + queue + "_jobs", owner: "user_id", time: "created_at",
      filter: or(
        and("status.eq.running", "created_at.lt." + at(timeout)),
        and("status.eq.failed", "ledger.not.is.null"),
        ...(queue === "atlas" ? [and("status.eq.failed", "planning_ledger.not.is.null")] : []),
        and("status.in.(completed,failed)", expired, ...ledger),
        and("status.eq.completed", "input_removed.eq.false"),
        and("status.in.(failed,expired)", old, "or(input_removed.eq.false,result_removed.eq.false)"),
        and("status.eq.expired", expired, "input_removed.eq.true", "result_removed.eq.true", ...ledger)
      ) };
  };
  const audio: CandidateQuery = { queue: "audio", table: "calibre_spark_audio_jobs", owner: "owner", time: "created_at",
    filter: or(
      and("status.eq.queued", "scene_id.is.null", "created_at.lt." + at(5 * MINUTE)),
      and("status.eq.queued", "scene_id.not.is.null", "scene_total.lte.12", "created_at.lt." + at(30 * MINUTE)),
      and("status.eq.queued", "scene_id.not.is.null", "scene_total.gt.12", "created_at.lt." + at(120 * MINUTE)),
      and("status.eq.running", "claimed_at.lt." + at(5 * MINUTE)),
      and("status.eq.running", "claimed_at.is.null", "created_at.lt." + at(5 * MINUTE)),
      and("status.eq.failed", "ledger.not.is.null"),
      and("status.in.(ready,failed)", expired, "ledger.is.null"),
      and("status.in.(failed,expired)", "result_removed.eq.false", old, "or(claimed_at.is.null,claimed_at.lt." + at(15 * MINUTE) + ")"),
      and("status.eq.expired", "result_removed.eq.true", "ledger.is.null")
    ) };
  const review = (kind: "lore" | "character"): CandidateQuery => ({
    queue: kind, kind, table: "calibre_spark_review_jobs", owner: "owner", time: "started_at",
    filter: or(and("status.eq.running", "started_at.lt." + (now - 5 * MINUTE)),
      and("status.neq.running", "ledger.not.is.null"),
      and("ledger.is.null", "started_at.lt." + (now - RETENTION))) });
  return [image("atlas", 15 * MINUTE), image("tencent", 5 * MINUTE), audio, review("lore"), review("character")];
}

type MaintenanceDeps = {
  candidates: (query: CandidateQuery) => Promise<string[]>;
  reconcile: (queue: Queue, owner: string) => Promise<void>;
};

/** Bound the work and isolate queues. Repeated/overlapping sweeps are safe:
 * the existing worker RPCs atomically claim refunds and verify storage paths.
 * Never dispatch a model or retry a paid provider request here. */
export async function sweepSparkMaintenance(deps: MaintenanceDeps, now = Date.now()) {
  const results = await Promise.all(maintenanceQueries(now).map(async query => {
    let owners: string[];
    try { owners = [...new Set(await deps.candidates(query))].filter(id => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)).slice(0, OWNER_LIMIT); }
    catch { return { queue: query.queue, attempted: 0, errors: 1 }; }
    let errors = 0;
    // Small batches limit concurrent database and Storage requests.
    for (let offset = 0; offset < owners.length; offset += 2) {
      const results = await Promise.allSettled(owners.slice(offset, offset + 2).map(owner => deps.reconcile(query.queue, owner)));
      errors += results.filter(r => r.status === "rejected").length;
    }
    return { queue: query.queue, attempted: owners.length, errors };
  }));
  return results;
}

async function productionDeps(): Promise<MaintenanceDeps> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient;
  return {
    async candidates(query) {
      let rows = db.from(query.table).select(query.owner).or(query.filter);
      if (query.kind) rows = rows.eq("kind", query.kind);
      const { data, error } = await rows.order(query.time, { ascending: true }).limit(ROW_LIMIT);
      if (error) throw new Error("Maintenance candidate lookup failed.");
      return (data ?? []).map(row => String((row as unknown as Record<string, unknown>)[query.owner]));
    },
    async reconcile(queue, owner) {
      switch (queue) {
        case "atlas": return (await import("./durable-atlas-map.server")).maintainDurableAtlasMaps(owner);
        case "tencent": return (await import("./durable-tencent-jobs.server")).maintainDurableTencentJobs(owner);
        case "audio": return (await import("./durable-audio.server")).maintainDurableAudioJobs(owner);
        default: {
          const { createSupabaseReviewStore } = await import("./postgres-review-jobs.server");
          const { refundFailedReviews } = await import("./lore-review-runner.server");
          await refundFailedReviews(owner, createSupabaseReviewStore(queue));
        }
      }
    }
  };
}

export function authorizedMaintenance(request: Request, secret: string | undefined) {
  if (!secret?.trim()) return false;
  const supplied = /^Bearer ([^\s,]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!supplied) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(secret), digest(supplied));
}

export async function handleSparkMaintenance(request: Request, deps?: MaintenanceDeps, secret = process.env.CRON_SECRET) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!authorizedMaintenance(request, secret)) return new Response("Unauthorized", { status: 401, headers });
  try {
    const results = await sweepSparkMaintenance(deps ?? await productionDeps());
    const errors = results.reduce((n, r) => n + r.errors, 0);
    // Only aggregate counts are returned or logged. No identities or inputs.
    if (errors) console.warn("Spark maintenance partial failure", results);
    else console.info("Spark maintenance completed", results);
    return Response.json({ ok: errors === 0, queues: results }, { status: errors ? 503 : 200, headers });
  } catch {
    console.error("Spark maintenance failed");
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
