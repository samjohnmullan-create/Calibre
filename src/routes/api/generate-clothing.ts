import { imageQuality } from "@/lib/ek/spark-modes";
import { NOT_ENOUGH_COINS, RATE_LIMITED, isHdSize } from "@/lib/ek/coins";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { FIGURE_KEY } from "@/lib/ek/culture";
import { isHumanoid } from "@/lib/ek/archetypes";
import { clothingPrompt, CLOTHING_OCCASIONS, CLOTHING_MATERIALS } from "@/lib/ek/clothing";
import type { Property } from "@/lib/ek/api";
import { cleanWardrobe } from "@/lib/ek/wardrobe";

const schema = z.object({ project_id: z.string().uuid(), entry_id: z.string().uuid(), source: z.string(), occasion: z.string().refine(v => CLOTHING_OCCASIONS.includes(v)), material: z.string().refine(v => CLOTHING_MATERIALS.includes(v)), brief: z.string().max(2000).default(""), design: z.object({ slots: z.record(z.string(), z.string().max(500)), occasion: z.string(), material: z.string(), brief: z.string().max(2000) }).optional(), stream: z.boolean().default(true) });
export const Route = createFileRoute("/api/generate-clothing")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({ request }) => {
    const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
    const { generateClothing, clothingModel } = await import("@/lib/ek/ai/clothing-gateway.server");
    const caller = await clientFromRequest(request);
    if (!caller) return new Response("Please sign in again.", { status: 401 });
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response("Choose an occasion and materials, and keep direction under 2,000 characters.", { status: 400 });
    const { project_id, entry_id, source, occasion, material, brief, stream } = parsed.data;
    const { data: canEdit, error: permissionError } = await caller.supabase.rpc("can_edit_project", { _project: project_id });
    if (permissionError || !canEdit) return new Response("Only world owners and editors can create artwork.", { status: 403 });
    const { data: entry } = await caller.supabase.from("lore_entries").select("name,type,summary,properties,body_text,cover_path").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (!entry) return new Response("Entry not found or access denied.", { status: 403 });
    if (!isHumanoid(entry)) return new Response("Figures and clothing are only for humanoid people. Use Spark artwork for creatures and other kinds of lore.", { status: 400 });
    const properties = Array.isArray(entry.properties) ? entry.properties as unknown as Property[] : [];
    const base = properties.find(p => p.key === FIGURE_KEY)?.value;
    if (!base || base !== source || !base.startsWith(`${project_id}/`)) return new Response("Save a base figure first, then generate clothing for it.", { status: 400 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: blocked, error: accessError } = await supabaseAdmin.from("banner_ai_access").select("reason,status").eq("project_id", project_id).eq("model", clothingModel).maybeSingle();
    if (accessError) return new Response("Spark access could not be checked.", { status: 503 });
    if (blocked) return new Response(blocked.reason, { status: blocked.status });
    const key = process.env["LOVABLE_API_KEY"];
    if (!key) return new Response("Spark is not configured for this app.", { status: 401 });
    const { data: image, error } = await caller.supabase.storage.from("project-files").download(base);
    if (error || !image) return new Response("Your base figure could not be loaded.", { status: 403 });
    const { loadArtworkReferences } = await import("@/lib/ek/ai/artwork-reference.server");
    let references;
    try { references = await loadArtworkReferences(caller.supabase, project_id, entry_id, entry, base); }
    catch (e) { return new Response((e as Error).message, { status: 400 }); }
    const { reserveCoins, refundCoins, userTier, sparkModeOf } = await import("@/lib/ek/ai/coins.server");
    const mode = await sparkModeOf(caller.userId);
    if ((await userTier(caller.userId)) < 2) return new Response("Clothing layers are part of the Master Smith plan. Upgrade on the Coins page.", { status: 403 });
    const coinId = await reserveCoins(caller.userId, "image", mode);
    if (coinId === "limited") return new Response(RATE_LIMITED, { status: 429 });
    if (!coinId) return new Response(NOT_ENOUGH_COINS, { status: 402 });
    const upstream = await generateClothing(key, image, clothingPrompt(entry, occasion, material, brief, parsed.data.design ? cleanWardrobe(parsed.data.design) : undefined), stream, references, imageQuality(mode));
    if (!upstream.ok) {
      await refundCoins(coinId);
      const text = await upstream.text(); let reason = text;
      try { const body = JSON.parse(text); reason = body.message ?? body.error?.message ?? text; } catch { /* plain error */ }
      if ([402, 403].includes(upstream.status)) await supabaseAdmin.from("banner_ai_access").upsert({ project_id, model: clothingModel, status: upstream.status, reason });
      return new Response(reason, { status: upstream.status });
    }
    return new Response(upstream.body, { status: upstream.status, headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json", "Cache-Control": "no-cache, no-transform" } });
  } } },
});