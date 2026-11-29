import { getPortraitModel } from "./portrait-models";
import { portraitLoras, type PortraitLoraSelection } from "./portrait-loras";
import { randomUUID, randomInt } from "node:crypto";
import type { LoadedReference } from "./artwork-reference.server";
import { ArtworkProviderError } from "./openrouter-artwork.server";

type NodeRef = [string, number];
type Workflow = Record<string, { class_type: string; inputs: Record<string, unknown> }>;
export const portraitCheckpoints = {
  realvisxl: "RealVisXL_V5.0_fp16.safetensors",
  cyberrealistic: "CyberRealisticXLPlay_V5.7.safetensors",
  nightvision: "nightvisionxl_V900.safetensors",
  albedobase: "albedobaseXL_v12.safetensors",
  "flux-schnell": "flux1-schnell-fp8.safetensors",
} as const;
export type PortraitModel = keyof typeof portraitCheckpoints;
const MAX_REFERENCE_BYTES = 6 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([137,80,78,71,13,10,26,10]);

// Calibre worker passed reference-conditioning smoke tests. Explicit false disables routing.
const portraitEndpoint = () => (process.env.SPARK_RUNPOD_PORTRAIT_ENDPOINT ?? "qivsl84stixz8x").trim();
export function portraitRunpodAvailable(refs: LoadedReference[]): boolean {
  return process.env.SPARK_RUNPOD_PORTRAITS !== "false" &&
    Boolean(process.env.RUNPOD_API_KEY?.trim()) &&
    /^[a-zA-Z0-9_-]+$/.test(portraitEndpoint()) &&
    refs.length <= 4 &&
    refs.reduce((sum, ref) => sum + ref.image.size, 0) <= MAX_REFERENCE_BYTES;
}

export function buildPortraitWorkflow(prompt: string, filenames: string[], strength: number, seed: number, portraitModel: PortraitModel = "realvisxl", wardrobeOverride = false, loras: PortraitLoraSelection[] = [], quality: "draft" | "standard" = "standard"): Workflow {
  const capability = getPortraitModel(portraitModel);
  if (!capability || (filenames.length && !capability.references) || (loras.length && !capability.loras)) throw new ArtworkProviderError("The selected model does not support these references or enhancements.",400);
  const flux = capability.family === "flux";
  const workflow: Workflow = {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: portraitCheckpoints[portraitModel] } },
    "2": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["1", 1] } },
    "3": { class_type: "CLIPTextEncode", inputs: { text: "waxy surfaces, plastic textures, unintended anatomical distortion, inconsistent lighting, watermark, unwanted text", clip: ["1", 1] } },
    "4": { class_type: flux ? "EmptySD3LatentImage" : "EmptyLatentImage", inputs: { width: quality === "draft" ? 640 : 832, height: quality === "draft" ? 960 : 1248, batch_size: 1 } },
    "5": { class_type: "KSampler", inputs: { seed, steps: flux ? 4 : quality === "draft" ? 16 : 30, cfg: flux ? 1 : 5.5, sampler_name: flux ? "euler" : "dpmpp_2m", scheduler: flux ? "simple" : "karras", denoise: 1, model: ["1", 0], positive: ["2", 0], negative: ["3", 0], latent_image: ["4", 0] } },
    "6": { class_type: "VAEDecode", inputs: { samples: ["5", 0], vae: ["1", 2] } },
    "7": { class_type: "SaveImage", inputs: { images: ["6", 0], filename_prefix: "spark-portrait" } },
  };
  if (flux) workflow["3"].inputs.text = "";
  let baseModel: NodeRef = ["1", 0], clip: NodeRef = ["1", 1];
  loras.forEach((selected, i) => {
    const item = portraitLoras.find(l => l.id === selected.id);
    if (!item || item.family !== capability.family || !Number.isFinite(selected.strength) || selected.strength < 0.1 || selected.strength > 1) throw new Error("Invalid portrait LoRA");
    const id = String(100 + i);
    workflow[id] = flux ? { class_type: "LoraLoaderModelOnly", inputs: { model: baseModel, lora_name: item.file, strength_model: selected.strength } } : { class_type: "LoraLoader", inputs: { model: baseModel, clip, lora_name: item.file, strength_model: selected.strength, strength_clip: selected.strength } };
    baseModel = [id, 0]; if (!flux) clip = [id, 1];
    if (item.trigger) workflow["2"].inputs.text = String(workflow["2"].inputs.text) + ", " + item.trigger;
  });
  workflow["2"].inputs.clip = clip; workflow["3"].inputs.clip = clip; workflow["5"].inputs.model = baseModel;
  if (!filenames.length) return workflow;
  workflow["20"] = { class_type: "IPAdapterUnifiedLoader", inputs: { model: baseModel, preset: "PLUS (high strength)" } };
  let model: NodeRef = ["20", 0];
  // Apply each reference independently so full-body and portrait images need not be cropped to a common aspect ratio.
  filenames.forEach((filename, index) => {
    const load = String(30 + index * 2), apply = String(31 + index * 2);
    workflow[load] = { class_type: "LoadImage", inputs: { image: filename } };
    workflow[apply] = { class_type: "IPAdapterAdvanced", inputs: { model, ipadapter: ["20", 1], image: [load, 0], weight: Math.max(0.05, Math.min(wardrobeOverride ? 0.35 : 1, strength / 100)) * (index === 0 ? 1 : 0.6) / Math.sqrt(filenames.length), weight_type: "linear", combine_embeds: "concat", start_at: 0, end_at: wardrobeOverride ? 0.45 : 0.65, embeds_scaling: "V only" } };
    model = [apply, 0];
  });
  workflow["5"].inputs.model = model;
  return workflow;
}

