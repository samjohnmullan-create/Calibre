import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { readAllPages } from "./pagination";
import {
  compileAtlasV2Manifest,
  type AtlasV2Entry,
  type AtlasV2Feature,
} from "./atlas-v2-manifest";
import type { LocationEdge } from "./geographic-realm";

type DB = SupabaseClient<Database>;
/** Caller-visible, RLS-scoped source reads. Secret and non-canonical records
 * are discarded by the compiler and are never sent to an AI provider. */
export async function readAtlasV2Source(db: DB, projectId: string, mapId: string, realmId: string) {
  const [entries, edges, features] = await Promise.all([
    readAllPages(async (offset, size) => {
      const r = await db
        .from("lore_entries")
        .select("id,type,name,realm_id,summary,is_secret,properties,start_year,end_year,body_text")
        .eq("project_id", projectId)
        .order("id")
        .range(offset, offset + size - 1);
      if (r.error) throw Error("Could not read the lore source snapshot.");
      return (r.data ?? []) as AtlasV2Entry[];
    }),
    readAllPages(async (offset, size) => {
      const r = await db
        .from("entity_relationships")
        .select("source_id,target_id,rel_type,valid_from,valid_to")
        .eq("project_id", projectId)
        .eq("rel_type", "located_within")
        .is("valid_from", null)
        .is("valid_to", null)
        .order("id")
        .range(offset, offset + size - 1);
      if (r.error) throw Error("Could not read permanent geographic relationships.");
      return (r.data ?? []) as LocationEdge[];
    }),
    readAllPages(async (offset, size) => {
      const r = await db
        .from("map_features")
        .select("id,lore_entry_id,kind,geometry,valid_from,valid_to,is_secret,style")
        .eq("project_id", projectId)
        .eq("map_id", mapId)
        .order("id")
        .range(offset, offset + size - 1);
      if (r.error) throw Error("Could not read existing map placements.");
      return (r.data ?? []) as AtlasV2Feature[];
    }),
  ]);
  return {
    entries,
    edges,
    features,
    manifest: compileAtlasV2Manifest({ mapId, realmId, entries, edges, features }),
  };
}
