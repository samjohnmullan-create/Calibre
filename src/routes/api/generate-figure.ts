import { imageQuality } from "@/lib/ek/spark-modes";
import { NOT_ENOUGH_COINS, RATE_LIMITED, isHdSize } from "@/lib/ek/coins";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { figurePrompt } from "@/lib/ek/culture";
import { isHumanoid } from "@/lib/ek/archetypes";

const inputSchema = z.object({ project_id: z.string().uuid(), entry_id: z.string().uuid(), brief: z.string().max(2000).default(""), stream: z.boolean().default(true) });
export const Route = createFileRoute("/api/generate-figure")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({ request }) => {
    const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
    const { generateFigure, bannerModel } = await import("@/lib/ek/ai/banner-gateway.server");
    const caller = await clientFromRequest(request);
    if (!caller) return new Response("Please sign in again.", { status: 401 });
    const parsed = inputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response("Keep the direction under 2,000 characters.", { status: 400 });
    const { project_id, entry_id, brief, stream } = parsed.data;
    const { data: canEdit, error: permissionError } = await caller.supabase.rpc("can_edit_project", { _project: project_id });
    if (permissionError || !canEdit) return new Response("Only world owners and editors can create artwork.", { status: 403 });
    const { data: entry } = await caller.supabase.from("lore_entries").select("name,type,summary,properties,body_text,cover_path").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (!entry) return new Response("Entry not found or access denied.", { status: 403 });
    if (!isHumanoid(entry)) return new Response("Figures and clothing are only for humanoid people. Use Spark artwork for creatures and other kinds of lore.", { status: 400 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: blocked } = await supabaseAdmin.from("banner_ai_access").select("reason,status").eq("project_id", project_id).eq("model", bannerModel).maybeSingle();
    if (blocked) return new Response(blocked.reason, { status: blocked.status });
    const key = process.env["LOVABLE_API_KEY"];
    if (!key) return new Response("Spark is not configured for this app.", { status: 401 });
    const { loadArtworkReferences } = await import("@/lib/ek/ai/artwork-reference.server");
    let references;
    try { references = await loadArtworkReferences(caller.supabase, project_id, entry_id, entry); }
    catch (e) { return new Response((e as Error).message, { status: 400 }); }
    const { reserveCoins, refundCoins, sparkModeOf } = await import("@/lib/ek/ai/coins.server");
    const mode = await sparkModeOf(caller.userId);
    const coinId = await reserveCoins(caller.userId, "image", mode);
    if (coinId === "limited") return new Response(RATE_LIMITED, { status: 429 });
    if (!coinId) return new Response(NOT_ENOUGH_COINS, { status: 402 });
    const upstream = await generateFigure(key, figurePrompt(entry, brief), stream, references, imageQuality(mode));
    if (!upstream.ok) {
      await refundCoins(coinId);
      const text = await upstream.text(); let reason = text;
      try { const b = JSON.parse(text); reason = b.message ?? b.error?.message ?? text; } catch { /* plain */ }
      if ([402, 403].includes(upstream.status)) await supabaseAdmin.from("banner_ai_access").upsert({ project_id, model: bannerModel, status: upstream.status, reason });
      return new Response(reason, { status: upstream.status });
    }
    return new Response(upstream.body, { status: upstream.status, headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json", "Cache-Control": "no-cache, no-transform" } });
  } } },
});
