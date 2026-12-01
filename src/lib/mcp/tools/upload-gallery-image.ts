import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { fail, reply, worldIdArg } from "../common";
import { decodeImage, MAX_IMAGE_BYTES } from "../images";
import { recordId, requireReference, WRITE } from "../world-write";

export default defineAppTool({
  name: "upload_gallery_image",
  title: "Upload lore gallery image",
  description: "Add a PNG, JPEG or WebP to a lore entry's private gallery without replacing its cover. Supply file bytes as base64, up to 4 MB, and a new image UUID. Reuse the UUID when retrying the same upload.",
  enabled: ({ appContext }) => appContext.canWriteLore,
  annotations: WRITE,
  inputSchema: {
    project_id: worldIdArg,
    entry_id: recordId,
    image_id: recordId,
    caption: z.string().trim().max(1000).default(""),
    image_base64: z.string().min(4).max(Math.ceil(MAX_IMAGE_BYTES / 3) * 4),
  },
  handler: async ({ project_id, entry_id, image_id, caption, image_base64 }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    await requireReference(db, project_id, "lore_entries", entry_id);
    const findImage = () => db.from("lore_gallery_images").select("id,caption,created_at,storage_path")
      .eq("project_id", project_id).eq("lore_entry_id", entry_id).eq("id", image_id).maybeSingle();
    const existing = await findImage();
    if (existing.error) fail("Could not check the lore gallery.");
    if (existing.data) {
      const { id, caption, created_at } = existing.data;
      return reply({ image: { id, caption, created_at }, already_exists: true });
    }

    const image = decodeImage(image_base64);
    const path = `${project_id}/gallery/${entry_id}/${crypto.randomUUID()}.${image.ext}`;
    const bucket = db.storage.from("project-files");
    const { error: uploadError } = await bucket.upload(path, image.bytes, { contentType: image.mime, upsert: false });
    if (uploadError) fail("Could not upload the image.");

    const { data, error } = await db.from("lore_gallery_images").insert({
      id: image_id, project_id, lore_entry_id: entry_id, caption, storage_path: path,
    }).select("id,caption,created_at").single();
    if (!error && data) return reply({ image: data, already_exists: false, width: image.width, height: image.height });

    // A concurrent retry may have saved the image. Verify the stored path before removing our upload.
    const saved = await findImage();
    if (!saved.error && saved.data?.storage_path !== path) await bucket.remove([path]);
    if (saved.data) {
      const { id, caption, created_at } = saved.data;
      return reply({ image: { id, caption, created_at }, already_exists: saved.data.storage_path !== path });
    }
    fail("Could not confirm the gallery save. Retry with the same image ID.");
  },
});
