import {FIGURE_BACKDROPS} from "@/lib/ek/figure-backdrop";
import {TENCENT_IMAGE_MODEL} from "@/lib/ek/ai/cloud-artwork-models";
import { imageQuality } from "@/lib/ek/spark-modes";
import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import { z } from "zod";
import { figurePrompt, FIGURE_MODES, FIGURE_MODELS, FIGURE_RESOLUTIONS } from "@/lib/ek/culture";
import { withSpeciesDefaults } from "@/lib/ek/visual-lore";
import { isHumanoid } from "@/lib/ek/archetypes";

const inputSchema = z.object({ project_id: z.string().uuid(), entry_id: z.string().uuid(), brief: z.string().max(2000).default(""), stream: z.boolean().default(true), creation_mode: z.enum(FIGURE_MODES).optional(), model: z.enum(FIGURE_MODELS).default(FIGURE_MODELS[0]), resolution:z.enum(FIGURE_RESOLUTIONS).default("standard"), backdrop:z.enum(FIGURE_BACKDROPS).default("magenta"), reference_paths: z.array(z.string().max(1000)).max(4).optional(), custom: z.object({species:z.string().max(160).optional(), sex:z.string().max(160).optional(), age:z.string().max(160).optional(), height:z.string().max(160).optional(), build:z.string().max(160).optional(), skin:z.string().max(160).optional(), hair:z.string().max(160).optional(), features:z.string().max(160).optional(), style:z.string().max(160).optional()}).optional() });
export async function handleFigureRequest(request: Request): Promise<Response> {
  let stage = "configuration";
  try {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_PUBLISHABLE_KEY) return new Response("Figure authentication is not configured on the server.", {status:503});
    stage = "authentication";
    const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
    const { generateBaseFigure } = await import("@/lib/ek/ai/figure-gateway.server");
    const { checkArtworkReferences, ArtworkProviderError } = await import("@/lib/ek/ai/openrouter-artwork.server");
    const caller = await clientFromRequest(request);
    if (!caller) return new Response("Please sign in again.", { status: 401 });
    stage = "input";
    const parsed = inputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response("Keep the direction under 2,000 characters.", { status: 400 });
    const { project_id, entry_id, brief, creation_mode, model, resolution, backdrop, reference_paths, custom } = parsed.data;
    if(model!==FIGURE_MODELS[1] && resolution!=="standard") return new Response("High and Ultra resolution require Riverflow; Tencent uses the standard wardrobe canvas.",{status:400});
    stage = "project access";
    const { data: canEdit, error: permissionError } = await caller.supabase.rpc("can_edit_project", { _project: project_id });
    if (permissionError || !canEdit) return new Response("Only world owners and editors can create artwork.", { status: 403 });
    stage = "lore lookup";
    const { data: entry, error: entryError } = await caller.supabase.from("lore_entries").select("name,type,summary,properties,body_text,cover_path").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (entryError || !entry) return new Response("Entry not found or access denied.", { status: 403 });
    const {loadVisualSpecies}=await import("@/lib/ek/ai/visual-lore.server");
    let species;
    try {species=await loadVisualSpecies(caller.supabase,project_id,entry);} catch(e){return new Response((e as Error).message,{status:400});}
    if (!isHumanoid(withSpeciesDefaults(entry,species))) return new Response("Figures and clothing are only for humanoid people. Use Spark artwork for creatures and other kinds of lore.", { status: 400 });
    stage = "configuration";
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return new Response("Spark coin accounting is not configured on the server.", {status:503});
    const key = process.env.OPENROUTER_API_KEY;
    if (!key) return new Response("OpenRouter is not configured for this app.", { status: 503 });
    stage = "model access";
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: blocked, error: accessError } = await supabaseAdmin.from("banner_ai_access").select("reason,status").eq("project_id", project_id).eq("model", model).maybeSingle();
    if (accessError) return new Response("Spark access could not be checked.", {status:503});
    if (blocked) return new Response(blocked.reason, { status: blocked.status });
    stage = "references";
    const { loadArtworkReferences, appendSpeciesReferences } = await import("@/lib/ek/ai/artwork-reference.server");
    let references: Awaited<ReturnType<typeof loadArtworkReferences>> = [];
    try {
      if (!creation_mode || creation_mode === "references") references = await loadArtworkReferences(caller.supabase, project_id, entry_id, entry, undefined, {limit:4,preferIdentity:true,paths:reference_paths});
      if(species&&(!creation_mode||creation_mode==="references")&&reference_paths===undefined)references=await appendSpeciesReferences(caller.supabase,project_id,entry,species,references,4,model===FIGURE_MODELS[1]?3_000_000:12*1024*1024);
      if (creation_mode === "references" && !references.length) throw new Error("Choose at least one saved reference image, or use From lore.");
      if (creation_mode === "custom" && !Object.values(custom ?? {}).some(value => value.trim()) && !brief.trim()) throw new Error("Enter at least one physical trait or extra direction.");
      checkArtworkReferences(references);
      if (model === FIGURE_MODELS[1] && references.reduce((sum,ref)=>sum+ref.image.size,0)>3_000_000) throw new Error("Riverflow references must total under 3 MB. Choose GPT Image or fewer references.");
    }
    catch (e) { return new Response((e as Error).message, { status: 400 }); }
    stage = "coin accounting";
    const { reserveCoins, refundCoins, sparkModeOf } = await import("@/lib/ek/ai/coins.server");
    let prompt:string;
    try {prompt=figurePrompt(entry, brief, {mode:creation_mode, custom, species,backdrop:model===TENCENT_IMAGE_MODEL?backdrop:undefined});} catch(e){return new Response((e as Error).message,{status:400});}
    const mode = await sparkModeOf(caller.userId);
    const coinId = await reserveCoins(caller.userId, "image", mode);
    if (coinId === "limited") return new Response(RATE_LIMITED, { status: 429 });
    if (!coinId) return new Response(NOT_ENOUGH_COINS, { status: 402 });
    try {
      return await generateBaseFigure(key, prompt, references, request.signal, imageQuality(mode), model, resolution,backdrop);
    } catch(e) {
      await refundCoins(coinId).catch(() => console.error("[Spark figure] coin refund failed"));
      console.error("[Spark figure] provider request failed", e instanceof ArtworkProviderError ? e.status : "unexpected");
      return new Response(e instanceof ArtworkProviderError ? e.message : "Figure generation did not finish. Try again.", {status:e instanceof ArtworkProviderError ? e.status : 502});
    }
  } catch (error) {
    // Do not return stack traces, upstream HTML, credentials, or lore to the browser.
    console.error("[Spark figure] failed at", stage, error instanceof Error ? error.name : "unknown");
    return new Response(`Figure generation could not complete (${stage}). Please try again or contact support.`, {status:503, headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store","X-Image-Replay":"disabled"}});
  }
}
