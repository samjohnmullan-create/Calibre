import { referenceDirection } from "@/lib/ek/artwork-reference";
import type { LoadedReference } from "./artwork-reference.server";

export const bannerModel = "openai/gpt-image-2.5-sunburst";
/** Small transparent map stamps use the cheaper, faster image model. */
export const tokenModel = "openai/gpt-image-2.5-flare";
function generate(apiKey: string, prompt: string, size: string, quality: string, background: string, stream: boolean, references: LoadedReference[], model = bannerModel) {
  const headers = { Authorization: `Bearer ${apiKey}`, "X-Lovable-AIG-SDK": "fetch" };
  if (references.length) {
    const form = new FormData();
    form.set("model", model); form.set("prompt", `${prompt}\n\n${referenceDirection(references)}`);
    form.set("size", size); form.set("quality", quality); form.set("background", background); form.set("output_format", "png");
    for (const [i, ref] of references.entries()) form.append("image[]", ref.image, `reference-${i + 1}.${ref.image.type === "image/jpeg" ? "jpg" : ref.image.type === "image/webp" ? "webp" : "png"}`);
    if (stream) { form.set("stream", "true"); form.set("partial_images", "1"); }
    return fetch("https://ai.gateway.lovable.dev/v1/images/edits", { method: "POST", headers, body: form });
  }
  return fetch("https://ai.gateway.lovable.dev/v1/images/generations", { method: "POST", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ model, prompt, size, quality, background, output_format: "png", ...(stream ? { stream: true, partial_images: 1 } : {}) }) });
}
export function generateBanner(apiKey: string, prompt: string, stream: boolean, references: LoadedReference[] = [], quality: "medium" | "high" = "high") {
  return generate(apiKey, prompt, "1024x1024", quality, "opaque", stream, references);
}
export function generateFigure(apiKey: string, prompt: string, stream: boolean, references: LoadedReference[] = [], quality: "medium" | "high" = "high") {
  return generate(apiKey, prompt, "1024x1536", quality, "transparent", stream, references);
}
/** Lite tokens use the fast model; Thinking tokens use the detailed model at high quality. */
export const tokenModelFor = (mode: "lite" | "thinking") => (mode === "thinking" ? bannerModel : tokenModel);
export function generateToken(apiKey: string, prompt: string, stream: boolean, references: LoadedReference[] = [], mode: "lite" | "thinking" = "lite") {
  return generate(apiKey, prompt, "1024x1024", mode === "thinking" ? "high" : "medium", "transparent", stream, references, tokenModelFor(mode));
}
/** Size and transparency remain derived from the entry's artwork kind, not references. */
export function generateArtwork(apiKey: string, prompt: string, size: string, transparent: boolean, stream: boolean, references: LoadedReference[] = [], quality: "medium" | "high" = "high") {
  return generate(apiKey, prompt, size, quality, transparent ? "transparent" : "opaque", stream, references);
}
