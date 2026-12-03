import type { PortraitLoraSelection } from "./portrait-loras";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { ImageActivity } from "@/lib/ek/spark-activity";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { refundCoins } from "./coins.server";
import { qwenEditEndpoint, qwenEditPayload } from "./qwen-edit.server";
import { portraitEndpoint, portraitPayload, workerError, type PortraitModel } from "./runpod-portrait.server";
import type { LoadedReference } from "./artwork-reference.server";

type JobRow = { id: string; user_id: string; project_id: string; entry_id: string; model: string; status: string; provider_endpoint: string; provider_job_id: string | null; callback_hash: string; coin_ledger_id: string; result_path: string | null; error_message: string | null; created_at: string; updated_at: string };
type ProviderJob = { id?: string; status?: string; error?: unknown; output?: { images?: {type?: string; data?: string}[]; error?: unknown } };
const db = () => supabaseAdmin as unknown as SupabaseClient;
const table = () => db().from("spark_image_jobs");
const bucket = () => db().storage.from("spark-job-results");
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const validProviderId = (id: unknown): id is string => typeof id === "string" && /^[a-zA-Z0-9-]{1,100}$/.test(id);
const headers = () => ({ Authorization: "Bearer " + process.env.RUNPOD_API_KEY!.trim(), "Content-Type": "application/json" });
const url = (ep: string) => "https://api.runpod.ai/v2/" + ep;
const terminal = (s: string) => s === "completed" || s === "failed";
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function fail(row: JobRow, message: string) {
  const { error } = await table().update({ status: "failed", error_message: message, updated_at: new Date().toISOString() }).eq("id", row.id).in("status", ["submitting","unknown","queued","running"]);
  if (error) throw new Error("Could not record failed job.");
  await refundCoins(row.coin_ledger_id); // existing refund RPC is idempotent
}

async function reconcile(row: JobRow, providerId: string): Promise<void> {
  if (terminal(row.status) || !validProviderId(providerId) || (row.provider_job_id && row.provider_job_id !== providerId)) return;
  const res = await fetch(url(row.provider_endpoint) + "/status/" + providerId, { headers: headers(), signal: AbortSignal.timeout(15000) });
  if (!res.ok) { await res.body?.cancel().catch(() => {}); throw new Error("Provider status temporarily unavailable."); }
  const job = await res.json() as ProviderJob;
  if (job.id !== providerId) throw new Error("Unexpected provider job.");
  const now = new Date().toISOString();
  if (job.status === "COMPLETED") {
    const img = job.output?.images?.[0];
    const b64 = img?.data;
    if (img?.type !== "base64" || typeof b64 !== "string" || b64.length > 16777216 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) {
      const detail = workerError(job);
      await fail(row, detail ? detail.replace(/\.?$/, ". ") : "Provider returned an invalid image.");
      return;
    }
    const png = Buffer.from(b64, "base64");
    if (!png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) { await fail(row, "Provider returned an invalid PNG."); return; }
    const path = row.user_id + "/" + row.id + ".png";
    const { error: upload } = await bucket().upload(path, png, { contentType: "image/png", upsert: true });
    if (upload) throw new Error("Result storage temporarily unavailable.");
    const { error } = await table().update({ status: "completed", result_path: path, provider_job_id: providerId, updated_at: now }).eq("id", row.id).in("status", ["submitting","unknown","queued","running"]);
    if (error) throw new Error("Could not record completed job.");
  } else if (["FAILED","CANCELLED","TIMED_OUT"].includes(job.status ?? "")) {
    const detail = workerError(job);
    await fail(row, (detail ? detail.replace(/\.?$/, ". ") : "Runpod " + job.status!.toLowerCase() + ". ") + "Coins refunded.");
  } else if (job.status === "IN_QUEUE" || job.status === "IN_PROGRESS") {
    const { error } = await table().update({ status: job.status === "IN_QUEUE" ? "queued" : "running", provider_job_id: providerId, updated_at: now }).eq("id", row.id).in("status", ["submitting","unknown","queued","running"]);
    if (error) throw new Error("Could not record provider status.");
  } else throw new Error("Unknown provider status.");
}

