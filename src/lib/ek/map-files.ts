import {hydrologySchema,type Hydrology} from "./hydrology";
// Small JSON documents stored beside a map in private storage (latitudes, world plan), read with the
// caller's own access. One loader per file so every view shares the same cache entry.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { MapRow } from "./api";
import { childLatitudes, cleanLatitudes, climatePath, type Latitudes } from "./climate";
import { ancestorLatitude } from "./atlas-latitude";
import { transformOf } from "./maps";
import { worldPlanInputSchema, worldPlanPath, type WorldPlan } from "./world-plan";
import { matchesMapArtwork, cleanModel, type ElevationModel } from "./elevation";

/** Missing files are normal. Failed reads, malformed JSON and invalid documents
 * are errors, not evidence that the author has no terrain. */
export async function readMapJson(path: string): Promise<unknown | null> {
  const cut = path.lastIndexOf("/");
  const name = path.slice(cut + 1);
  const bucket = supabase.storage.from("project-files");
  const listed = await bucket.list(path.slice(0, cut), { search: name, limit: 100 });
  if (listed.error) throw new Error("Could not check saved map data. Retry the read.");
  if (!listed.data?.some(f => f.name === name)) {
    if ((listed.data?.length ?? 0) < 100) return null;
    // A truncated search is not proof of absence. Try the exact file.
  }
  const { data, error } = await bucket.download(path);
  if (error || !data) throw new Error("Could not read saved map data. Retry the read.");
  try {
    const parsed: unknown = JSON.parse(await data.text());
    if (parsed === null) throw new Error("Empty document");
    return parsed;
  } catch { throw new Error("Saved map data is not valid JSON. The original file has been retained."); }
}

export async function loadElevation(path: string): Promise<ElevationModel | null> {
  const raw = await readMapJson(path);
  if (raw === null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) throw new Error("Saved elevation is invalid.");
  const model = raw as Partial<ElevationModel>;
  if (model.version !== 1 || typeof model.lowlandM !== "number" ||
      !Number.isFinite(model.lowlandM) || !Array.isArray(model.peaks) ||
      !Array.isArray(model.ridges) || !Array.isArray(model.plateaus)) {
    throw new Error("Saved elevation has an unsupported format.");
  }
  try { return cleanModel(model); }
  catch { throw new Error("Saved elevation could not be interpreted."); }
}
export async function loadWater(path:string):Promise<Hydrology|null>{
 const raw=await readMapJson(path);if(raw===null)return null;
 const parsed=hydrologySchema.safeParse(raw);if(!parsed.success)throw new Error("Saved water data has an unsupported format.");
 return parsed.data;
}
export async function loadLatitudes(path: string): Promise<Latitudes | null> {
  const raw = await readMapJson(path);
  if (raw === null) return null;
  const lat = raw as Partial<Latitudes>;
  if (typeof raw !== "object" || Array.isArray(raw) ||
      !Number.isFinite(lat.north) || !Number.isFinite(lat.south) ||
      lat.north! > 90 || lat.south! < -90 || lat.north! <= lat.south!) {
    throw new Error("Saved map latitudes are invalid.");
  }
  return cleanLatitudes(lat);
}
export async function loadWorldPlan(path: string): Promise<WorldPlan | null> {
  const raw = await readMapJson(path);
  if (raw === null) return null;
  const plan = worldPlanInputSchema.safeParse(raw);
  if (!plan.success) throw new Error("Saved world plan has an unsupported format.");
  return plan.data;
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

export async function loadInheritedLatitude(map:MapRow,maps:readonly MapRow[]){
 return ancestorLatitude(map,maps,async parent=>{
  const saved=await loadLatitudes(climatePath(parent.project_id,parent.id));if(saved)return saved;
  const plan=await loadWorldPlan(worldPlanPath(parent.project_id,parent.id));
  return matchesMapArtwork(plan,parent.image_path)&&(!plan?.elevation.sourceImagePath||plan.elevation.sourceImagePath===parent.image_path)?plan?.latitudes??null:null;
 });
}
export function inheritedLatitudeKey(map:MapRow,maps:readonly MapRow[]){
 const chain:{id:string;image:string|null;parent:string|null;transform:unknown;stamp:unknown}[]=[],seen=new Set<string>();let current:MapRow|undefined=map;
 while(current&&!seen.has(current.id)&&chain.length<21){seen.add(current.id);chain.push({id:current.id,image:current.image_path,parent:current.parent_map_id,transform:current.transform,stamp:current.updated_at});const id=current.parent_map_id;current=id?maps.find(m=>m.id===id&&m.project_id===map.project_id):undefined;}
 return ["atlas-inherited-latitude",map.project_id,map.id,JSON.stringify(chain)] as const;
}
