import {speciesArtworkSources} from "@/lib/ek/species-group-artwork";
import {selectedRaceId} from "@/lib/ek/species-races";
import { imageSize } from "image-size";
import { TENCENT_FACE_CROP_SIZE, type TencentFaceCrop } from "./cloud-artwork-models";
import { matchingSpeciesVisuals, speciesVisualLabel } from "@/lib/ek/species-visual-library";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { artworkSources, selectArtworkSources, isWorldArtworkPath, type ArtworkEntry, type ArtworkSource } from "@/lib/ek/artwork-reference";
import { identityPaths, prioritizeIdentity } from "@/lib/ek/character-identity";
import { readAllPages } from "@/lib/ek/pagination";

export type LoadedReference = ArtworkSource & { image: Blob };
/** Resolve exclusively from caller-readable canonical data and storage, never caller URLs or an admin client. */
export async function loadArtworkReferences(db: SupabaseClient<Database>, projectId: string, entryId: string, entry: ArtworkEntry & {type?:string}, excludePath?: string | string[], selection?: { paths?: string[]; limit: number; preferIdentity?: boolean; speciesLineageId?:string;strictGroup?:boolean }): Promise<LoadedReference[]> {
  const { data: allowed, error: roleError } = await db.rpc("can_edit_project", { _project: projectId });
  if (roleError || !allowed) throw new Error("Only world owners and editors can create artwork.");
  const gallery = await readAllPages(async (offset, size) => {
    const { data, error } = await db.from("lore_gallery_images").select("storage_path,caption").eq("project_id", projectId).eq("lore_entry_id", entryId).order("created_at").order("id").range(offset, offset + size - 1);
    if (error) throw new Error("The entry's reference artwork could not be checked. Please try again.");
    return data ?? [];
  });
  const excluded = new Set(Array.isArray(excludePath) ? excludePath : excludePath ? [excludePath] : []);
  const candidates = artworkSources(entry, gallery).filter((source) => !excluded.has(source.path));
  const available = entry.type==="species"||selection?.speciesLineageId!==undefined?speciesArtworkSources(candidates,entry.properties,selection?.speciesLineageId??"",selection?.strictGroup):candidates;
  const automatic = selection?.preferIdentity && selection.paths === undefined ? prioritizeIdentity(available, entry.properties) : available;
  if (selection?.preferIdentity && selection.paths === undefined && identityPaths(entry.properties).some(path => !excluded.has(path) && !available.some(source => source.path === path))) throw new Error("Your pinned identity references are missing. Reassign them or select artwork manually.");
  const sources = selectArtworkSources(automatic, selection?.paths, selection?.limit);
  const loaded: LoadedReference[] = [];
  let bytes = 0;
  for (const source of sources) {
    if (!isWorldArtworkPath(projectId, source.path)) throw new Error("An artwork reference does not belong to this world.");
    const { data: image, error } = await db.storage.from("project-files").download(source.path);
    if (error || !image) throw new Error(`Could not load the ${source.label.toLowerCase()} reference. Restore or remove the missing image before generating.`);
    bytes += image.size;
    if (image.size > 25 * 1024 * 1024 || bytes > 50 * 1024 * 1024) throw new Error("This entry's reference images are too large. Use smaller gallery images before generating.");
    const header = new Uint8Array(await image.slice(0, 12).arrayBuffer());
    const mime = header[0] === 137 && header[1] === 80 && header[2] === 78 && header[3] === 71 ? "image/png"
      : header[0] === 255 && header[1] === 216 && header[2] === 255 ? "image/jpeg"
      : String.fromCharCode(...header.slice(0, 4)) === "RIFF" && String.fromCharCode(...header.slice(8, 12)) === "WEBP" ? "image/webp" : null;
    if (!mime) throw new Error("Artwork references must be PNG, JPG or WebP images.");
    loaded.push({ ...source, image: new Blob([image], { type: mime }) });
  }
  return loaded;
}
/** Add at most two optional approved species references after individual images.
 * Validate through caller RLS and canonical same-entry gallery membership.
 * Missing/oversized optional artwork is skipped; never replace individual refs.
 */
export async function appendSpeciesReferences(db:SupabaseClient<Database>,projectId:string,individual:ArtworkEntry,species:ArtworkEntry & {id:string},existing:LoadedReference[],limit:number,maxBytes:number):Promise<LoadedReference[]>{
 const out=[...existing];let added=0,bytes=out.reduce((sum,r)=>sum+r.image.size,0);
 if(out.length>=limit||bytes>=maxBytes)return out;
 for(const candidate of matchingSpeciesVisuals(species.properties,individual.properties).slice(0,12)){
  if(added>=2||out.length>=limit)break;
  if(out.some(r=>r.path===candidate.path)||!isWorldArtworkPath(projectId,candidate.path))continue;
  try{
   const [ref]=await loadArtworkReferences(db,projectId,species.id,species,undefined,{paths:[candidate.path],limit:1,speciesLineageId:selectedRaceId(individual.properties)});
   if(!ref||bytes+ref.image.size>maxBytes)continue;
   out.push({...ref,label:speciesVisualLabel(candidate),kind:"species"});added++;bytes+=ref.image.size;
  }catch{ /* optional stale or inaccessible reference; do not block generation */ }
 }
 return out;
}

/** Replace only the validated primary, keeping the derivative out of canonical storage. */
export function applyArtworkFaceCrop(references: LoadedReference[], crop: TencentFaceCrop): LoadedReference[] {
  const primary = references[0];
  if (!primary || crop.path !== primary.path) throw new Error("Apply the face crop to the first selected reference.");
  const bytes = Buffer.from(crop.jpeg, "base64");
  try {
    const { type, width, height } = imageSize(bytes);
    if (type !== "jpg" || width !== TENCENT_FACE_CROP_SIZE || height !== TENCENT_FACE_CROP_SIZE) throw new Error();
  } catch {
    throw new Error("The face crop is invalid. Apply it again before generating.");
  }
  return [{ ...primary, label: primary.label + " (face crop)", image: new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }) }, ...references.slice(1)];
}
