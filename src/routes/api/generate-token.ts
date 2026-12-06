import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { imageQuality } from "@/lib/ek/spark-modes";
import { TOKEN_ENGINES,tokenEngineSettings,tokenPath, tokenPrompt } from "@/lib/ek/token";
import { builtinStyle, isStyleRules, DEFAULT_STYLE_REF } from "@/lib/ek/map-styles";

const inputSchema = z.object({ project_id: z.string().uuid(), entry_id: z.string().uuid(), brief: z.string().max(2000).default(""), style_ref: z.string().max(80).default(DEFAULT_STYLE_REF), use_references: z.boolean().default(true), engine:z.enum(TOKEN_ENGINES).default("auto") });
export const Route = createFileRoute("/api/generate-token")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({ request }) => {
    const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
    const caller = await clientFromRequest(request);
    if (!caller) return new Response("Please sign in again.", { status: 401 });
    const parsed = inputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response("Choose a supported token engine and keep the direction under 2,000 characters.", { status: 400 });
    const { project_id, entry_id, brief, style_ref, use_references,engine } = parsed.data;
    const settings=tokenEngineSettings(engine);
    const { data: canEdit, error: permissionError } = await caller.supabase.rpc("can_edit_project", { _project: project_id });
    if (permissionError || !canEdit) return new Response("Only world editors can generate tokens.", { status: 403 });
    const { data: entry } = await caller.supabase.from("lore_entries").select("name,type,summary,properties,body_text,cover_path").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (!entry) return new Response("Entry not found or access denied.", { status: 403 });
    let rules = builtinStyle(style_ref)?.rules;
    if (!rules) { const { data: row } = await caller.supabase.from("map_styles").select("rules").eq("project_id", project_id).eq("id", style_ref).maybeSingle(); if (row && isStyleRules(row.rules)) rules = row.rules; }
    if (!rules) return new Response("That token art style was not found.", { status: 400 });
    const key = process.env.OPENROUTER_API_KEY;
    if (!key) return new Response("Spark token generation is not configured on this server.", { status: 503 });
    const { loadArtworkReferences } = await import("@/lib/ek/ai/artwork-reference.server");
    let references;
    try { references = use_references ? await loadArtworkReferences(caller.supabase, project_id, entry_id, entry, tokenPath(entry.properties), { limit: 4,preferIdentity:["character","ruler"].includes(entry.type) }) : []; }
    catch (e) { return new Response((e as Error).message, { status: 400 }); }
    const { reserveCoins, refundCoins, sparkModeOf } = await import("@/lib/ek/ai/coins.server");
    const { ArtworkProviderError, generateOpenRouterArtwork } = await import("@/lib/ek/ai/openrouter-artwork.server");
    let coinId: string | null | "limited";
    let mode: Awaited<ReturnType<typeof sparkModeOf>>;
    try {
      mode = await sparkModeOf(caller.userId);
      coinId = await reserveCoins(caller.userId, "token", mode);
    } catch {
      return new Response("Spark coin accounting is unavailable.", { status: 503 });
    }
    if (coinId === "limited") return new Response(RATE_LIMITED, { status: 429 });
    if (!coinId) return new Response(NOT_ENOUGH_COINS, { status: 402 });
    try {
      return await generateOpenRouterArtwork(key, tokenPrompt(entry, rules, brief,engine), "1024x1024", settings.transparent,
        references, request.signal, settings.model, {
          legacyModel: mode === "thinking" ? "openai/gpt-image-2.6-sunburst" : "openai/gpt-image-2.6-flare",
          quality: imageQuality(mode), requirePngAlpha: settings.transparent,
          ...(settings.model?{cloudResolution:settings.resolution,tencent:{aspectRatio:"1:1" as const}}:{}),
        });
    } catch (error) {
      await refundCoins(coinId);
      return new Response(error instanceof ArtworkProviderError ? error.message : "Spark could not create this token.",
        { status: error instanceof ArtworkProviderError ? error.status : 502 });
    }
  } } },
});
