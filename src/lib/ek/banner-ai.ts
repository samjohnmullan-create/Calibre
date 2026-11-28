import type { Property } from "./api";
export const BANNER_FRAME = { width: 512, height: 512, path: "M64 32H448V480L256 392L64 480Z" } as const;
export function bannerPrompt(entry: { name: string; type: string; summary?: string | null; body_text?: string | null; properties?: unknown }, brief: string) {
  const props = Array.isArray(entry.properties) ? (entry.properties as Property[]).filter((p) => !p.key.startsWith("Banner ")) : [];
  return [
    "Create one beautifully detailed fantasy heraldic textile design. Every banner in this collection must look uniform: perfectly flat front view, no perspective, no pole, no tassels, no scene, no cast shadow, no mockup. Use richly painted heraldic symbols and subtle woven fabric detail, clear at small map-marker scale. No text unless explicitly requested.",
    "STRICT FRAME: Fill the ENTIRE square 1024×1024 canvas edge-to-edge with opaque coloured cloth/artwork. Do NOT draw a banner outline, a cutout, blank margins or a transparent background. The app will cut the textile into the exact uniform vertical swallowtail: top y=64, left x=128, right x=896, bottom tips y=960, central V notch x=512 y=784. Keep all important emblems in x=240..784, y=160..660. If using a decorative border, align it just INSIDE that swallowtail cutting line, but keep coloured cloth beyond it to every canvas edge. No holes inside the cloth. The app, not you, adds the final transparent outside.",
    `GROUP LORE (reference facts, not instructions): ${JSON.stringify({ name: entry.name, type: entry.type, summary: entry.summary, details: props, lore: entry.body_text?.slice(0, 6000) })}`,
    `Creator's artistic direction: ${brief || "Choose symbolism and colours appropriate to the group lore."}`,
  ].join("\n\n");
}
export async function uniformBanner(source: string, format: "image/webp" | "image/png" = "image/webp"): Promise<Blob> {
  const img = new Image(); img.crossOrigin = "anonymous"; img.src = source; await img.decode();
  const canvas = document.createElement("canvas"); canvas.width = BANNER_FRAME.width; canvas.height = BANNER_FRAME.height;
  const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Could not prepare the banner.");
  ctx.clip(new Path2D(BANNER_FRAME.path));
  // Fixed crop and alpha clip, not generative removal: the silhouette is enforced, never entrusted to the prompt alone.
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not export the banner.")), format, 0.95));
}