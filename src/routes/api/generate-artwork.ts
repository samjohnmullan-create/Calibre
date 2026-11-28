import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { artworkPrompt, artworkSpec } from "@/lib/ek/archetypes";

const inputSchema = z.object({ project_id: z.string().uuid(), entry_id: z.string().uuid(), brief: z.string().max(2000).default(""), stream: z.boolean().default(true) });

/** Independent artwork trial. Access, world context and coin accounting stay server-side. */
export const Route = createFileRoute("/api/generate-artwork")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({ request }) => {
    const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
    const caller = await clientFromRequest(request);
    if (!caller) return new Response("Please sign in again.", { status: 401 });
    const parsed = inputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response("Keep the direction under 2,000 characters.", { status: 400 });
    const { project_id, entry_id, brief } = parsed.data;
    const { data: isAdmin, error: roleError } = await caller.supabase.rpc("has_role", { _user_id: caller.userId, _role: "admin" });
    if (roleError || !isAdmin) return new Response("Independent Spark artwork is currently an administrator-only trial.", { status: 403 });
    const { data: canEdit, error: permissionError } = await caller.supabase.rpc("can_edit_project", { _project: project_id });
    if (permissionError || !canEdit) return new Response("Only the world's owner and editors can create artwork.", { status: 403 });
    const { data: entry, error: entryError } = await caller.supabase.from("lore_entries").select("name,type,summary,properties,body_text,cover_path").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (entryError || !entry) return new Response("Entry not found or access denied.", { status: 403 });
    const key = process.env.OPENROUTER_API_KEY;
    if (!key) return new Response("OpenRouter is not configured on the server.", { status: 503 });
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return new Response("Spark coin accounting is not configured on the server.", { status: 503 });
    const spec = artworkSpec(entry);
    const { generateOpenRouterArtwork, checkArtworkReferences, ArtworkProviderError } = await import("@/lib/ek/ai/openrouter-artwork.server");
    const { loadArtworkReferences } = await import("@/lib/ek/ai/artwork-reference.server");
    let references;
    try {
      references = await loadArtworkReferences(caller.supabase, project_id, entry_id, entry);
      checkArtworkReferences(references);
    } catch (e) { return new Response(e instanceof Error ? e.message : "References could not be loaded.", { status: 400 }); }
    const { reserveCoins, refundCoins, sparkModeOf } = await import("@/lib/ek/ai/coins.server");
    let coinId: string | null;
    try {
      const mode = await sparkModeOf(caller.userId);
      coinId = await reserveCoins(caller.userId, spec.transparent ? "image" : "cover", mode);
    } catch { return new Response("Spark coin accounting is unavailable. Check server configuration.", { status: 503 }); }
    if (coinId === "limited") return new Response(RATE_LIMITED, { status: 429 });
    if (!coinId) return new Response(NOT_ENOUGH_COINS, { status: 402 });
    try {
      return await generateOpenRouterArtwork(key, artworkPrompt(entry, brief), spec.size, spec.transparent, references, request.signal);
    } catch (e) {
      await refundCoins(coinId);
      return new Response(e instanceof ArtworkProviderError ? e.message : "Artwork generation did not finish. Please try again later.", { status: e instanceof ArtworkProviderError ? e.status : 502 });
    }
  } } },
});
