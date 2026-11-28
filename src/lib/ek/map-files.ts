// Small JSON documents stored beside a map in private storage (latitudes, world plan), read with the
// caller's own access. One loader per file so every view shares the same cache entry.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { MapRow } from "./api";
import { childLatitudes, cleanLatitudes, climatePath, type Latitudes } from "./climate";
import { transformOf } from "./maps";
import { worldPlanInputSchema, type WorldPlan } from "./world-plan";

async function readJson(path: string): Promise<unknown | null> {
  // Most maps have no such file. Asking the folder first keeps a missing file from being a failed download.
  const cut = path.lastIndexOf("/"); const name = path.slice(cut + 1);
  const listed = await supabase.storage.from("project-files").list(path.slice(0, cut), { search: name, limit: 5 });
  if (!listed.error && !listed.data?.some((f) => f.name === name)) return null;
  const { data, error } = await supabase.storage.from("project-files").download(path);
  if (error || !data) return null;
  try { return JSON.parse(await data.text()); } catch { return null; }
}
export async function loadLatitudes(path: string): Promise<Latitudes | null> {
  const raw = await readJson(path);
  return raw ? cleanLatitudes(raw as Partial<Latitudes>) : null;
}
export async function loadWorldPlan(path: string): Promise<WorldPlan | null> {
  const raw = await readJson(path);
  if (!raw) return null;
  try { return worldPlanInputSchema.parse(raw); } catch { return null; }
}
export const latitudesKey = (path: string) => ["climate-lat", path] as const;

/** Latitudes the author set for this map, or the band its parent gives it. Null when neither exists: never assumed. */
export function useMapLatitudes(map: MapRow, enabled = true): Latitudes | null {
  const own = climatePath(map.project_id, map.id);
  const { data: saved, isFetched } = useQuery({ queryKey: latitudesKey(own), queryFn: () => loadLatitudes(own), enabled, staleTime: 5 * 60_000 });
  const parentPath = climatePath(map.project_id, map.parent_map_id ?? "none");
  const { data: parent } = useQuery({ queryKey: latitudesKey(parentPath), queryFn: () => loadLatitudes(parentPath), enabled: enabled && !!map.parent_map_id && isFetched && !saved, staleTime: 5 * 60_000 });
  return saved ?? (parent ? childLatitudes(parent, transformOf(map)) : null);
}