export async function startImageJob(args: { userId: string; projectId: string; entryId: string; coinId: string; prompt: string; refs: LoadedReference[]; strength: number; model: PortraitModel | "qwen-edit-2509"; wardrobe: boolean; loras?: PortraitLoraSelection[]; quality?: "draft" | "standard"; requestId: string }): Promise<Response> {
  const id = args.requestId;
  const token = randomBytes(32).toString("hex");
  const endpoint = args.model === "qwen-edit-2509" ? qwenEditEndpoint() : portraitEndpoint(args.model);
  if (!endpoint) throw new Error("Qwen editing is not enabled.");
  const webhook = "https://calibreco.com.au/api/generate-artwork?job=" + id + "&token=" + token;
  const payload = args.model === "qwen-edit-2509" ? await qwenEditPayload(args.prompt,args.refs,webhook,args.loras) : await portraitPayload(args.prompt, args.refs, args.strength, args.model, args.wardrobe, webhook, args.loras, args.quality);
  const { error: inserted } = await table().insert({ id, user_id: args.userId, project_id: args.projectId, entry_id: args.entryId, model: args.model, provider_endpoint: endpoint, callback_hash: hash(token), coin_ledger_id: args.coinId });
  if (inserted) throw new Error("Could not create background job.");
  // Once the durable row exists, do not tie submission to the browser AbortSignal.
  // An ambiguous submission must not be retried automatically or refunded until verified.
  try {
    const res = await fetch(url(endpoint) + "/run", { method: "POST", headers: headers(), body: payload, signal: AbortSignal.timeout(30000) });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      if ([400,401,403,404,413,422,429].includes(res.status)) {
        const { data } = await table().select("*").eq("id",id).single();
        if (data) await fail(data as JobRow, "Runpod rejected submission (HTTP " + res.status + ").");
        return json({ id, status: "failed" }, 202);
      }
      throw new Error("Ambiguous submission");
    }
    const job = await res.json() as ProviderJob;
    if (!validProviderId(job.id)) throw new Error("Missing provider job ID");
    const { error } = await table().update({ provider_job_id: job.id, status: "queued", updated_at: new Date().toISOString() }).eq("id",id).in("status",["submitting","unknown"]);
    if (error) throw new Error("Could not record provider ID");
    return json({ id, status: "queued" }, 202);
  } catch {
    await table().update({ status: "unknown", error_message: "Submission confirmation interrupted. Awaiting provider callback; do not retry this job.", updated_at: new Date().toISOString() }).eq("id",id).eq("status","submitting");
    return json({ id, status: "unknown" }, 202);
  }
}

export async function existingImageJob(id: string, userId: string, projectId: string, entryId: string) {
  const { data, error } = await table().select("id,status").eq("id",id).eq("user_id",userId).eq("project_id",projectId).eq("entry_id",entryId).maybeSingle();
  if (error) throw new Error("Could not check job.");
  return data;
}

export async function imageJobCallback(request: Request): Promise<Response> {
  const q = new URL(request.url).searchParams;
  const id = q.get("job"), token = q.get("token");
  if (!id || !/^[0-9a-f-]{36}$/i.test(id) || !token || !/^[0-9a-f]{64}$/.test(token)) return new Response(null,{status:404});
  const { data, error } = await table().select("*").eq("id",id).eq("callback_hash",hash(token)).maybeSingle();
  if (error || !data) return new Response(null,{status:404});
  const row = data as JobRow;
  if (terminal(row.status)) return new Response(null,{status:200});
  try {
    // Never trust callback output: retrieve result from the authenticated Runpod API.
    const body = await request.json() as ProviderJob;
    if (!validProviderId(body.id) || (row.provider_job_id && row.provider_job_id !== body.id)) return new Response(null,{status:400});
    await reconcile(row,body.id);
    return new Response(null,{status:200});
  } catch { return new Response(null,{status:503}); }
}

