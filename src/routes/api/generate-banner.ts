import { imageQuality } from "@/lib/ek/spark-modes";
import { NOT_ENOUGH_COINS, RATE_LIMITED, isHdSize } from "@/lib/ek/coins";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { BANNER_GROUPS } from "@/lib/ek/banner";
import { bannerPrompt } from "@/lib/ek/banner-ai";

const inputSchema = z.object({ project_id: z.string().uuid(), entry_id: z.string().uuid(), brief: z.string().max(2000).default(""), stream: z.boolean().default(true) });
export const Route = createFileRoute("/api/generate-banner")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({ request }) => {
    const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
    const { generateBanner, bannerModel } = await import("@/lib/ek/ai/banner-gateway.server");
    const caller = await clientFromRequest(request);
    if (!caller) return new Response("Please sign in again.", { status: 401 });
    const parsed = inputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response("Choose a group and a brief under 2,000 characters.", { status: 400 });
    const { project_id, entry_id, brief, stream } = parsed.data;
    const { data: canEdit, error: permissionError } = await caller.supabase.rpc("can_edit_project", { _project: project_id });
    if (permissionError || !canEdit) return new Response("Only world owners and editors can create artwork.", { status: 403 });
    const { data: entry, error } = await caller.supabase.from("lore_entries").select("name,type,summary,properties,body_text,cover_path").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (error || !entry || !BANNER_GROUPS.includes(entry.type)) return new Response("Group not found or access denied.", { status: 403 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: blocked, error: stateError } = await supabaseAdmin.from("banner_ai_access").select("reason,status").eq("project_id", project_id).eq("model", bannerModel).maybeSingle();
    if (stateError) return new Response("Spark's access status could not be checked.", { status: 500 });
    if (blocked) return new Response(blocked.reason, { status: blocked.status });
    const key = process.env["LOVABLE_API_KEY"];
    if (!key) return new Response("Spark is not configured for this app.", { status: 401 });
    async function recordBlock(status: number, reason: string) {
      const { error } = await supabaseAdmin.from("banner_ai_access").upsert({ project_id, model: bannerModel, status, reason });
      if (error) console.error("Could not persist banner AI access status");
    }
    const { loadArtworkReferences } = await import("@/lib/ek/ai/artwork-reference.server");
    let references;
    try { references = await loadArtworkReferences(caller.supabase, project_id, entry_id, entry); }
    catch (e) { return new Response((e as Error).message, { status: 400 }); }
    const { reserveCoins, refundCoins, sparkModeOf } = await import("@/lib/ek/ai/coins.server");
    const mode = await sparkModeOf(caller.userId);
    const coinId = await reserveCoins(caller.userId, "image", mode);
    if (coinId === "limited") return new Response(RATE_LIMITED, { status: 429 });
    if (!coinId) return new Response(NOT_ENOUGH_COINS, { status: 402 });
    const upstream = await generateBanner(key, bannerPrompt(entry, brief), stream, references, imageQuality(mode));
    if (!upstream.ok) {
      await refundCoins(coinId);
      const text = await upstream.text();
      let reason = text;
      try { const body = JSON.parse(text); reason = body.message ?? body.error?.message ?? text; } catch { /* plain-text safe error */ }
      if ([402, 403].includes(upstream.status)) await recordBlock(upstream.status, reason);
      return new Response(reason, { status: upstream.status });
    }
    const headers = { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json", "Cache-Control": "no-cache, no-transform" };
    if (!stream || !upstream.body) return new Response(upstream.body, { status: upstream.status, headers });
    const [clientBody, monitorBody] = upstream.body.tee();
    // Observe terminal access errors without buffering or changing the stream sent to the browser.
    void (async () => {
      const { createParser } = await import("eventsource-parser");
      const writes: Promise<void>[] = [];
      const parser = createParser({ onEvent(event) {
        try {
          const payload = JSON.parse(event.data); const e = payload.error;
          if (event.event !== "error" && payload.type !== "error") return;
          const status = Number(e?.status ?? e?.status_code ?? payload.status);
          const type = e?.type ?? "";
          if (status === 402 || status === 403 || type === "permission_error" || type.includes("provider_access")) writes.push(recordBlock(status === 402 ? 402 : 403, e?.message ?? "Spark banner generation is blocked."));
        } catch { /* non-JSON heartbeats */ }
      } });
      const reader = monitorBody.pipeThrough(new TextDecoderStream()).getReader();
      try { while (true) { const chunk = await reader.read(); if (chunk.done) break; parser.feed(chunk.value); } await Promise.all(writes); }
      catch { /* client handles incomplete streams */ }
      finally { await reader.cancel().catch(() => {}); }
    })();
    return new Response(clientBody, { status: upstream.status, headers });
  } } },
});