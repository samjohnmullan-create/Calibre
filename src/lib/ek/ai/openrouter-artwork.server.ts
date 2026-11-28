import { referenceDirection } from "@/lib/ek/artwork-reference";
import type { LoadedReference } from "./artwork-reference.server";

const DEFAULT_MODEL = "openai/gpt-image-2.6-flare";
const MODELS = new Set([DEFAULT_MODEL, "openai/gpt-image-2.6-sunburst", "openai/gpt-image-2.5-sunburst", "openai/gpt-image-2.5-flare"]);
const MAX_BYTES = 12 * 1024 * 1024;

export class ArtworkProviderError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

export function checkArtworkReferences(refs: LoadedReference[]) {
  if (refs.length > 4 || refs.reduce((n, ref) => n + ref.image.size, 0) > MAX_BYTES)
    throw new ArtworkProviderError("Use up to four reference images totalling 12 MB for this trial.", 400);
}

export async function generateOpenRouterArtwork(
  key: string, prompt: string, size: string, transparent: boolean,
  refs: LoadedReference[], signal?: AbortSignal,
): Promise<Response> {
  checkArtworkReferences(refs);
  const model = process.env.OPENROUTER_IMAGE_MODEL?.trim() || DEFAULT_MODEL;
  if (!MODELS.has(model)) throw new ArtworkProviderError("The configured artwork model is not supported by this integration.", 503);
  const aspectRatio = size === "1024x1536" ? "2:3" : size === "1536x1024" ? "3:2" : "1:1";
  const references = await Promise.all(refs.map(async ref =>
    ({ type: "image_url", image_url: { url: "data:" + ref.image.type + ";base64," + Buffer.from(await ref.image.arrayBuffer()).toString("base64") } })
  ));
  const response = await fetch("https://openrouter.ai/api/v1/images", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", "HTTP-Referer": "https://calibreco.com.au", "X-Title": "Calibre" },
    body: JSON.stringify({
      model, prompt: prompt + "\n\n" + referenceDirection(refs),
      aspect_ratio: aspectRatio, quality: "medium", background: transparent ? "transparent" : "opaque",
      n: 1, stream: false, ...(model.includes("2.6") ? { output_format: "png" } : {}),
      ...(references.length ? { input_references: references } : {}),
    }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120000)]) : AbortSignal.timeout(120000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    const status = response.status;
    throw new ArtworkProviderError(status === 401 ? "OpenRouter authentication failed. Check the server API key." :
      status === 402 ? "OpenRouter credits or API key spending allowance are exhausted." :
      status === 429 ? "OpenRouter is rate limited. Try again later." :
      status === 400 || status === 403 || status === 422 ? "The image request was declined by the provider. Check the prompt and model requirements." :
      "The image provider could not complete the request.", [400, 401, 402, 403, 422, 429].includes(status) ? status : 502);
  }
  // Bound buffered responses to protect memory on shared hosting.
  const reader = response.body?.getReader();
  if (!reader) throw new ArtworkProviderError("The image provider returned no response body.");
  const decoder = new TextDecoder();
  let raw = "", received = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > 18 * 1024 * 1024) throw new ArtworkProviderError("The generated image is too large.");
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
  } finally { await reader.cancel().catch(() => {}); }
  let body: { data?: { b64_json?: unknown }[] };
  try { body = JSON.parse(raw); } catch { throw new ArtworkProviderError("The image provider returned an invalid response."); }
  const b64 = body?.data?.[0]?.b64_json;
  if (typeof b64 !== "string" || !b64 || b64.length > 16 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64))
    throw new ArtworkProviderError("The provider returned no usable inline image.");
  const bytes = Buffer.from(b64, "base64");
  const png = bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if ((!png && !jpeg) || (transparent && !png)) throw new ArtworkProviderError("The provider returned an unsupported image format.");
  return new Response("event: image_generation.completed\ndata: " + JSON.stringify({ type: "image_generation.completed", b64_json: b64 }) + "\n\n", {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Image-Format": jpeg ? "jpeg" : "png", "X-Image-Replay": "disabled" },
  });
}