export async function listImageJobs(userId: string, projectId: string, entryId: string, requestedId?: string): Promise<Response> {
  const base = () => table().select("*").eq("user_id",userId).eq("project_id",projectId).eq("entry_id",entryId);
  const query = async () => {
    const recent = await base().order("created_at",{ascending:false}).limit(20);
    if (recent.error || !requestedId || recent.data?.some(row => row.id === requestedId)) return recent;
    // Activity can link to an older result; exact lookup retains all three scope predicates.
    const requested = await base().eq("id",requestedId).maybeSingle();
    if (requested.error) return { ...recent, data: null, error: requested.error };
    return { ...recent, data: requested.data ? [requested.data, ...(recent.data ?? [])] : recent.data };
  };
  const first = await query();
  if (first.error) return json({ error: "Queue unavailable." },503);
  const rows = (first.data ?? []) as JobRow[];
  await Promise.allSettled(rows.filter(r => !terminal(r.status) && r.provider_job_id).sort((a,b)=>Number(b.id===requestedId)-Number(a.id===requestedId)).slice(0,5).map(r => reconcile(r,r.provider_job_id!)));
  const latest = await query();
  if (latest.error) return json({error:"Queue unavailable."},503);
  const jobs = await Promise.all(((latest.data ?? []) as JobRow[]).map(async r => {
    const signed = r.result_path ? await bucket().createSignedUrl(r.result_path,600) : null;
    return {id:r.id, model:r.model, status:r.status, createdAt:r.created_at, error:r.error_message, imageUrl:signed?.data?.signedUrl ?? null};
  }));
  const tencentJobs = (await listTencentImageJobs(userId, projectId, entryId)).filter((job) => !job.sheet);
  const allJobs = [...jobs, ...tencentJobs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const {activePortraitLibrary}=await import("./portrait-library.server");
  const library=await activePortraitLibrary().catch(()=>[]);
  return json({ jobs: allJobs, qwenReady: Boolean(qwenEditEndpoint()),library:library.filter(x=>x.enabled).map(x=>({id:x.id,strength:x.strength}))});
}

export async function listTencentImageJobs(userId: string, projectId: string, entryId: string) {
  const { listTencentJobs } = await import("./tencent-jobs.server");
  const jobs = await listTencentJobs(userId, projectId, entryId);
  const durable = process.env.CALIBRE_DURABLE_TENCENT === "1";
  const preview = durable ? (await import("./durable-tencent-jobs.server")).durableTencentPreviewUrl : undefined;
  return Promise.all(jobs.map(async job => ({
    ...job, imageUrl: job.status !== "completed" ? null : preview
      ? await preview({id:job.id,userId,projectId,entryId})
      : "/api/generate-artwork?" + new URLSearchParams({ project_id: projectId, entry_id: entryId, result: job.id }),
    authenticatedPreview: !durable,
  })));
}

export async function listProjectImageJobs(userId: string, projectId: string, supabase: SupabaseClient<Database>): Promise<ImageActivity[]> {
  const base = () => table().select("*").eq("user_id", userId).eq("project_id", projectId);
  const active = () => base().in("status", ["submitting", "queued", "running", "unknown"])
    .order("updated_at", { ascending: true }).limit(30);
  const recent = () => base().in("status", ["completed", "failed"]).order("created_at", { ascending: false }).limit(30);
  const [pending, finished] = await Promise.all([active(), recent()]);
  if (pending.error || finished.error) throw new Error("Image activity could not be loaded.");

  const rows = [...pending.data, ...finished.data] as JobRow[];
  if (!rows.length) return [];
  // Recheck entry visibility with the caller's RLS before displaying service-role job records.
  const entries = await supabase.from("lore_entries").select("id,name").eq("project_id", projectId)
    .in("id", [...new Set(rows.map((row) => row.entry_id))]);
  if (entries.error) throw new Error("Image activity could not be loaded.");
  const names = new Map(entries.data.map((entry) => [entry.id, entry.name]));

  const checks = (pending.data as JobRow[]).filter((row) => row.provider_job_id && names.has(row.entry_id)).slice(0, 5);
  if (checks.length) {
    await Promise.allSettled(checks.map((row) => reconcile(row, row.provider_job_id!)));
    const updated = await base().in("id", checks.map((row) => row.id));
    if (updated.error) throw new Error("Image activity could not be refreshed.");
    const updates = new Map((updated.data as JobRow[]).map((row) => [row.id, row]));
    for (const [index, row] of rows.entries()) rows[index] = updates.get(row.id) ?? row;
  }
  return rows.flatMap((row) => {
    const name = names.get(row.entry_id);
    if (name === undefined) return [];
    return [{ id: row.id, entryId: row.entry_id, name, model: row.model, status: row.status,
      createdAt: new Date(row.created_at).getTime(), error: row.error_message }];
  });
}
