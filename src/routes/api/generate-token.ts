import { NOT_ENOUGH_COINS, RATE_LIMITED, isHdSize } from "@/lib/ek/coins";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { tokenPrompt } from "@/lib/ek/token";
import { builtinStyle, isStyleRules, DEFAULT_STYLE_REF } from "@/lib/ek/map-styles";

const inputSchema = z.object({ project_id: z.string().uuid(), entry_id: z.string().uuid(), brief: z.string().max(2000).default(""), style_ref: z.string().max(80).default(DEFAULT_STYLE_REF), stream: z.boolean().default(true) });
export const Route = createFileRoute("/api/generate-token")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({ request }) => {
    const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
    const { generateToken, tokenModel: bannerModel } = await import("@/lib/ek/ai/banner-gateway.server");
    const caller = await clientFromRequest(request);
    if (!caller) return new Response("Please sign in again.", { status: 401 });
    const parsed = inputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response("Keep the direction under 2,000 characters.", { status: 400 });
    const { project_id, entry_id, brief, stream, style_ref } = parsed.data;
    const { data: canEdit, error: permissionError } = await caller.supabase.rpc("can_edit_project", { _project: project_id });
    if (permissionError || !canEdit) return new Response("Only world editors can generate map tokens.", { status: 403 });
    const { data: entry } = await caller.supabase.from("lore_entries").select("name,type,summary,properties,body_text,cover_path").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (!entry) return new Response("Entry not found or access denied.", { status: 403 });
    let rules = builtinStyle(style_ref)?.rules;
    if (!rules) { const { data: row } = await caller.supabase.from("map_styles").select("rules").eq("project_id", project_id).eq("id", style_ref).maybeSingle(); if (row && isStyleRules(row.rules)) rules = row.rules; }
    if (!rules) return new Response("That map style was not found.", { status: 400 });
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
    const coinId = await reserveCoins(caller.userId, "token", mode);
    if (coinId === "limited") return new Response(RATE_LIMITED, { status: 429 });
    if (!coinId) return new Response(NOT_ENOUGH_COINS, { status: 402 });
    const upstream = await generateToken(key, tokenPrompt(entry, rules, brief), stream, references, mode);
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
