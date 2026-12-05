import { imageQuality } from "@/lib/ek/spark-modes";
import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { BANNER_GROUPS } from "@/lib/ek/banner";
import { bannerPrompt } from "@/lib/ek/banner-ai";

const inputSchema = z.object({ project_id: z.string().uuid(), entry_id: z.string().uuid(), brief: z.string().max(2000).default(""), stream: z.boolean().default(true) });
export const Route = createFileRoute("/api/generate-banner")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({request}) => {
    const {clientFromRequest}=await import("@/lib/ek/ai/user-client.server");
    const caller=await clientFromRequest(request);
    if(!caller)return new Response("Please sign in again.",{status:401});
    const parsed=inputSchema.safeParse(await request.json().catch(()=>null));
    if(!parsed.success)return new Response("Choose a group and a brief under 2,000 characters.",{status:400});
    const {project_id,entry_id,brief}=parsed.data;
    const allowed=await caller.supabase.rpc("can_edit_project",{_project:project_id});
    if(allowed.error||!allowed.data)return new Response("Only world editors can create banners.",{status:403});
    const {data:entry,error}=await caller.supabase.from("lore_entries").select("name,type,summary,properties,body_text,cover_path").eq("project_id",project_id).eq("id",entry_id).maybeSingle();
    if(error||!entry||!BANNER_GROUPS.includes(entry.type))return new Response("Group not found or access denied.",{status:403});
    const key=process.env.OPENROUTER_API_KEY?.trim();
    if(!key)return new Response("OpenRouter banner generation is not configured. No coins charged.",{status:503});
    const {loadArtworkReferences}=await import("@/lib/ek/ai/artwork-reference.server");
    const {generateOpenRouterArtwork,checkArtworkReferences,ArtworkProviderError}=await import("@/lib/ek/ai/openrouter-artwork.server");
    let references;
    try{
      references=await loadArtworkReferences(caller.supabase,project_id,entry_id,entry,undefined,{limit:4});
      checkArtworkReferences(references);
    }catch(e){return new Response(e instanceof Error?e.message:"Banner references could not be loaded.",{status:400});}
    const prompt=bannerPrompt(entry,brief);
    const {reserveCoins,refundCoins,sparkModeOf}=await import("@/lib/ek/ai/coins.server");
    let coinId:string|null|"limited",mode:Awaited<ReturnType<typeof sparkModeOf>>;
    try{mode=await sparkModeOf(caller.userId);coinId=await reserveCoins(caller.userId,"image",mode);}
    catch{return new Response("Spark coin accounting is unavailable.",{status:503});}
    if(coinId==="limited")return new Response(RATE_LIMITED,{status:429});
    if(!coinId)return new Response(NOT_ENOUGH_COINS,{status:402});
    // Generate an opaque square for the existing uniformBanner client crop.
    // The shared OpenRouter adapter validates bytes before returning a terminal SSE event.
    // No second request on a missing stream, timeout or provider refusal.
    try{
      return await generateOpenRouterArtwork(key,prompt,"1024x1024",false,references,request.signal,undefined,{legacyModel:mode==="thinking"?"openai/gpt-image-2.6-sunburst":"openai/gpt-image-2.6-flare",quality:imageQuality(mode)});
    }catch(e){
      const refunded=await refundCoins(coinId).catch(()=>false);
      const message=e instanceof ArtworkProviderError?e.message:"Banner generation did not finish.";
      return new Response(message+(refunded?"":" Coin refund could not be confirmed; check your wallet before retrying."),{status:e instanceof ArtworkProviderError?e.status:502});
    }
  } } },
});
