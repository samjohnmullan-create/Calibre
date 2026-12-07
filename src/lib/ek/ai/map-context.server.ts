// Shared, caller-scoped context for map vision prompts. Everything is read with the caller's own RLS client.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { cleanLatitudes, climatePath, latitudeRows, type Latitudes } from "@/lib/ek/climate";
import {authoredContextFacts,budgetContext} from "../world-context";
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
  const facts=authoredContextFacts(properties).filter(p=>GEO_KEY.test(p.key)).map(p=>p.key+": "+p.value.trim());
  return budgetContext(facts,900).join("; ");
}

/** How to read the annotated image, plus latitude when the author has set it. */
export function mapReadingGuide(grid: MapGrid, latitudes: Latitudes | null): string {
  return `${gridLegend(grid)}\n${latitudes ? latitudeRows(latitudes, grid.rows) : "No latitudes are set for this map; judge climate from the artwork."}`;
}

/** Maps may be invented or real; real coastlines and names should be placed where they truly are. */
export const REAL_WORLD_NOTE = "The map may be an invented world or real-world geography. If the coastlines and the author's names match real places, put each where it truly is; otherwise rely on the artwork, the lore and the relationships given. The grid, numbers and name tags were added for you and are not part of the map.";
