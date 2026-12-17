import {atlasRenderReceiptSchema,type AtlasRenderReceipt} from "@/lib/ek/atlas-render-receipt";
import { createParser } from "eventsource-parser";
import { flushSync } from "react-dom";
import {toast} from "sonner";
import { withWakeLock } from "@/lib/ek/wake-lock";

export async function imageResponseError(response: Response): Promise<string> {
  const fallback = `Spark image generation failed (${response.status}).`;
  const contentType = response.headers.get("Content-Type") ?? "";
  if (/html/i.test(contentType)) return fallback + " The server returned an error page.";
  const raw = (await response.text().catch(() => "")).trim();
  if(response.status===413&&raw.includes("FUNCTION_PAYLOAD_TOO_LARGE"))return "The server rejected the oversized image request. Refresh the workspace and try again.";
  if (!raw || /<\s*(?:!doctype|html|head|body|script|style)\b/i.test(raw)) return fallback;
  if (/json/i.test(contentType)) {
    try { const parsed = JSON.parse(raw); const message = parsed?.error?.message ?? parsed?.message ?? parsed?.error; return typeof message === "string" && message.length <= 500 && !/<[^>]*>/.test(message) ? message : fallback; } catch { return fallback; }
  }
  return raw.length <= 500 && !/<[^>]*>/.test(raw) ? raw : fallback;
}

type ImagePayload = { type?: string; b64_json?: string; error?: { message?: string } };

export function streamImage(
  endpoint: string,
  input: Record<string, unknown> | FormData,
  onFrame: (dataUrl: string, isFinal: boolean) => void,
  signal?: AbortSignal,
  headers?: HeadersInit,
  onReceipt?: (receipt:AtlasRenderReceipt)=>void,
): Promise<void> {
  return withWakeLock(() => runStream(endpoint, input, onFrame, signal, headers, onReceipt));
}

async function runStream(
  endpoint: string,
  input: Record<string, unknown> | FormData,
  onFrame: (dataUrl: string, isFinal: boolean) => void,
  signal?: AbortSignal,
  headers?: HeadersInit,
  onReceipt?: (receipt:AtlasRenderReceipt)=>void,
): Promise<void> {
  const send = (stream: boolean) => {
    signal?.throwIfAborted();
    const requestHeaders = new Headers(headers);
    let body: FormData | string;
    if (input instanceof FormData) {
      const form = new FormData();
      input.forEach((value, name) => form.append(name, value));
      form.set("stream", String(stream));
      if (!stream) form.delete("partial_images");
      body = form;
      requestHeaders.delete("Content-Type");
    } else {
      const payload: Record<string, unknown> = { ...input, stream };
      if (!stream) delete payload["partial_images"];
      body = JSON.stringify(payload);
      requestHeaders.set("Content-Type", "application/json");
    }
    return fetch(endpoint, { method: "POST", headers: requestHeaders, body, signal: signal ?? null });
  };
  const res = await send(true);
  if (!res.ok || !res.body) {
    throw new Error(await imageResponseError(res));
  }

  if (/html/i.test(res.headers.get("Content-Type") ?? "")) throw new Error("Spark returned a web page instead of an image. Please try again.");
  const noReplay = endpoint === "/api/generate-figure" || endpoint === "/api/generate-clothing" || endpoint === "/api/generate-map";
  let sawCompleted = false;
  const format = res.headers.get("X-Image-Format");
  const imageType = format === "jpeg" ? "image/jpeg" : format === "webp" ? "image/webp" : "image/png";
  let sawAnyEvent = false;
  let streamError: string | undefined;
  const parser = createParser({
    onEvent(event) {
      if(event.event==="atlas.render_receipt"&&onReceipt&&endpoint==="/api/generate-map"){
        try{const checked=atlasRenderReceiptSchema.safeParse(JSON.parse(event.data));if(checked.success)onReceipt(checked.data);}catch{/* A diagnostic event must never block the image. */}
        return;
      }
      let payload: ImagePayload | undefined;
      try {
        payload = JSON.parse(event.data) as ImagePayload;
      } catch {
        payload = undefined;
      }
      if (event.event === "error" || payload?.type === "error") {
        sawAnyEvent = true;
        streamError = payload?.error?.message ?? "Image generation failed";
        return;
      }
      const type = event.event || payload?.type;
      if (
        type !== "image_generation.partial_image" &&
        type !== "image_generation.completed" &&
        type !== "image_edit.partial_image" &&
        type !== "image_edit.completed"
      )
        return;
      sawAnyEvent = true;
      if (!payload?.b64_json) {
        streamError = "Image event contained no image";
        return;
      }
      const b64 = payload.b64_json;
      const isFinal = type === "image_generation.completed" || type === "image_edit.completed";
      // React batches callbacks from coalesced SSE events unless each frame is committed here.
      flushSync(() => onFrame(`data:${imageType};base64,${b64}`, isFinal));
      if (isFinal) sawCompleted = true;
    },
  });
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    while (true) {
      let chunk: ReadableStreamReadResult<string>;
      try {
        chunk = await reader.read();
      } catch (error) {
        if (signal?.aborted || sawAnyEvent || (error instanceof Error && error.name === "AbortError")) throw error;
        break;
      }
      if (chunk.done) break;
      parser.feed(chunk.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  signal?.throwIfAborted();
  if (streamError) throw new Error(streamError);
  if (!sawAnyEvent) {
    if (noReplay || res.headers.get("X-Image-Replay") === "disabled") throw new Error("Spark image generation did not finish. No automatic retry was sent.");
    const replay = await send(false);
    if (!replay.ok) {
      throw new Error(await imageResponseError(replay));
    }
    const json = (await replay.json()) as { data?: { b64_json?: string }[] };
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) throw new Error("Image generation returned no image");
    onFrame(`data:image/png;base64,${b64}`, true);
    return;
  }
  if (!sawCompleted) throw new Error("Image stream ended without a completed event");
  if(res.headers.get("X-Spark-Prompt-Mode")==="compact")toast.info("Spark used a compact image brief", {description:"The selected engine needs shorter prompts. Optional lore was condensed; your saved lore is unchanged."});
}