export async function portraitPayload(prompt: string, refs: LoadedReference[], strength: number, portraitModel: PortraitModel, wardrobeOverride: boolean, webhook?: string, loras: PortraitLoraSelection[] = [], quality: "draft" | "standard" = "standard") {
  const prefix = randomUUID();
  const images = await Promise.all(refs.map(async (ref, i) => ({
    name: prefix + "-" + i + (ref.image.type === "image/jpeg" ? ".jpg" : ref.image.type === "image/webp" ? ".webp" : ".png"),
    image: Buffer.from(await ref.image.arrayBuffer()).toString("base64"),
  })));
  const workflow = buildPortraitWorkflow(prompt, images.map(i => i.name), strength, randomInt(0, 2 ** 32), portraitModel, wardrobeOverride, loras, quality);
  const payload = JSON.stringify({ input: { workflow, images }, ...(webhook ? { webhook } : {}), policy: { ttl: webhook ? 86400000 : 900000, executionTimeout: 720000 } });
  if (Buffer.byteLength(payload) > 9 * 1024 * 1024) throw new ArtworkProviderError("Portrait reference payload is too large.", 400);
  return payload;
}
export { portraitEndpoint };

type Job = { id?: string; status?: string; output?: { images?: { type?: string; data?: string }[]; error?: unknown } };
export async function generateRunpodPortrait(prompt: string, refs: LoadedReference[], strength: number, signal: AbortSignal, portraitModel: PortraitModel = "realvisxl", wardrobeOverride = false, loras: PortraitLoraSelection[] = [], quality: "draft" | "standard" = "standard"): Promise<Response> {
  if (!portraitRunpodAvailable(refs)) throw new ArtworkProviderError("Runpod portrait routing is unavailable.", 503);
  const endpoint = "https://api.runpod.ai/v2/" + portraitEndpoint();
  const headers = { Authorization: "Bearer " + process.env.RUNPOD_API_KEY!.trim(), "Content-Type": "application/json" };
  const payload = await portraitPayload(prompt, refs, strength, portraitModel, wardrobeOverride, undefined, loras, quality);
  let jobId: string | undefined;
  const deadline = Date.now() + 540000;
  const requestSignal = () => AbortSignal.any([signal, AbortSignal.timeout(15000)]);
  try {
    const submitted = await fetch(endpoint + "/run", { method: "POST", headers, body: payload, signal: requestSignal() });
    if (!submitted.ok) { await submitted.body?.cancel().catch(() => {}); throw new ArtworkProviderError("Runpod portrait submission returned HTTP " + submitted.status + ". Check provider activity before retrying."); }
    let job = await submitted.json() as Job;
    if (!job.id || !/^[a-zA-Z0-9-]{1,100}$/.test(job.id)) throw new ArtworkProviderError("Runpod did not confirm the portrait job. Check provider activity before retrying.");
    jobId = job.id;
    while (job.status === "IN_QUEUE" || job.status === "IN_PROGRESS") {
      signal.throwIfAborted();
      if (Date.now() >= deadline) throw new ArtworkProviderError("Portrait generation timed out. Check Runpod job " + jobId + " before retrying.", 504);
      await new Promise(resolve => setTimeout(resolve, 3000));
      const status = await fetch(endpoint + "/status/" + jobId, { headers, signal: requestSignal() });
      if (!status.ok) { await status.body?.cancel().catch(() => {}); if (status.status === 429 || status.status >= 500) continue; throw new ArtworkProviderError("Could not read Runpod portrait status."); }
      job = await status.json() as Job;
      if (job.id !== jobId) throw new ArtworkProviderError("Unexpected Runpod job response.");
    }
    const image = job.output?.images?.[0];
    const b64 = image?.data;
    if (job.status !== "COMPLETED" || image?.type !== "base64" || typeof b64 !== "string" || b64.length > 16 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || !Buffer.from(b64.slice(0, 16), "base64").subarray(0,8).equals(PNG_SIGNATURE)) {
      throw new ArtworkProviderError("Runpod portrait failed or returned an invalid image. Job " + jobId + ".");
    }
    return new Response("event: image_generation.completed\ndata: " + JSON.stringify({ type: "image_generation.completed", b64_json: b64 }) + "\n\n", { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Image-Format": "png", "X-Image-Replay": "disabled", "X-Spark-Provider": "runpod-" + portraitModel } });
  } catch (error) {
    if (jobId) await fetch(endpoint + "/cancel/" + jobId, { method: "POST", headers, signal: AbortSignal.timeout(5000) }).then(r => r.body?.cancel()).catch(() => {});
    throw error instanceof ArtworkProviderError ? error : new ArtworkProviderError("Runpod portrait request interrupted. Check provider activity before retrying.");
  }
}
