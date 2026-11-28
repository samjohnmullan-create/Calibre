import { imageQuality } from "@/lib/ek/spark-modes";
import { NOT_ENOUGH_COINS, RATE_LIMITED, isHdSize } from "@/lib/ek/coins";
import { createFileRoute } from "@tanstack/react-router";
import { builtinStyle, isStyleRules, rulesToPrompt, type StyleRules } from "@/lib/ek/map-styles";
import { cleanLatitudes, planetPrompt } from "@/lib/ek/climate";
import { SKETCH_LEGEND } from "@/lib/ek/sketch-legend";
import { planSettlement, settlementPrompt } from "@/lib/ek/settlement";
import { biomeRequestPrompt, geographyVariationPrompt, worldPlanInputSchema } from "@/lib/ek/world-plan";

const SIZES = new Set(["1536x1024", "1024x1024", "1024x1536", "3072x2048", "2048x2048", "2048x3072"]);
const MAX_IMAGE = 20 * 1024 * 1024;

export const Route = createFileRoute("/api/generate-map")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { clientFromRequest } = await import("@/lib/ek/ai/user-client.server");
        const { generateImage, editImage } = await import("@/lib/ek/ai/image-gateway.server");
        const caller = await clientFromRequest(request);
        if (!caller) return new Response("Please sign in again.", { status: 401 });
        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) return new Response("AI is not configured for this app.", { status: 500 });

        const form = await request.formData();
        const str = (k: string) => { const v = form.get(k); return typeof v === "string" ? v.slice(0, 2000) : ""; };
        const kind = str("kind"), projectId = str("project_id"), styleRef = str("style_ref"), size = str("size");
        const stream = str("stream") !== "false";
        if (!["world", "sketch", "region", "settlement"].includes(kind) || !SIZES.has(size)) return new Response("Invalid request.", { status: 400 });

        const { supabase } = caller;
        const { data: project } = await supabase.from("projects").select("id, name, description").eq("id", projectId).maybeSingle();
        if (!project) return new Response("Project not found.", { status: 403 });

        let rules: StyleRules | null = builtinStyle(styleRef)?.rules ?? null;
        if (!rules && styleRef) {
          const { data: s } = await supabase.from("map_styles").select("rules").eq("id", styleRef).eq("project_id", projectId).maybeSingle();
          if (s && isStyleRules(s.rules)) rules = s.rules;
        }
        if (!rules) return new Response("Choose a style.", { status: 400 });

        const brief = str("brief"), placeName = str("place_name"), placeSummary = str("place_summary"), context = str("context");
        const parts = [
          `You are a fantasy cartographer for the world-building project "${project.name}"${project.description ? ` (${project.description})` : ""}.`,
          rulesToPrompt(rules),
        ];
        const latN = Number(str("lat_north")), latS = Number(str("lat_south")), span = Number(str("span_km"));
        const planet = str("lat_north") && Number.isFinite(latN) && Number.isFinite(latS)
          ? planetPrompt(cleanLatitudes({ north: latN, south: latS }), Number.isFinite(span) && span > 0 ? span : null, styleRef === "builtin:satellite" || /satellite|orbital/i.test(rules.terrain + rules.view)) : "";
        if (planet && (kind === "world" || kind === "sketch")) parts.push(planet);
        if ((kind === "world" || kind === "sketch") && form.get("world_plan")) {
          const raw = form.get("world_plan");
          if (typeof raw !== "string" || raw.length > 100_000) return new Response("Invalid world plan.", { status: 400 });
          try {
            const plan = worldPlanInputSchema.parse(JSON.parse(raw));
            parts.push(biomeRequestPrompt(plan.requestedBiomes ?? []));
            if (kind === "world" && plan.geographyVariation) parts.push(geographyVariationPrompt(plan.geographyVariation));
            parts.push("WORLD DATA BRIEF — draw coastlines around these proposed land anchors. Follow the exact normalised coordinates (0..1, origin top-left), heights, river courses and biome zones below. Do not print coordinates, names, grid lines or data on the image. Natural zones follow climate; fantasy zones are distinct authored anomalies. A zone whose kind begins with 'lore:' is one of the author's own biomes: paint it as its customBiomes entry describes (look), tinted toward its colour, so it reads as its own distinct land. Preserve the sketch when supplied. Rivers flow source to mouth downhill; snow follows altitude and latitude. Data is an intended plan, not a label overlay.", JSON.stringify(plan));
          } catch { return new Response("Invalid world plan.", { status: 400 }); }
        }
        let image: File | null = null;
        if (kind === "world") {
          parts.push(`Create a top-level world map. ${brief}`, context && `Known world lore: ${context}`,
            "Fill the whole canvas edge to edge with geography, not a decorative frame. Do not shrink continents into equal framed slots. On a whole-world map, retain both polar regions at the top and bottom; polar coastlines and ice may meet the frame naturally. Ocean gaps must be uneven, not identical gutters.");
        } else if (kind === "sketch") {
          const f = form.get("image");
          if (!(f instanceof File) || f.size > MAX_IMAGE || !f.type.startsWith("image/")) return new Response("A sketch is required.", { status: 400 });
          image = f;
          parts.push(
            "The input image is the creator's rough blockout sketch. Render it as a finished, fully painted map in the style above.",
            SKETCH_LEGEND,
            "MUST follow the sketch exactly: every coastline, island, river course and mountain ridge stays in the same position and shape; every stamp becomes a fitting feature at that exact spot. Do not add major landmasses or move anything; only add fine detail and texture. Do not draw the sketch symbols or flat colours themselves.",
            str("sketch_summary") && `Sketch contains: ${str("sketch_summary")}.`, brief && `Creator's brief: ${brief}`, context && `Known world lore: ${context}`,
          );
        } else {
          const f = form.get("image");
          if (!(f instanceof File) || f.size > MAX_IMAGE || !f.type.startsWith("image/")) return new Response("A region image is required.", { status: 400 });
          image = f;
          parts.push(
            `The input image is a cropped region of the parent map${placeName ? ` showing ${placeName}` : ""}. Redraw it as a far more detailed close-up map of the SAME area.`,
            "MUST keep every coastline, lake, river course, mountain range and forest edge in exactly the same position and shape as the input; you may only ADD finer detail (smaller streams, hills, groves, fields, paths) between them. Do not move, add or remove major features.",
            "Any coloured dots or lines in the input are placement guides for existing places — keep a fitting feature at those exact spots but do not draw the guide marks themselves.",
            placeSummary && `About this place: ${placeSummary}`, context && `Nearby lore: ${context}`, brief && `Creator's brief: ${brief}`,
          );
          if (kind === "settlement") {
            const pop = Number(str("population"));
            if (!Number.isFinite(pop) || pop <= 0) return new Response("A population is required for settlement maps.", { status: 400 });
            parts.push(settlementPrompt(planSettlement({ population: pop, terrain: str("terrain"), type: str("settlement_type") })),
              "For a settlement, the existing geography in the input stays; the settlement is built into it at the centre.");
          }
        }
        const prompt = parts.filter(Boolean).join("\n\n");
        const { reserveCoins, refundCoins, userTier, sparkModeOf } = await import("@/lib/ek/ai/coins.server");
        const mode = await sparkModeOf(caller.userId);
        const tier = await userTier(caller.userId);
        if (kind !== "world" && kind !== "sketch" && tier < 2) return new Response("Detailed child maps are part of the Master Smith plan. Upgrade on the Coins page.", { status: 403 });
        if (isHdSize(size) && tier < 1) return new Response("High-res maps are part of the Smith plan. Upgrade on the Coins page.", { status: 403 });
        const coinId = await reserveCoins(caller.userId, isHdSize(size) ? "map_hd" : "map", mode);
        if (coinId === "limited") return new Response(RATE_LIMITED, { status: 429 });
        if (!coinId) return new Response(NOT_ENOUGH_COINS, { status: 402 });
        const upstream = image ? await editImage(apiKey, prompt, image, size, stream, imageQuality(mode)) : await generateImage(apiKey, prompt, size, stream, imageQuality(mode));
        if (!upstream.ok) {
          await refundCoins(coinId);
          const msg = upstream.status === 402 ? "Spark is temporarily unavailable. Please try again later."
            : upstream.status === 429 ? "The AI is busy right now. Wait a moment and try again."
            : upstream.status === 403 ? "AI access is blocked for this workspace." : "The map could not be generated.";
          console.error("generate-map upstream", upstream.status, await upstream.text().catch(() => ""));
          return new Response(msg, { status: upstream.status });
        }
        return new Response(upstream.body, { status: upstream.status, headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json", "Cache-Control": "no-cache" } });
      },
    },
  },
});
