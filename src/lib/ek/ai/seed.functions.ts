import { createServerFn } from "@tanstack/react-start";
import { effortFor, modelFor } from "@/lib/ek/spark-modes";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type SeedKind = "area" | "biome" | "town" | "poi";

export const suggestMapSeed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { mapId: string; kind: SeedKind; point: [number, number]; nearby: string[]; imageDataUrl: string | null }) => {
    if (!["area", "biome", "town", "poi"].includes(d.kind)) throw new Error("Bad kind");
    if (d.imageDataUrl && (d.imageDataUrl.length > 1_500_000 || !d.imageDataUrl.startsWith("data:image/"))) throw new Error("Bad image");
    return { ...d, nearby: (d.nearby ?? []).slice(0, 40).map((s) => String(s).slice(0, 80)) };
  })
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    // Reading a map does not confer permission to generate paid content for it.
    const { data: map, error } = await supabase.from("maps").select("id, name, description, project_id, lore_entry_id, realm_id").eq("id", data.mapId).single();
    if (error || !map) return { ok: false as const, error: "Map not found." };
    const allowed=await supabase.rpc("can_edit_project",{_project:map.project_id});
    if(allowed.error||!allowed.data)return {ok:false as const,error:"Only world editors can generate map suggestions."};
    if(!process.env.OPENROUTER_API_KEY?.trim())return {ok:false as const,error:"Map suggestions are not configured. No coins charged."};
    return (await import("./coins.server")).charged(context.userId,"text",async mode=>{
    const { data: project } = await supabase.from("projects").select("name, description").eq("id", map.project_id).single();
    let place = "";
    if (map.lore_entry_id) {
      const { data: e } = await supabase.from("lore_entries").select("name, type, summary").eq("project_id",map.project_id).eq("id", map.lore_entry_id).single();
      if (e) place = `${e.name} (${e.type}): ${e.summary ?? ""}`;
    }
    const { data: names } = await supabase.from("lore_entries").select("name, type").eq("project_id", map.project_id).order("updated_at", { ascending: false }).limit(60);
    const what = { area: "a named geographic area/region (type region)", biome: "a biome or ecological zone (type biome)", town: "a town or city (type settlement)", poi: "a point of interest such as a ruin, shrine, tower, cave or landmark (type landmark)" }[data.kind];
    const keys = { area: ["Climate", "Terrain"], biome: ["Climate", "Flora", "Resources"], town: ["Population", "Settlement type", "Current status"], poi: [] as string[] }[data.kind];
    const prompt = [
      `Project: ${project?.name ?? ""}${project?.description ? ` — ${project.description}` : ""}`,
      `Current map: ${map.name}${map.description ? ` — ${map.description}` : ""}`,
      place && `This map depicts: ${place}`,
      `Features near the selected spot: ${data.nearby.join(", ") || "none"}`,
      `Existing lore names (do not reuse): ${(names ?? []).map((n) => n.name).join(", ") || "none"}`,
      `Selected spot (normalised x,y on the map): ${data.point.map((n) => n.toFixed(2)).join(", ")}`,
      data.imageDataUrl ? "The attached image is a crop of the map around the selected spot (the spot is in its centre)." : "",
      `Propose ${what}. Property keys to fill: ${keys.join(", ") || "none (return an empty list)"}.`,
    ].filter(Boolean).join("\n");
    const { suggestSeed, GatewayError } = await import("./seed.server");
    try {
      const s = await suggestSeed({ prompt, imageDataUrl: data.imageDataUrl, model: modelFor("vision", mode), effort: effortFor(mode) });
      return { ok: true as const, suggestion: { ...s, name: s.name.slice(0, 80), properties: s.properties.filter((p) => keys.includes(p.key)) } };
    } catch (e) {
      return { ok: false as const, error: e instanceof GatewayError ? e.message : "The AI couldn't make a suggestion." };
    }
    });
  });
