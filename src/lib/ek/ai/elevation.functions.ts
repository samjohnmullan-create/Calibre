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
  .inputValidator((d: { mapId: string; sourceImagePath: string; imageDataUrl: string }) => {
    if (!d.sourceImagePath || !d.imageDataUrl?.startsWith("data:image/") || d.imageDataUrl.length > 2_500_000) throw new Error("Bad image");
    return d;
  })
  .handler(async ({ data, context }) => (await import("./coins.server")).charged(context.userId, "text", async (mode) => {
    const { data: map } = await context.supabase.from("maps").select("id, span_km, image_path").eq("id", data.mapId).single();
    if (!map) return { ok: false as const, error: "Map not found." };
    if (map.image_path !== data.sourceImagePath) return { ok: false as const, error: "This map’s artwork changed. Reload the map before reading its terrain." };
    const text = [
      map.span_km ? `The image is ${map.span_km} km wide.` : "The map width is unknown. Give conservative estimates.",
      "Trace only the visible relief in this image. Return empty feature lists when the artwork does not show relief.",
    ].join("\n");
    const { runStructured, GatewayError } = await import("./seed.server");
    try {
      const out = await runStructured(schema,
        "Trace terrain on the supplied map image, which is the only geographic reference. Trace the marks actually depicted, even if the coastlines resemble Earth. Never fill in familiar real-world ranges, missing mountains, snow caps, or terrain from memory. Blank land, flat colors, labels and coastlines are not relief. Do not guess names for unnamed peaks. " +
        "Return elevation anchors in normalised image coordinates (x,y in 0..1, origin top-left). " +
        "peaks: individual summits/volcanoes with altitude m (metres) and radius r (fraction of image height, typically 0.01-0.08). " +
        "ridges: mountain chains as polylines following the drawn crest, with crest altitude m and half-width w (0.01-0.06). " +
        "plateaus/highlands: polygons with base altitude m. lowlandM: typical coastal plain altitude. " +
        "Judge scale from the art: bigger, denser, snowier mountains are higher; foothills lower. Use realistic altitudes for the map's size. Only place anchors on land and where relief is actually drawn. notes: one sentence describing visible relief or why it was unclear.",
        text, data.imageDataUrl, modelFor("vision", mode), effortFor(mode), { label: "atlas elevation" });
      const toPt = (p: { x: number; y: number }) => [p.x, p.y] as [number, number];
      return { ok: true as const, sourceImagePath: map.image_path, model: { ...out, ridges: out.ridges.map((r) => ({ ...r, pts: r.pts.map(toPt) })), plateaus: out.plateaus.map((p) => ({ ...p, pts: p.pts.map(toPt) })) } };
    } catch (e) {
      return { ok: false as const, error: e instanceof GatewayError ? e.message : "Spark couldn't read the terrain." };
    }
  }));
