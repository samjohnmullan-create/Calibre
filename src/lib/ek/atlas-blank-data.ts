import { supabase } from "@/integrations/supabase/client";
import { archetype } from "./lenses";
import { isCanonical } from "./canon-status";
import {
  blankAssetPath,
  blankDimensions,
  blankDrawingFile,
  missingDrawingLayers,
} from "./atlas-blank";

type BlankRequest = {
  projectId: string;
  name: string;
  realmId: string | null;
  entryId: string | null;
  spanKm: number;
  styleRef: string;
};
export async function createBlankMap({
  projectId,
  name,
  realmId,
  entryId,
  spanKm,
  styleRef,
}: BlankRequest) {
  if (!name.trim() || !Number.isFinite(spanKm) || spanKm <= 0)
    throw Error("Enter a map name and a positive circumference.");
  const editable = await supabase.rpc("can_edit_project", { _project: projectId });
  if (editable.error || !editable.data) throw Error("Only world editors can draw a new map.");
  if (entryId) {
    const { data, error } = await supabase
      .from("lore_entries")
      .select("type,realm_id,properties,is_secret")
      .eq("project_id", projectId)
      .eq("id", entryId)
      .single();
    if (
      error ||
      !data ||
      data.type !== "world" ||
      data.is_secret ||
      !isCanonical(data.properties) ||
      (data.realm_id && data.realm_id !== realmId)
    )
      throw Error("The linked world changed. Choose a current world.");
  }
  if (realmId) {
    const realm = await supabase
      .from("realms")
      .select("id")
      .eq("project_id", projectId)
      .eq("id", realmId)
      .single();
    if (realm.error || !realm.data) throw Error("Choose a world calendar in this project.");
  }
  const layers = await supabase
    .from("overlay_layers")
    .select("category,visible,locked,sort")
    .eq("project_id", projectId);
  if (layers.error || !layers.data) throw Error("Could not check the project's map layers.");
  const land = layers.data.filter((l) => l.category === "landmass");
  if (land.length && !land.some((l) => l.visible && !l.locked))
    throw Error("Make a Landmasses layer visible and unlocked before drawing.");
  const missing = missingDrawingLayers(layers.data);
  const file = await blankDrawingFile();
  const id = crypto.randomUUID(),
    path = blankAssetPath(projectId, id, file.type);
  const bucket = supabase.storage.from("project-files");
  const inserted = await supabase
    .from("maps")
    .insert({
      id,
      project_id: projectId,
      name: name.trim(),
      realm_id: realmId,
      lore_entry_id: entryId,
      scale: "world",
      parent_map_id: null,
      style_ref: styleRef,
      span_km: spanKm,
      generated: false,
    })
    .select("id")
    .single();
  if (inserted.error) throw Error(inserted.error.message);
  let uploaded = false;
  try {
    const up = await bucket.upload(path, file, { upsert: false, contentType: file.type });
    if (up.error) throw Error(up.error.message);
    uploaded = true;
    const asset = await supabase.from("map_assets").insert({
      project_id: projectId,
      map_id: id,
      version: 1,
      storage_path: path,
      mime: file.type,
      size_bytes: file.size,
      ...blankDimensions,
    });
    if (asset.error) throw Error(asset.error.message);
    if (missing.length) {
      const last = Math.max(-1, ...layers.data.map((l) => l.sort));
      const added = await supabase.from("overlay_layers").insert(
        missing.map((category, i) => {
          const layer = archetype(category);
          return {
            project_id: projectId,
            category,
            name: layer.label,
            color: layer.color,
            sort: last + i + 1,
            visible: true,
            locked: false,
          };
        }),
      );
      if (added.error) throw Error(added.error.message);
    }
    const ready = await supabase
      .from("maps")
      .update({ image_path: path, ...blankDimensions })
      .eq("project_id", projectId)
      .eq("id", id)
      .is("image_path", null)
      .select("id")
      .single();
    if (ready.error) throw Error(ready.error.message);
    return id;
  } catch (error) {
    // Only remove our own unpublished, still-empty row. Never delete a map another editor has populated.
    const removed = await supabase
      .from("maps")
      .delete()
      .eq("project_id", projectId)
      .eq("id", id)
      .is("image_path", null)
      .select("id");
    if (removed.error || !removed.data?.length)
      throw Error("Map setup could not be confirmed. Check your Atlas before trying again.");
    if (uploaded) await bucket.remove([path]);
    throw error;
  }
}
