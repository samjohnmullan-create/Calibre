import { imageQuality } from "@/lib/ek/spark-modes";
import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { artworkPrompt, artworkSpec } from "@/lib/ek/archetypes";
import { coverModel } from "@/lib/ek/artwork-generation";

const inputSchema = z.object({ project_id: z.string().uuid(), entry_id: z.string().uuid(), brief: z.string().max(2000).default(""), stream: z.boolean().default(true) });

/** Spark lore artwork. The prompt, size and background are derived server-side from the canonical entry, so a dragon is always painted as a creature. */
export const Route = createFileRoute("/api/generate-artwork")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({ request }) => {
    const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
    const { generateArtwork } = await import("@/lib/ek/ai/banner-gateway.server");
    const caller = await clientFromRequest(request);
    if (!caller) return new Response("Please sign in again.", { status: 401 });
    const parsed = inputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response("Keep the direction under 2,000 characters.", { status: 400 });
    const { project_id, entry_id, brief, stream } = parsed.data;
    const { data: canEdit, error: permissionError } = await caller.supabase.rpc("can_edit_project", { _project: project_id });
    if (permissionError || !canEdit) return new Response("Only the world's owner and editors can create artwork.", { status: 403 });
    const { data: entry } = await caller.supabase.from("lore_entries").select("name,type,summary,properties,body_text,cover_path").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (!entry) return new Response("Entry not found or access denied.", { status: 403 });
    const spec = artworkSpec(entry);
    const model = coverModel(spec.transparent);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: blocked } = await supabaseAdmin.from("banner_ai_access").select("reason,status").eq("project_id", project_id).eq("model", model).maybeSingle();
    if (blocked) return new Response(blocked.reason, { status: blocked.status });
    const key = process.env["LOVABLE_API_KEY"];
    if (!key) return new Response("Spark is not configured for this app.", { status: 401 });
    const { loadArtworkReferences } = await import("@/lib/ek/ai/artwork-reference.server");
    let references;
    try { references = await loadArtworkReferences(caller.supabase, project_id, entry_id, entry); }
    catch (e) { return new Response((e as Error).message, { status: 400 }); }
    if (!spec.transparent && references.length > 10) return new Response("Seedream supports up to 10 artwork references per entry.", { status: 400 });
    const { reserveCoins, refundCoins, sparkModeOf } = await import("@/lib/ek/ai/coins.server");
    const mode = await sparkModeOf(caller.userId);
    // Opaque covers keep Seedream in both modes; transparent artwork follows the mode's quality.
    const coinId = await reserveCoins(caller.userId, spec.transparent ? "image" : "cover", mode);
    if (coinId === "limited") return new Response(RATE_LIMITED, { status: 429 });
    if (!coinId) return new Response(NOT_ENOUGH_COINS, { status: 402 });
    const { generateCover, coverStream } = await import("@/lib/ek/ai/seedream.server");
    let upstream: Response;
    try {
      upstream = spec.transparent
        ? await generateArtwork(key, artworkPrompt(entry, brief), spec.size, true, stream, references, imageQuality(mode))
        : await generateCover(key, artworkPrompt(entry, brief), spec.size, references);
    } catch (e) { await refundCoins(coinId); return new Response((e as Error).message, { status: 502 }); }
    if (!upstream.ok) {
      await refundCoins(coinId);
      const text = await upstream.text(); let reason = text;
      try { const b = JSON.parse(text); reason = b.message ?? b.error?.message ?? text; } catch { /* plain */ }
      if ([402, 403].includes(upstream.status)) await supabaseAdmin.from("banner_ai_access").upsert({ project_id, model, status: upstream.status, reason });
      return new Response(reason, { status: upstream.status });
    }
    if (!spec.transparent) {
      if (!upstream.body) { await refundCoins(coinId); return new Response("Spark returned no artwork stream.", { status: 502 }); }
      return coverStream(upstream, () => refundCoins(coinId));
    }
    return new Response(upstream.body, { status: upstream.status, headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json", "Cache-Control": "no-cache, no-transform" } });
  } } },
});
