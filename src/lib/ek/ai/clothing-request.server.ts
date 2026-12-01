import { imageQuality } from "@/lib/ek/spark-modes";
import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import { z } from "zod";
import { FIGURE_KEY, riverflowCanvasAllowed } from "@/lib/ek/culture";
import { withSpeciesDefaults } from "@/lib/ek/visual-lore";
import { isHumanoid } from "@/lib/ek/archetypes";
import { clothingPrompt, clothingModels, isWardrobeConceptModel, CLOTHING_OCCASIONS, CLOTHING_MATERIALS } from "@/lib/ek/clothing";
import type { Property } from "@/lib/ek/api";
import { garmentReferenceLimit } from "@/lib/ek/garment-references";
import { cleanWardrobe } from "@/lib/ek/wardrobe";

const schema = z.object({ garmentReferenceIds:z.array(z.string().uuid()).max(3).refine(ids=>new Set(ids).size===ids.length).default([]), model: z.enum(clothingModels).default(clothingModels[0]), dimensions: z.object({width:z.number().int(),height:z.number().int()}).refine(d=>riverflowCanvasAllowed(d.width,d.height),"Image must be 256–4096 px and up to 10 MP").optional(), project_id: z.string().uuid(), entry_id: z.string().uuid(), source: z.string(), size: z.enum(["1024x1536","1536x1024","1024x1024"]).default("1024x1536"), occasion: z.string().refine(v => CLOTHING_OCCASIONS.includes(v)), material: z.string().refine(v => CLOTHING_MATERIALS.includes(v)), brief: z.string().max(2000).default(""), design: z.object({ slots: z.record(z.string(), z.string().max(500)), occasion: z.string(), material: z.string(), brief: z.string().max(2000) }).optional(), stream: z.boolean().default(true) });
export async function handleClothingRequest(request: Request): Promise<Response> {

    const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
    const { generateClothing, riverflowClothingModel } = await import("@/lib/ek/ai/clothing-gateway.server");
    const caller = await clientFromRequest(request);
    if (!caller) return new Response("Please sign in again.", { status: 401 });
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response("Choose an occasion and materials, and keep direction under 2,000 characters.", { status: 400 });
    const { project_id, entry_id, source, occasion, material, brief, size, model, dimensions, garmentReferenceIds } = parsed.data;
    if(garmentReferenceIds.length>garmentReferenceLimit(model))return new Response("This model does not support that number of garment references.",{status:400});
    if (model===riverflowClothingModel && !dimensions) return new Response("Riverflow requires exact base figure dimensions (256–4096 px, up to 10 MP).",{status:400});
    const { data: canEdit, error: permissionError } = await caller.supabase.rpc("can_edit_project", { _project: project_id });
    if (permissionError || !canEdit) return new Response("Only world owners and editors can create artwork.", { status: 403 });
    const { data: entry } = await caller.supabase.from("lore_entries").select("name,type,summary,properties,body_text,cover_path").eq("project_id", project_id).eq("id", entry_id).maybeSingle();
    if (!entry) return new Response("Entry not found or access denied.", { status: 403 });
    const {loadVisualSpecies}=await import("@/lib/ek/ai/visual-lore.server");
    let species;
    try {species=await loadVisualSpecies(caller.supabase,project_id,entry);} catch(e){return new Response((e as Error).message,{status:400});}
    if (!isHumanoid(withSpeciesDefaults(entry,species))) return new Response("Figures and clothing are only for humanoid people. Use Spark artwork for creatures and other kinds of lore.", { status: 400 });
    const properties = Array.isArray(entry.properties) ? entry.properties as unknown as Property[] : [];
    const base = properties.find(p => p.key === FIGURE_KEY)?.value;
    if (!base || base !== source || !base.startsWith(`${project_id}/`)) return new Response("Save a base figure first, then generate clothing for it.", { status: 400 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: blocked, error: accessError } = await supabaseAdmin.from("banner_ai_access").select("reason,status").eq("project_id", project_id).eq("model", model).maybeSingle();
    if (accessError) return new Response("Spark access could not be checked.", { status: 503 });
    if (blocked) return new Response(blocked.reason, { status: blocked.status });
    const key = process.env.OPENROUTER_API_KEY;
    if (!key) return new Response("Spark is not configured for this app.", { status: 401 });
    const { data: image, error } = await caller.supabase.storage.from("project-files").download(base);
    if (error || !image) return new Response("Your base figure could not be loaded.", { status: 403 });
    const { checkArtworkReferences, ArtworkProviderError } = await import("@/lib/ek/ai/openrouter-artwork.server");
    const header = new Uint8Array(await image.slice(0,12).arrayBuffer());
    const mime = header[0]===137&&header[1]===80&&header[2]===78&&header[3]===71?"image/png":header[0]===255&&header[1]===216&&header[2]===255?"image/jpeg":String.fromCharCode(...header.slice(0,4))==="RIFF"&&String.fromCharCode(...header.slice(8,12))==="WEBP"?"image/webp":null;
    if(!mime)return new Response("Use a PNG, JPG or WebP base figure.",{status:400});
    const figure=new Blob([image],{type:mime});
    if(model===riverflowClothingModel && figure.size>3_000_000) return new Response("Riverflow needs a base figure under 3 MB. Choose GPT Image for larger files.",{status:400});
    let garmentRefs:import("./artwork-reference.server").LoadedReference[]=[];
    try{garmentRefs=await (await import("./garment-references.server")).loadGarmentReferences(caller.supabase,project_id,garmentReferenceIds,garmentReferenceLimit(model));if(garmentRefs.some(r=>r.path===base))throw new Error("A garment reference cannot be the base figure.");checkArtworkReferences([{path:base,label:"Base figure",image:figure},...garmentRefs]);}catch(e){return new Response((e as Error).message,{status:400});}
    let prompt:string;
    try {prompt=clothingPrompt(entry,occasion,material,brief,parsed.data.design?cleanWardrobe(parsed.data.design):undefined,species,isWardrobeConceptModel(model));} catch(e){return new Response((e as Error).message,{status:400});}
    const { reserveCoins, refundCoins, userTier, sparkModeOf } = await import("@/lib/ek/ai/coins.server");
    const mode = await sparkModeOf(caller.userId);
    if ((await userTier(caller.userId)) < 2) return new Response("Clothing layers are part of the Master Smith plan. Upgrade on the Coins page.", { status: 403 });
    const coinId = await reserveCoins(caller.userId, "image", mode);
    if (coinId === "limited") return new Response(RATE_LIMITED, { status: 429 });
    if (!coinId) return new Response(NOT_ENOUGH_COINS, { status: 402 });
    try {
      return await generateClothing(key,figure,prompt,model===riverflowClothingModel && dimensions ? `${dimensions.width}x${dimensions.height}` : size,request.signal,imageQuality(mode),model,garmentRefs);
    } catch(e) {
      await refundCoins(coinId);
      return new Response(e instanceof ArtworkProviderError?e.message:"Clothing generation did not finish. Try again.",{status:e instanceof ArtworkProviderError?e.status:502});
    }
}
