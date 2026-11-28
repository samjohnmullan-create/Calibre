import { createParser } from "eventsource-parser";
import { COVER_MODEL } from "@/lib/ek/artwork-generation";
import { referenceDirection } from "@/lib/ek/artwork-reference";
import type { LoadedReference } from "./artwork-reference.server";

export async function generateCover(key: string, prompt: string, size: string, references: LoadedReference[]) {
  if (references.length > 10) throw new Error("Seedream supports up to 10 reference images. Reduce this entry's artwork references before generating.");
  const images = await Promise.all(references.map(async (ref) => {
    const bytes = new Uint8Array(await ref.image.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return `data:${ref.image.type};base64,${btoa(binary)}`;
  }));
  return fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Lovable-AIG-SDK": "fetch" },
    body: JSON.stringify({ model: COVER_MODEL, input: {
      prompt: `${prompt}\n\n${referenceDirection(references)}`, size,
      ...(images.length ? { image: images } : {}),
    }, stream: true }),
  });
}

/** Relay keepalives unchanged; failed or incomplete paid streams refund once, never replay. */
export function coverStream(response: Response, onFailure: () => Promise<void>): Response {
  let completed = false;
  let failed = false;
  const decoder = new TextDecoder();
  const parser = createParser({ onEvent(event) {
    try {
      const payload = JSON.parse(event.data);
      const type = event.event || payload.type;
      if (type === "error" || payload.type === "error") failed = true;
      if (type === "image_generation.completed" && payload.b64_json) completed = true;
    } catch { /* keepalive or unrelated metadata */ }
  } });
  const body = response.body;
  if (!body) throw new Error("Spark returned no artwork stream.");
  const reader = body.getReader();
  let refunded = false;
  const refund = async () => { if (!refunded) { refunded = true; await onFailure(); } };
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const chunk = await reader.read();
        if (chunk.done) {
          parser.feed(decoder.decode());
          if (!completed || failed) await refund();
          controller.close();
          return;
        }
        parser.feed(decoder.decode(chunk.value, { stream: true }));
        if (failed) await refund();
        controller.enqueue(chunk.value);
      } catch (error) { await refund(); controller.error(error); }
    },
    async cancel() { await reader.cancel(); if (!completed || failed) await refund(); },
  });
  return new Response(stream, { status: response.status, headers: {
    "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform",
    "X-Image-Format": "jpeg", "X-Image-Replay": "disabled",
  } });
}