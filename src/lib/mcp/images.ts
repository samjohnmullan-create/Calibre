import { imageSize } from "image-size";
import { fail, type Db } from "./common";
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" } as const;
export function validateImage(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) fail("Use a PNG, JPEG or WebP image up to 4 MB.");
  try {
    const info = imageSize(bytes);
    if (info.type !== "png" && info.type !== "jpg" && info.type !== "webp") fail("Only PNG, JPEG and WebP images are supported.");
    if (!info.width || !info.height || info.width > 12000 || info.height > 12000 || info.width * info.height > 40000000) fail("Image dimensions exceed the supported limit.");
    return { width: info.width, height: info.height, mime: TYPES[info.type], ext: info.type };
  } catch { return fail("Invalid or unsupported image; use PNG, JPEG or WebP up to 4 MB and 40 megapixels."); }
}
export function decodeImage(base64: string) {
  if (base64.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) fail("Provide valid image base64, without a data URL prefix, up to 4 MB.");
  const raw = atob(base64);
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  return { bytes, ...validateImage(bytes) };
}
export function encodeImage(bytes: Uint8Array) {
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(raw);
}
export async function galleryImageRecord(db: Db, worldId: string, id: string) {
  const { data, error } = await db.from("lore_gallery_images").select("id,caption,storage_path,created_at")
    .eq("project_id", worldId).eq("id", id).maybeSingle();
  if (error || !data) fail("Gallery image not found in your world.");
  return { id: data.id, name: data.caption, path: data.storage_path, created_at: data.created_at };
}
export async function imageRecord(db: Db, worldId: string, kind: "lore" | "map", id: string) {
  if (kind === "map") {
    const { data, error } = await db.from("maps").select("id,name,image_path,updated_at").eq("project_id", worldId).eq("id", id).maybeSingle();
    if (error || !data) fail("Map not found in your world.");
    return { id: data.id, name: data.name, path: data.image_path, updated_at: data.updated_at };
  }
  const { data, error } = await db.from("lore_entries").select("id,name,cover_path,updated_at").eq("project_id", worldId).eq("id", id).maybeSingle();
  if (error || !data) fail("Lore entry not found in your world.");
  return { id: data.id, name: data.name, path: data.cover_path, updated_at: data.updated_at };
}
export function checkImagePath(worldId: string, path: string) {
  if (!path.startsWith(`${worldId}/`) || path.includes("..") || path.includes("\\")) fail("Image does not belong to this world.");
}
