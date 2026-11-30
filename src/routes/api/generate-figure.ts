import { imageQuality } from "@/lib/ek/spark-modes";
import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { figurePrompt, FIGURE_MODES, FIGURE_MODELS } from "@/lib/ek/culture";
import { isHumanoid } from "@/lib/ek/archetypes";

const inputSchema = z.object({ project_id: z.string().uuid(), entry_id: z.string().uuid(), brief: z.string().max(2000).default(""), stream: z.boolean().default(true), creation_mode: z.enum(FIGURE_MODES).optional(), model: z.enum(FIGURE_MODELS).default(FIGURE_MODELS[0]), reference_paths: z.array(z.string().max(1000)).max(4).optional(), custom: z.object({species:z.string().max(160).optional(), age:z.string().max(160).optional(), height:z.string().max(160).optional(), build:z.string().max(160).optional(), skin:z.string().max(160).optional(), hair:z.string().max(160).optional(), features:z.string().max(160).optional(), style:z.string().max(160).optional()}).optional() });
export const Route = createFileRoute("/api/generate-figure")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({ request }) => {
    const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
    const { generateBaseFigure } = await import("@/lib/ek/ai/figure-gateway.server");
    const { checkArtworkReferences, ArtworkProviderError } = await import("@/lib/ek/ai/openrouter-artwork.server");
    const caller = await clientFromRequest(request);
    if (!caller) return new Response("Please sign in again.", { status: 401 });
    const parsed = inputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response("Keep the direction under 2,000 characters.", { status: 400 });
    const { project_id, entry_id, brief, creation_mode, model, reference_paths, custom } = parsed.data;
    const { data: canEdit, error: permissionError } = await caller.supabase.rpc("can_edit_project", { _project: project_id });
    if (permissionError || !canEdit) return new Response("Only world owners and editors can create artwork.", { status: 403 });
    const { data: entry } = await caller.supabase.from("lore_entries").select("name,type,summary,properties,body_text,cover_path").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (!entry) return new Response("Entry not found or access denied.", { status: 403 });
    if (!isHumanoid(entry)) return new Response("Figures and clothing are only for humanoid people. Use Spark artwork for creatures and other kinds of lore.", { status: 400 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: blocked, error: accessError } = await supabaseAdmin.from("banner_ai_access").select("reason,status").eq("project_id", project_id).eq("model", model).maybeSingle();
    if (accessError) return new Response("Spark access could not be checked.", {status:503});
    if (blocked) return new Response(blocked.reason, { status: blocked.status });
    const key = process.env.OPENROUTER_API_KEY;
    if (!key) return new Response("OpenRouter is not configured for this app.", { status: 503 });
    const { loadArtworkReferences } = await import("@/lib/ek/ai/artwork-reference.server");
    let references: Awaited<ReturnType<typeof loadArtworkReferences>> = [];
    try {
      if (!creation_mode || creation_mode === "references") references = await loadArtworkReferences(caller.supabase, project_id, entry_id, entry, undefined, {limit:4,preferIdentity:true,paths:reference_paths});
      if (creation_mode === "references" && !references.length) throw new Error("Choose at least one saved reference image, or use From lore.");
      if (creation_mode === "custom" && !Object.values(custom ?? {}).some(value => value.trim()) && !brief.trim()) throw new Error("Enter at least one physical trait or extra direction.");
      checkArtworkReferences(references);
      if (model === FIGURE_MODELS[1] && references.reduce((sum,ref)=>sum+ref.image.size,0)>3_000_000) throw new Error("Riverflow references must total under 3 MB. Choose GPT Image or fewer references.");
    }
    catch (e) { return new Response((e as Error).message, { status: 400 }); }
    const { reserveCoins, refundCoins, sparkModeOf } = await import("@/lib/ek/ai/coins.server");
    const mode = await sparkModeOf(caller.userId);
    const coinId = await reserveCoins(caller.userId, "image", mode);
    if (coinId === "limited") return new Response(RATE_LIMITED, { status: 429 });
    if (!coinId) return new Response(NOT_ENOUGH_COINS, { status: 402 });
    try {
      return await generateBaseFigure(key, figurePrompt(entry, brief, {mode:creation_mode, custom}), references, request.signal, imageQuality(mode), model);
    } catch(e) {
      await refundCoins(coinId);
      return new Response(e instanceof ArtworkProviderError ? e.message : "Figure generation did not finish. Try again.", {status:e instanceof ArtworkProviderError ? e.status : 502});
    }
  } } },
});
