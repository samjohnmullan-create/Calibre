// Shared, caller-scoped context for map vision prompts. Everything is read with the caller's own RLS client.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { cleanLatitudes, climatePath, latitudeRows, type Latitudes } from "@/lib/ek/climate";
import { gridLegend, type MapGrid } from "@/lib/ek/map-grid";

type Client = SupabaseClient<Database>;

/** The latitudes the author saved for this map, or null when none were set (never assumed). */
export async function readLatitudes(supabase: Client, projectId: string, mapId: string): Promise<Latitudes | null> {
  try {
    const { data, error } = await supabase.storage.from("project-files").download(climatePath(projectId, mapId));
    if (error || !data) return null;
    return cleanLatitudes(JSON.parse(await data.text()));
  } catch { return null; }
}

/** Lore facts that say where something belongs; file references and long prose stay out of the prompt. */
const GEO_KEY = /climate|biome|habitat|terrain|location|locat|region|coast|capital|border|neighbou?r|direction|hemisphere|latitude|geograph|landscape|sea|ocean|river|mountain|size|area/i;
export function geoFacts(properties: unknown): string {
  if (!Array.isArray(properties)) return "";
  return properties.flatMap((p) => {
    const key = String((p as { key?: unknown })?.key ?? ""), value = String((p as { value?: unknown })?.value ?? "").trim();
    return key && value && GEO_KEY.test(key) && !/\.(webp|png|jpe?g)$/i.test(value) ? [`${key}: ${value.slice(0, 90)}`] : [];
  }).slice(0, 6).join("; ");
}

/** How to read the annotated image, plus latitude when the author has set it. */
export function mapReadingGuide(grid: MapGrid, latitudes: Latitudes | null): string {
  return `${gridLegend(grid)}\n${latitudes ? latitudeRows(latitudes, grid.rows) : "No latitudes are set for this map; judge climate from the artwork."}`;
}

/** Maps may be invented or real; real coastlines and names should be placed where they truly are. */
export const REAL_WORLD_NOTE = "The map may be an invented world or real-world geography. If the coastlines and the author's names match real places, put each where it truly is; otherwise rely on the artwork, the lore and the relationships given. The grid, numbers and name tags were added for you and are not part of the map.";

/** Check project-editor access before a legacy map Spark action reserves
 * coins. Resolve inherited realm from scoped ancestors, never another project. */
export async function editableSparkMap(db:Client,id:string){
 const r=await db.from("maps").select("id,name,description,scale,project_id,lore_entry_id,realm_id,parent_map_id").eq("id",id).maybeSingle();
 if(r.error||!r.data)return null;
 const map=r.data,access=await db.rpc("can_edit_project",{_project:map.project_id});if(access.error||!access.data)return null;
 if(map.realm_id)return map;
 let current:typeof map|null=map;const seen=new Set<string>();
 while(current&&!seen.has(current.id)&&seen.size<20){
  seen.add(current.id);
  if(current.realm_id)return {...map,realm_id:current.realm_id};
  if(current.lore_entry_id){
   const linked=await db.from("lore_entries").select("realm_id").eq("project_id",map.project_id).eq("id",current.lore_entry_id).maybeSingle();
   if(linked.error)return null;if(linked.data?.realm_id)return {...map,realm_id:linked.data.realm_id};
  }
  if(!current.parent_map_id)break;
  const parent=await db.from("maps").select("id,name,description,scale,project_id,lore_entry_id,realm_id,parent_map_id").eq("project_id",map.project_id).eq("id",current.parent_map_id).maybeSingle();
  if(parent.error||!parent.data)return null;current=parent.data;
 }
 const realms=await db.from("realms").select("id").eq("project_id",map.project_id).limit(2);
 if(realms.error)return null;
 return {...map,realm_id:realms.data?.length===1?realms.data[0].id:null};
}
