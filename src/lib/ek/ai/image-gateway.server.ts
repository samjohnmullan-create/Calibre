// Lovable AI image calls (server-only). Streams SSE straight through to the browser.
export const imageSettings = { baseURL: "https://ai.gateway.lovable.dev", model: "openai/gpt-image-2.5-sunburst" };

export function generateImage(apiKey: string, prompt: string, size: string, stream: boolean, quality: "medium" | "high" = "high") {
  return fetch(`${imageSettings.baseURL}/v1/images/generations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "X-Lovable-AIG-SDK": "fetch" },
    body: JSON.stringify({ model: imageSettings.model, prompt, size, quality, ...(stream ? { stream: true, partial_images: 1 } : {}) }),
  });
}

export function editImage(apiKey: string, prompt: string, image: File, size: string, stream: boolean, quality: "medium" | "high" = "high") {
  const form = new FormData();
  form.set("model", imageSettings.model); form.set("prompt", prompt); form.set("size", size); form.set("quality", quality);
  form.append("image", image);
  if (stream) { form.set("stream", "true"); form.set("partial_images", "1"); }
  return fetch(`${imageSettings.baseURL}/v1/images/edits`, { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "X-Lovable-AIG-SDK": "fetch" }, body: form });
}
