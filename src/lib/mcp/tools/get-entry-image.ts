import { z } from "zod";
import { defineAppTool, openOwnedWorld } from "../access";
import { worldIdArg, fail, READ } from "../common";
import { recordId } from "../world-write";
import { imageRecord, checkImagePath, MAX_IMAGE_BYTES, validateImage, encodeImage } from "../images";
export default defineAppTool({
  name: "get_entry_image", title: "View lore or map image",
  description: "Admin-only: inspect the saved cover of a lore entry or map image in your own world as image content, without exposing file paths or signed links. PNG/JPEG/WebP up to 4 MB; larger images must be exported from the app.",
  enabled: ({ appContext }) => appContext.canWriteLore, annotations: READ,
  inputSchema: { project_id: worldIdArg, kind: z.enum(["lore", "map"]), record_id: recordId },
  handler: async ({ project_id, kind, record_id }, ctx) => {
    const db = await openOwnedWorld(ctx, project_id);
    const row = await imageRecord(db, project_id, kind, record_id);
    if (!row.path) fail("No image has been assigned to this record."); checkImagePath(project_id, row.path);
    // Stream and bound reads: do not download an arbitrarily large file into memory.
    const { data: link, error } = await db.storage.from("project-files").createSignedUrl(row.path, 30);
    if (error || !link) fail("Could not read the private image.");
    const response = await fetch(link.signedUrl, { signal: ctx.signal, redirect: "error" });
    if (!response.ok || !response.body || Number(response.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES) fail("Image unavailable or larger than 4 MB; export it from the app instead.");
    const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let length = 0;
    try { while (true) { const { value, done } = await reader.read(); if (done) break; length += value.length; if (length > MAX_IMAGE_BYTES) { await reader.cancel(); fail("Image exceeds 4 MB; export it from the app instead."); } chunks.push(value); } } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(length); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    const info = validateImage(bytes);
    return { content: [{ type: "text" as const, text: JSON.stringify({ id: row.id, name: row.name, kind, width: info.width, height: info.height, updated_at: row.updated_at }) }, { type: "image" as const, data: encodeImage(bytes), mimeType: info.mime }] };
  },
});
