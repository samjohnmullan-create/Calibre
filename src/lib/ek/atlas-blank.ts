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

/** Drawing capability is independent of the source artwork. The continent
 * editor and its physical brush coordinates use a 2:1 world projection. */
export function canDrawContinents(map:Pick<MapRow,"scale"|"parent_map_id"|"image_path"|"width"|"height">){
  const w=map.width??0,h=map.height??0;
  return map.scale==="world"&&!map.parent_map_id&&!!map.image_path&&
    Number.isInteger(w)&&Number.isInteger(h)&&w>=2&&h>=2&&w<=8192&&h<=8192&&w*h<=16777216&&Math.abs(Math.log(w/h/2))<.01;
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

function oceanRandom() {
  let seed = 241;
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// Smooth the colour field across the meridian. Fade all longitude variation at
// both poles so the equirectangular image closes cleanly on the globe.
export function fillOceanDepth({ data, width, height }: ImageData) {
  const field = Float32Array.from({ length: 256 * 256 }, oceanRandom());
  const smooth = (t: number) => t * t * (3 - 2 * t);
  function noise(x: number, y: number, period: number) {
    const ix = Math.floor(x),
      iy = Math.floor(y);
    const u = smooth(x - ix),
      v = smooth(y - iy);
    const a = ((ix % period) + period) % period,
      b = (a + 1) % period;
    const row = (iy & 255) * 256,
      next = ((iy + 1) & 255) * 256;
    return (
      (1 - v) * ((1 - u) * field[row + a] + u * field[row + b]) +
      v * ((1 - u) * field[next + a] + u * field[next + b]) -
      0.5
    );
  }
  for (let y = 0; y < height; y++) {
    const t = y / (height - 1),
      latitude = Math.sin(Math.PI * t);
    for (let x = 0; x < width; x++) {
      const s = x / (width - 1);
      const u = s + 0.056 * noise(s * 9, t * 5 + 17, 9);
      const v = t + 0.082 * noise(s * 8, t * 4 + 42, 8);
      const swells =
        0.62 * noise(u * 6, v * 4 + 5, 6) +
        0.35 * noise(u * 13, v * 9 + 56, 13) +
        0.18 * noise(u * 38, v * 29, 38) +
        0.09 * noise(u * 107, v * 83, 107) +
        0.05 * noise(u * 239, v * 167 + 114, 239);
      const light = Math.min(1, Math.max(0, 0.32 + latitude * (0.22 + swells)));
      const i = (y * width + x) * 4;
      // Deep blue to clear blue-green. Both ends remain water for Atlas tracing.
      data[i] = 16 + 53 * light;
      data[i + 1] = 44 + 98 * light;
      data[i + 2] = 72 + 88 * light;
      data[i + 3] = 255;
    }
  }
}

export function paintDrawingOcean(canvas: HTMLCanvasElement) {
  const { width, height } = blankDimensions;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw Error("This device could not open the drawing surface.");
  // Generate the soft washes at quarter resolution. Only the final canvas
  // needs the full 3840 × 1920 surface, even on a phone.
  const base = document.createElement("canvas");
  base.width = width / 4;
  base.height = height / 4;
  const water = base.getContext("2d", { alpha: false });
  if (!water) throw Error("This device could not prepare the ocean.");
  const pixels = water.createImageData(base.width, base.height);
  fillOceanDepth(pixels);
  water.putImageData(pixels, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(base, 0, 0, width, height);
  base.width = base.height = 1;

  return canvas;
}

export async function blankDrawingFile() {
  const canvas = paintDrawingOcean(document.createElement("canvas"));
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
