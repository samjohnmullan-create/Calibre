import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, fail, reply } from "../common";
import { recordId, expectedVersion, EDIT, checkVersion } from "../world-write";
import { imageRecord, decodeImage, MAX_IMAGE_BYTES } from "../images";
export default defineAppTool({
  name: "upload_entry_image", title: "Upload lore or map image",
  description: "Admin-only: save user-approved PNG/JPEG/WebP artwork as a lore cover or the FIRST image of a map in your own world. Supply file bytes as base64 (max 4 MB), not a URL. Existing map art is not replaced, protecting geometry/calibration. Supply updated_at; no Spark generation or coins.",
  enabled: ({ appContext }) => appContext.canWriteLore, annotations: EDIT,
  inputSchema: { project_id: worldIdArg, kind: z.enum(["lore", "map"]), record_id: recordId, expected_updated_at: expectedVersion, image_base64: z.string().min(4).max(Math.ceil(MAX_IMAGE_BYTES / 3) * 4) },
  handler: async ({ project_id, kind, record_id, expected_updated_at, image_base64 }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    const row = await imageRecord(db, project_id, kind, record_id); checkVersion(row.updated_at, expected_updated_at);
    if (kind === "map" && row.path) fail("Replace existing map images in Forge & Ink so calibration and terrain can be reviewed.");
    const image = decodeImage(image_base64);
    const path = `${project_id}/${kind === "map" ? "maps" : "lore"}/${record_id}/assistant-${crypto.randomUUID()}.${image.ext}`;
    const bucket = db.storage.from("project-files");
    const { error: uploadError } = await bucket.upload(path, image.bytes, { contentType: image.mime, upsert: false });
    if (uploadError) fail("Could not upload image. Check storage access and retry.");
    if (kind === "map") {
      const { data, error } = await db.from("maps").update({ image_path: path, width: image.width, height: image.height }).eq("project_id", project_id).eq("id", record_id).eq("updated_at", expected_updated_at).is("image_path", null).select("id,name,updated_at").maybeSingle();
      if (error || !data) { await bucket.remove([path]); fail("Map changed or could not be saved; read again before retrying."); }
      const { error: assetError } = await db.from("map_assets").insert({ project_id, map_id: record_id, storage_path: path, version: 1, mime: image.mime, size_bytes: image.bytes.length, width: image.width, height: image.height });
      return reply({ record: data, width: image.width, height: image.height, saved: true, ...(assetError ? { warning: "Image saved, but version history could not be recorded. Check the map in the app." } : {}) });
    }
    const { data, error } = await db.from("lore_entries").update({ cover_path: path }).eq("project_id", project_id).eq("id", record_id).eq("updated_at", expected_updated_at).select("id,name,updated_at").maybeSingle();
    if (error || !data) { await bucket.remove([path]); fail("Lore changed or could not be saved; read again before retrying."); }
    return reply({ record: data, width: image.width, height: image.height, saved: true });
  },
});
