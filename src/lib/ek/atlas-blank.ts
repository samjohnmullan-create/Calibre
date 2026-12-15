import { isCanonical } from "./canon-status";
import type { Layer, LoreEntry, MapRow, Realm } from "./api";

export const blankDimensions = { width: 3840, height: 1920 } as const;

export function blankAssetPath(projectId: string, mapId: string, mime: string) {
  if (mime !== "image/webp" && mime !== "image/png")
    throw Error("Create a WebP or PNG drawing surface.");
  return projectId + "/maps/" + mapId + "/blank-v1." + (mime === "image/webp" ? "webp" : "png");
}

export function isBlankWorld(
  map: Pick<MapRow, "id" | "project_id" | "scale" | "parent_map_id" | "image_path">,
) {
  return (
    map.scale === "world" &&
    !map.parent_map_id &&
    ["image/webp", "image/png"].some(
      (mime) => map.image_path === blankAssetPath(map.project_id, map.id, mime),
    )
  );
}

const categories = ["landmass", "political", "settlements", "infrastructure", "natural"];
export function missingDrawingLayers(layers: readonly Pick<Layer, "category">[]) {
  return categories.filter((category) => !layers.some((l) => l.category === category));
}

type World = Pick<
  LoreEntry,
  "id" | "name" | "type" | "realm_id" | "properties" | "is_secret" | "project_id"
>;
type Calendar = Pick<Realm, "id" | "name" | "project_id">;
export function drawingWorlds(
  projectId: string,
  lore: readonly World[],
  realms: readonly Calendar[],
) {
  const available = realms.filter((r) => r.project_id === projectId);
  const entries = lore.filter(
    (e) =>
      e.project_id === projectId &&
      e.type === "world" &&
      !e.is_secret &&
      isCanonical(e.properties) &&
      (!e.realm_id || available.some((r) => r.id === e.realm_id)),
  );
  return [
    ...entries.map((e) => ({
      key: "world-" + e.id,
      label: e.name,
      entryId: e.id as string | null,
      realmId: e.realm_id ?? (available.length === 1 ? available[0].id : null),
    })),
    ...available.map((r) => ({
      key: "realm-" + r.id,
      label: r.name + " · calendar only",
      entryId: null as string | null,
      realmId: r.id as string | null,
    })),
  ];
}

// Keep the left and right edges visually continuous on the globe. Broad washes
// and paper grain are cosmetic only. No shapes get baked into the drawing.
export function paintDrawingPaper(canvas: HTMLCanvasElement) {
  const { width, height } = blankDimensions;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw Error("This device could not open the drawing surface.");
  const paper = ctx.createLinearGradient(0, 0, 0, height);
  paper.addColorStop(0, "#d8bf8f");
  paper.addColorStop(0.12, "#e6d2a8");
  paper.addColorStop(0.5, "#eddfbf");
  paper.addColorStop(0.88, "#e7d6ad");
  paper.addColorStop(1, "#d9c08f");
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, height);
  let seed = 241;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 155; i++) {
    const x = random() * width,
      y = random() * height,
      r = 60 + random() * 540;
    for (const cx of [x - width, x, x + width]) {
      if (cx + r < 0 || cx - r > width) continue;
      const wash = ctx.createRadialGradient(cx, y, 0, cx, y, r);
      wash.addColorStop(0, i % 2 ? "rgba(102,62,22,.035)" : "rgba(255,252,225,.14)");
      wash.addColorStop(1, "rgba(195,165,112,0)");
      ctx.fillStyle = wash;
      ctx.fillRect(cx - r, y - r, 2 * r, 2 * r);
    }
  }
  // A small tile keeps peak memory low on phones.
  const tile = document.createElement("canvas");
  tile.width = tile.height = 384;
  const grain = tile.getContext("2d");
  if (grain) {
    const pixels = grain.createImageData(384, 384);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const value = random() < 0.5 ? 255 : 0;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
      pixels.data[i + 3] = random() * 13;
    }
    grain.putImageData(pixels, 0, 0);
    const pattern = ctx.createPattern(tile, "repeat");
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
    }
  }
  return canvas;
}

export async function blankDrawingFile() {
  const canvas = paintDrawingPaper(document.createElement("canvas"));
  try {
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error("Could not create the blank map."))),
        "image/webp",
        0.94,
      ),
    );
    if (!blob.size || blob.size > 25 * 1024 * 1024)
      throw Error("The blank artwork could not be encoded within the upload limit.");
    return blob;
  } finally {
    canvas.width = canvas.height = 1;
  }
}
