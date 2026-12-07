import { createServerFn } from "@tanstack/react-start";
import { effortFor, modelFor } from "@/lib/ek/spark-modes";
import { z } from "zod";
import { completePhysicalPlan } from "@/lib/ek/world-geography";
import {prepareWorldGeology,geologicalPlanningDirection} from "@/lib/ek/world-geology";
import {prepareWorldTerrain,terrainPlanningDirection,reliefDetailModeSchema} from "@/lib/ek/terrain-detail";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { cleanLatitudes, planetPrompt, loreBiome, NATURAL_BIOMES, FANTASY_BIOMES } from "@/lib/ek/climate";
import { biomeRequestPrompt, loreBiomePrompt, requestedBiomesSchema, makeGeographyVariation, geographyVariationPrompt, makeWorldPlan, worldPlanSchema, worldGeographyDraftSchema, coastlineDetailSchema, islandDensitySchema } from "@/lib/ek/world-plan";

export const planWorld = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ projectId: z.string().uuid(), brief: z.string().max(4000), north: z.number(), south: z.number(), spanKm: z.number().nullable(), imageDataUrl: z.string().max(2_500_000).nullable(), requestedBiomes: requestedBiomesSchema, globeTexture: z.boolean().optional(), aspect: z.number().min(.5).max(2).optional(), continentCount: z.number().int().min(1).max(99).default(3), focusEntryId: z.string().uuid().nullable().default(null), coastlineDetail:coastlineDetailSchema.default("exact"), islandDensity:islandDensitySchema.default("lore"), reliefDetail:reliefDetailModeSchema.default("smooth") }).parse(d))
  .handler(async ({ data, context }) => (await import("./coins.server")).charged(context.userId, "write", async (mode) => {
    const { data: project } = await context.supabase.from("projects").select("id, name, description").eq("id", data.projectId).maybeSingle();
    if (!project) return { ok: false as const, error: "Project not found." };
    const { data: lore, error } = await context.supabase.from("lore_entries").select("id, name, type, summary, properties").eq("project_id", data.projectId).in("type", ["world", "continent", "region", "biome", "settlement", "landmark", "kingdom", "territory"]).limit(60);
    if (error) return { ok: false as const, error: "Couldn't read your world lore." };
    let selectedLore = null;
    if (data.focusEntryId) {
      const result = await context.supabase.from("lore_entries").select("id, name, type, summary, properties, body_text").eq("project_id", data.projectId).eq("id", data.focusEntryId).maybeSingle();
      if (result.error || !result.data) return { ok: false as const, error: "The selected lore entry could not be read." };
      selectedLore = result.data;
    }
    // Biomes the author wrote are planned from their own lore, whether or not the catalog knows the kind.
    const { data: biomeLore } = await context.supabase.from("lore_entries").select("id, name, summary, properties").eq("project_id", data.projectId).eq("type", "biome").eq("is_secret", false).limit(12);
    const loreBiomes = (biomeLore ?? []).map(loreBiome);
    const lat = cleanLatitudes({ north: data.north, south: data.south });
    const variation = data.imageDataUrl ? undefined : makeGeographyVariation(data.continentCount);
    const { runStructured, GatewayError } = await import("./seed.server");
    try {
      const draft = await runStructured(data.imageDataUrl ? worldPlanSchema : worldGeographyDraftSchema,
        "Plan coherent fantasy geography BEFORE its map is drawn. All coordinates are normalised 0..1, origin top-left; north is up. " +
        "Earth-like climate, gravity, rotation and seasons unless authored lore says otherwise; these are mean annual estimates, not weather forecasts. " +
        (data.globeTexture ? "Plan a 2:1 equirectangular world from pole to pole. The left and right edges are one meridian; reserve an open-ocean seam where possible for new maps. For original geography put a substantial mainland through interior longitudes and midlatitudes. Distribute terrain anchors across continental interiors. Avoid clusters at the four corners. Leave supplied sketch geography intact. " : "") +
        (data.imageDataUrl ? "" : "Supply landmasses as closed coastline polygons (implicit closing edge), each with 3–24 ordered boundary points, including major islands. Use irregular silhouettes, no self-intersections or overlaps. Keep all land terrain, lakes and river courses inside them except coastal mouths. For a globe keep a matching ocean seam unless lore demands otherwise. ") +
        (data.imageDataUrl ? "" : geologicalPlanningDirection(data.coastlineDetail,data.islandDensity)+" "+terrainPlanningDirection(data.reliefDetail)+" ") +
        "Keep it compact: up to 12 peaks, 6 ridges, 4 plateaus, 6 rivers, 4 lakes, 12 biome polygons. Heights in metres (0..9000), peak r and ridge w as image-height fractions. " +
        "Rivers have source-to-mouth points, flow downhill through valleys, drain lakes toward the sea, and never cross mountain crests. Lakes are polygons. " +
        "Biome polygons must be on land, avoid overlaps, follow latitude, height and rain shadows. Farmland remains fertile; cultivated use is not a desert biome. " +
        "Fantasy zones are separate anomalies ONLY when explicitly requested in biome preferences, the brief or existing lore. Use catalog kind IDs. " +
        "Preserve authored names, traits and geographic constraints; do not rename existing lore or invent political ownership. Proposed names remain drafts. " +
        "If a sketch is attached, keep its coastline, ridges, rivers and stamps in their exact positions; infer heights rather than rearranging it. notes: short climate/watershed rationale and uncertainties. " + biomeRequestPrompt(data.requestedBiomes) + loreBiomePrompt(loreBiomes) + (variation ? geographyVariationPrompt(variation) : ""),
        `${project.name}: ${project.description ?? ""}\n${planetPrompt(lat, data.spanKm, false)}\nBrief: ${data.brief}\nSelected map subject (primary authored constraints; other worlds are not this world): ${JSON.stringify(selectedLore)}\nExisting lore: ${JSON.stringify(lore ?? [])}\nNatural kinds: ${NATURAL_BIOMES.map((b) => b.id).join(", ")}\nFantasy kinds: ${FANTASY_BIOMES.map((b) => b.id).join(", ")}`,
        data.imageDataUrl, modelFor("write", mode), effortFor(mode));
      const plan = makeWorldPlan(draft, lat, data.spanKm, data.requestedBiomes, loreBiomes);
      if (!data.imageDataUrl && !plan.landmasses?.length) throw Error("No valid coastlines planned.");
      const geology = variation ? prepareWorldGeology(plan,{seed:variation.layoutSeed,coastlineDetail:data.coastlineDetail,islandDensity:data.islandDensity}) : plan;
      const aspect=data.globeTexture?2:data.aspect??1.5;
      const terrain=variation?prepareWorldTerrain(geology,data.reliefDetail,variation.layoutSeed,aspect,!!data.globeTexture):geology;
      const physical = data.imageDataUrl ? plan : completePhysicalPlan(terrain,aspect,!!data.globeTexture);
      return { ok: true as const, plan: { ...physical, ...(variation ? { geographyVariation: variation } : {}) } };
    } catch (e) {
      return { ok: false as const, error: e instanceof GatewayError ? e.message : e instanceof Error&&e.message.startsWith("Spark proposed") ? e.message : "Spark couldn't plan the world." };
    }
  }));