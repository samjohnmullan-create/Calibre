import { createServerFn } from "@tanstack/react-start";
import { effortFor, modelFor } from "@/lib/ek/spark-modes";
import {scopedAtlasLore,validSparkPoint} from "@/lib/ek/atlas-spark-validation";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type SeedKind = "area" | "biome" | "town" | "poi";

export const suggestMapSeed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { mapId: string; kind: SeedKind; point: [number, number]; nearby: string[]; imageDataUrl: string | null }) => {
    if (!validSparkPoint(d.point)||!["area", "biome", "town", "poi"].includes(d.kind)) throw new Error("Bad kind");
    if (d.imageDataUrl && (d.imageDataUrl.length > 1_500_000 || !d.imageDataUrl.startsWith("data:image/"))) throw new Error("Bad image");
    return { ...d, nearby: (d.nearby ?? []).slice(0, 40).map((s) => String(s).slice(0, 80)) };
  })
  .handler(async ({data,context})=>{
    const {supabase}=context,{editableSparkMap}=await import("./map-context.server");
    const map=await editableSparkMap(supabase,data.mapId);
    if(!map)return {ok:false as const,error:"Map unavailable or editor access required."};
    return (await import("./coins.server")).charged(context.userId,"text",async(mode)=>{
    const { data: project } = await supabase.from("projects").select("name, description").eq("id", map.project_id).single();
    let place = "";
    if (map.lore_entry_id) {
      const { data: e } = await supabase.from("lore_entries").select("name, type, summary, properties, realm_id, is_secret").eq("project_id",map.project_id).eq("id", map.lore_entry_id).maybeSingle();
      if (e&&scopedAtlasLore([e],map.realm_id).length) place = `${e.name} (${e.type}): ${e.summary ?? ""}`;
    }
    const {data:rows,error}=await supabase.from("lore_entries").select("name,type,properties,realm_id,is_secret").eq("project_id",map.project_id).eq("is_secret",false).order("updated_at",{ascending:false}).limit(200);
    if(error)return {ok:false as const,error:"Map lore could not be read."};const names=scopedAtlasLore(rows??[],map.realm_id).slice(0,60);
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
