import { referenceDirection } from "@/lib/ek/artwork-reference";
import type { LoadedReference } from "./artwork-reference.server";

export const clothingModel = "openai/gpt-image-2.5-sunburst";
export function generateClothing(key: string, image: Blob, prompt: string, stream: boolean, references: LoadedReference[] = [], quality: "medium" | "high" = "high") {
  const form = new FormData();
  form.set("model", clothingModel);
  form.append("image[]", image, "base-figure.webp");
  for (const [i, ref] of references.entries()) form.append("image[]", ref.image, `reference-${i + 2}.${ref.image.type === "image/webp" ? "webp" : ref.image.type === "image/jpeg" ? "jpg" : "png"}`);
  form.set("prompt", `${referenceDirection([{ path: "base", label: "Original base figure: keep pose, proportions and alignment exact" }, ...references])}\n\n${prompt}\n\nReference 1 is always the base figure. All additional references provide colours, markings and material cues only. Do not alter the base pose or copy clothing into the base layer.`);
  form.set("size", "auto");
  form.set("quality", quality);
  form.set("background", "transparent");
  form.set("output_format", "png");
  if (stream) { form.set("stream", "true"); form.set("partial_images", "1"); }
  return fetch("https://ai.gateway.lovable.dev/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${key}`, "X-Lovable-AIG-SDK": "fetch" }, body: form });
}