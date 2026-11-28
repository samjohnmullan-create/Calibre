import { createServerFn } from "@tanstack/react-start";
import { effortFor, modelFor } from "@/lib/ek/spark-modes";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const P = z.object({ x: z.number(), y: z.number() });
const schema = z.object({
  lowlandM: z.number(),
  peaks: z.array(z.object({ x: z.number(), y: z.number(), m: z.number(), r: z.number(), name: z.string() })),
  ridges: z.array(z.object({ pts: z.array(P), m: z.number(), w: z.number() })),
  plateaus: z.array(z.object({ pts: z.array(P), m: z.number() })),
  notes: z.string(),
});

/** Spark reads the map artwork and proposes elevation anchors. Draft only: the client previews and saves it. */
export const analyzeElevation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { mapId: string; imageDataUrl: string }) => {
    if (!d.imageDataUrl?.startsWith("data:image/") || d.imageDataUrl.length > 2_500_000) throw new Error("Bad image");
    return d;
  })
  .handler(async ({ data, context }) => (await import("./coins.server")).charged(context.userId, "text", async (mode) => {
    const { data: map } = await context.supabase.from("maps").select("id, name, description, project_id, span_km, lore_entry_id").eq("id", data.mapId).single();
    if (!map) return { ok: false as const, error: "Map not found." };
    const { data: lore } = await context.supabase.from("lore_entries").select("name, type, summary").eq("project_id", map.project_id).in("type", ["region", "landmark", "biome"]).limit(40);
    const text = [
      `Map: ${map.name}${map.description ? ` — ${map.description}` : ""}`,
      map.span_km ? `The image is ${map.span_km} km wide.` : "Real-world width unknown; assume a continent-scale map.",
      lore?.length ? `Known geography lore (use names/heights it implies):\n${lore.map((e) => `- ${e.name} (${e.type}): ${(e.summary ?? "").slice(0, 160)}`).join("\n")}` : "",
      "Read the attached map image and describe its relief.",
    ].filter(Boolean).join("\n");
    const { runStructured, GatewayError } = await import("./seed.server");
    try {
      const out = await runStructured(schema,
        "You are a cartographic terrain analyst. From a fantasy map image, infer elevation as anchors in normalised image coordinates (x,y in 0..1, origin top-left). " +
        "peaks: individual summits/volcanoes with altitude m (metres) and radius r (fraction of image height, typically 0.01-0.08). " +
        "ridges: mountain chains as polylines following the drawn crest, with crest altitude m and half-width w (0.01-0.06). " +
        "plateaus/highlands: polygons with base altitude m. lowlandM: typical coastal plain altitude. " +
        "Judge scale from the art: bigger, denser, snowier mountains are higher; foothills lower. Use realistic altitudes for the map's size. Only place anchors on land and where relief is actually drawn. notes: one sentence summary.",
        text, data.imageDataUrl, modelFor("vision", mode), effortFor(mode));
      const toPt = (p: { x: number; y: number }) => [p.x, p.y] as [number, number];
      return { ok: true as const, model: { ...out, ridges: out.ridges.map((r) => ({ ...r, pts: r.pts.map(toPt) })), plateaus: out.plateaus.map((p) => ({ ...p, pts: p.pts.map(toPt) })) } };
    } catch (e) {
      return { ok: false as const, error: e instanceof GatewayError ? e.message : "Spark couldn't read the terrain." };
    }
  }));
