import { compileModelPrompt } from "./model-prompt";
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
  "flux-dev": "flux1-dev.safetensors",
} as const;
export type PortraitModel = keyof typeof portraitCheckpoints;
// Photoreal path only: steer away from painted and illustrated renderings as well as artefacts.
export const PORTRAIT_NEGATIVE = "painting, painterly, illustration, drawing, digital art, concept art, brush strokes, cartoon, anime, 3d render, waxy surfaces, plastic textures, unintended anatomical distortion, inconsistent lighting, watermark, unwanted text";
const MAX_REFERENCE_BYTES = 6 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([137,80,78,71,13,10,26,10]);

// Calibre worker passed reference-conditioning smoke tests. Explicit false disables routing.
const ENDPOINT_ID = /^[a-zA-Z0-9_-]+$/;
const portraitEndpoint = (model: PortraitModel = "realvisxl") => (
  model === "flux-dev"
    ? (process.env.SPARK_RUNPOD_FLUX_ENDPOINT ?? "h9kdaok8xww8x2")
    : (process.env.SPARK_RUNPOD_PORTRAIT_ENDPOINT ?? "qivsl84stixz8x")
).trim();
export function portraitRunpodAvailable(refs: LoadedReference[]): boolean {
  return process.env.SPARK_RUNPOD_PORTRAITS !== "false" &&
    Boolean(process.env.RUNPOD_API_KEY?.trim()) &&
    ENDPOINT_ID.test(portraitEndpoint()) &&
    ENDPOINT_ID.test(portraitEndpoint("flux-dev")) &&
    refs.length <= 4 &&
    refs.reduce((sum, ref) => sum + ref.image.size, 0) <= MAX_REFERENCE_BYTES;
}

function applyPortraitLoras(workflow: Workflow, capability: NonNullable<ReturnType<typeof getPortraitModel>>, loras: PortraitLoraSelection[], model: NodeRef, clip: NodeRef, promptNode: string) {
  let baseModel = model, baseClip = clip;
  loras.forEach((selected, i) => {
    const item = portraitLoras.find(l => l.id === selected.id);
    if (!item || item.family !== capability.family || !Number.isFinite(selected.strength) || selected.strength < 0.1 || selected.strength > 1) throw new Error("Invalid portrait LoRA");
    const id = String(100 + i);
    workflow[id] = capability.family === "flux"
      ? { class_type: "LoraLoaderModelOnly", inputs: { model: baseModel, lora_name: item.file, strength_model: selected.strength } }
      : { class_type: "LoraLoader", inputs: { model: baseModel, clip: baseClip, lora_name: item.file, strength_model: selected.strength, strength_clip: selected.strength } };
    baseModel = [id, 0];
    if (capability.family !== "flux") baseClip = [id, 1];
    if (item.trigger) workflow[promptNode].inputs.text = String(workflow[promptNode].inputs.text) + ", " + item.trigger;
  });
  return { model: baseModel, clip: baseClip };
}

// Official FLUX.1 Redux weights for StyleModelApply (ComfyUI 0.34 built-in nodes). Not baked into
// runpod/worker-comfyui:5.10.0-flux1-dev; flux-dev-start.sh fetches them on demand. Redux uses the public Comfy-Org package.
// PuLID-FLUX is not wired: it needs custom nodes and InsightFace weights this image does not ship.
export const fluxReduxAssets = {
  style: { filename: "flux1-redux-dev.safetensors", directory: "style_models", url: "https://huggingface.co/Comfy-Org/Flux1-Redux-Dev/resolve/f814ed6/flux1-redux-dev.safetensors", sha256: "a1b3bdcb4bdc58ce04874b9ca776d61fc3e914bb6beab41efb63e4e2694dca45" },
  clipVision: { filename: "sigclip_vision_patch14_384.safetensors", directory: "clip_vision", url: "https://huggingface.co/Comfy-Org/sigclip_vision_384/resolve/main/sigclip_vision_patch14_384.safetensors", sha256: "1fee501deabac72f0ed17610307d7131e3e9d1e838d0363aa3c2b97a6e03fb33" },
} as const;

// Shared by SDXL IP-Adapter and FLUX Redux. Full-body cap is applied by the API before this runs.
// Clothing images stay in the stack but are downweighted so outfit refs do not dominate identity.
export function referenceWeight(index: number, count: number, strength: number, wardrobeOverride: boolean, label = ""): number {
  const base = Math.max(0.05, Math.min(wardrobeOverride ? 0.35 : 1, strength / 100));
  const rank = index === 0 ? 1 : 0.6;
  const kind = /^clothing$/i.test(label.trim()) ? 0.35 : 1;
  return base * rank * kind / Math.sqrt(count);
}

// Low reference strengths prioritize the requested scene over the reference composition.
// At 40% one primary image uses the GPU-tested attention bias of 0.01.
export function fluxReferenceSettings(index: number, count: number, strength: number, wardrobeOverride: boolean, label = "") {
  const weight = referenceWeight(index, count, strength, wardrobeOverride, label);
  return wardrobeOverride || strength <= 40
    ? { strength: Math.max(0.001, weight * 0.025), strength_type: "attn_bias" as const }
    : { strength: weight, strength_type: "multiply" as const };
}

// FLUX.1-dev text-to-image graph (ComfyUI's UNET-based dev example) on the dedicated FLUX worker.
// Differs from spark-admin.functions.ts fluxSchnellWorkflow: dev weights, ModelSamplingFlux, FluxGuidance 3.5,
// "simple" scheduler and 10 steps instead of Schnell's 4. Selected LoRAs chain onto the UNET before ModelSamplingFlux,
// whose output feeds both the guider and the scheduler. The NSFW FLUX LoRAs are trained on FLUX.1-dev.
// Optional character refs use official FLUX Redux (StyleModelApply) on the conditioning after FluxGuidance.
export type PortraitQuality = "draft" | "standard";

// Draft quality only reduces the latent to 640×960, matching the SDXL draft size; steps stay at 10.
function buildFluxPortraitWorkflow(prompt: string, seed: number, capability: NonNullable<ReturnType<typeof getPortraitModel>>, loras: PortraitLoraSelection[], quality: PortraitQuality = "standard", filenames: string[] = [], strength = 50, wardrobeOverride = false, labels: string[] = []): Workflow {
  const width = quality === "draft" ? 640 : 832;
  const height = quality === "draft" ? 960 : 1248;
  const workflow: Workflow = {
    "5": { class_type: "EmptyLatentImage", inputs: { width, height, batch_size: 1 } },
    "6": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["11", 0] } },
    "8": { class_type: "VAEDecode", inputs: { samples: ["13", 0], vae: ["10", 0] } },
    "9": { class_type: "SaveImage", inputs: { filename_prefix: "spark-portrait", images: ["8", 0] } },
    "10": { class_type: "VAELoader", inputs: { vae_name: "ae.safetensors" } },
    "11": { class_type: "DualCLIPLoader", inputs: { clip_name1: "t5xxl_fp8_e4m3fn.safetensors", clip_name2: "clip_l.safetensors", type: "flux" } },
    "12": { class_type: "UNETLoader", inputs: { unet_name: portraitCheckpoints["flux-dev"], weight_dtype: "fp8_e4m3fn" } },
    "13": { class_type: "SamplerCustomAdvanced", inputs: { noise: ["25", 0], guider: ["22", 0], sampler: ["16", 0], sigmas: ["17", 0], latent_image: ["5", 0] } },
    "16": { class_type: "KSamplerSelect", inputs: { sampler_name: "euler" } },
    "17": { class_type: "BasicScheduler", inputs: { scheduler: "simple", steps: 10, denoise: 1, model: ["30", 0] } },
    "22": { class_type: "BasicGuider", inputs: { model: ["30", 0], conditioning: ["26", 0] } },
    "25": { class_type: "RandomNoise", inputs: { noise_seed: seed } },
    "26": { class_type: "FluxGuidance", inputs: { guidance: 3.5, conditioning: ["6", 0] } },
    "30": { class_type: "ModelSamplingFlux", inputs: { model: ["12", 0], max_shift: 1.15, base_shift: 0.5, width, height } },
  };
  const chained = applyPortraitLoras(workflow, capability, loras, ["12", 0], ["11", 0], "6");
  workflow["30"].inputs.model = chained.model;
  if (!filenames.length) return workflow;
  if (filenames.some(f => !/^[a-zA-Z0-9_.-]+$/.test(f) || f.includes(".."))) throw new ArtworkProviderError("Invalid reference filename.", 400);
  workflow["40"] = { class_type: "CLIPVisionLoader", inputs: { clip_name: fluxReduxAssets.clipVision.filename } };
  workflow["41"] = { class_type: "StyleModelLoader", inputs: { style_model_name: fluxReduxAssets.style.filename } };
  let conditioning: NodeRef = ["26", 0];
  filenames.forEach((filename, index) => {
    const load = String(50 + index * 3), encode = String(51 + index * 3), apply = String(52 + index * 3);
    workflow[load] = { class_type: "LoadImage", inputs: { image: filename } };
    workflow[encode] = { class_type: "CLIPVisionEncode", inputs: { clip_vision: ["40", 0], image: [load, 0], crop: "center" } };
    workflow[apply] = { class_type: "StyleModelApply", inputs: { conditioning, style_model: ["41", 0], clip_vision_output: [encode, 0], ...fluxReferenceSettings(index, filenames.length, strength, wardrobeOverride, labels[index] ?? "") } };
    conditioning = [apply, 0];
  });
  workflow["22"].inputs.conditioning = conditioning;
  return workflow;
}

export function buildPortraitWorkflow(prompt: string, filenames: string[], strength: number, seed: number, portraitModel: PortraitModel = "realvisxl", wardrobeOverride = false, loras: PortraitLoraSelection[] = [], quality: PortraitQuality = "standard", labels: string[] = []): Workflow {
  const capability = getPortraitModel(portraitModel);
  if (!capability || (filenames.length && !capability.references) || (loras.length && !capability.loras)) throw new ArtworkProviderError("The selected model does not support these references or enhancements.",400);
  if (capability.family === "flux") return buildFluxPortraitWorkflow(prompt, seed, capability, loras, quality, filenames, strength, wardrobeOverride, labels);
  const workflow: Workflow = {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: portraitCheckpoints[portraitModel] } },
    "2": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["1", 1] } },
    "3": { class_type: "CLIPTextEncode", inputs: { text: PORTRAIT_NEGATIVE, clip: ["1", 1] } },
    "4": { class_type: "EmptyLatentImage", inputs: { width: quality === "draft" ? 640 : 832, height: quality === "draft" ? 960 : 1248, batch_size: 1 } },
    "5": { class_type: "KSampler", inputs: { seed, steps: quality === "draft" ? 16 : 30, cfg: 5.5, sampler_name: "dpmpp_2m", scheduler: "karras", denoise: 1, model: ["1", 0], positive: ["2", 0], negative: ["3", 0], latent_image: ["4", 0] } },
    "6": { class_type: "VAEDecode", inputs: { samples: ["5", 0], vae: ["1", 2] } },
    "7": { class_type: "SaveImage", inputs: { images: ["6", 0], filename_prefix: "spark-portrait" } },
  };
  const chained = applyPortraitLoras(workflow, capability, loras, ["1", 0], ["1", 1], "2");
  workflow["2"].inputs.clip = chained.clip; workflow["3"].inputs.clip = chained.clip; workflow["5"].inputs.model = chained.model;
  if (!filenames.length) return workflow;
  workflow["20"] = { class_type: "IPAdapterUnifiedLoader", inputs: { model: chained.model, preset: "PLUS (high strength)" } };
  let model: NodeRef = ["20", 0];
  // Apply each reference independently so full-body and portrait images need not be cropped to a common aspect ratio.
  filenames.forEach((filename, index) => {
    const load = String(30 + index * 2), apply = String(31 + index * 2);
    workflow[load] = { class_type: "LoadImage", inputs: { image: filename } };
    workflow[apply] = { class_type: "IPAdapterAdvanced", inputs: { model, ipadapter: ["20", 1], image: [load, 0], weight: referenceWeight(index, filenames.length, strength, wardrobeOverride, labels[index] ?? ""), weight_type: "linear", combine_embeds: "concat", start_at: 0, end_at: wardrobeOverride ? 0.45 : 0.65, embeds_scaling: "V only" } };
    model = [apply, 0];
  });
  workflow["5"].inputs.model = model;
  return workflow;
}

// The worker fetches missing LoRA weights into /comfyui/models/loras/<file> before ComfyUI runs.
// SDXL: ops/runpod/character-art-start.sh. FLUX.1-dev: ops/runpod/flux-dev-start.sh on the dedicated FLUX worker.
export type LoraDownload = { name: string; url: string; sha256?: string };
export function loraDownloads(loras: PortraitLoraSelection[]): LoraDownload[] {
  return loras.flatMap(selected => {
    const item = portraitLoras.find(l => l.id === selected.id);
    if (!item) return [];
    const sha256 = "sha256" in item ? item.sha256 : undefined;
    return [{ name: item.file, url: item.url, ...(sha256 ? { sha256 } : {}) }];
  });
}
// Worker download failures start with "Calibre"; show them instead of a generic failure.
function errorText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["error", "message", "detail"]) {
      if (typeof record[key] === "string" && record[key].trim()) return record[key];
    }
    try { return JSON.stringify(value); } catch { return ""; }
  }
  return "";
}
export function workerError(job: { error?: unknown; output?: { error?: unknown } }): string | null {
  for (const value of [job.output?.error, job.error]) {
    const text = errorText(value).replace(/\s+/g, " ").trim();
    if (!text) continue;
    const match = /Calibre (?:LoRA|checkpoint|reference model) [^\n"]{0,300}/.exec(text);
    if (match) return match[0];
    return text.slice(0, 300);
  }
  return null;
}

export function previewRunpodPortraitPrompt(prompt: string, model: PortraitModel, loras: PortraitLoraSelection[]): string {
  const compiled = compileModelPrompt(prompt, model);
  const triggers = loras.map((selected) => portraitLoras.find((item) => item.id === selected.id)?.trigger).filter(Boolean);
  return [compiled, ...triggers].join(", ");
}

export async function portraitPayload(prompt: string, refs: LoadedReference[], strength: number, portraitModel: PortraitModel, wardrobeOverride: boolean, webhook?: string, loras: PortraitLoraSelection[] = [], quality: PortraitQuality = "standard") {
  const prefix = randomUUID();
  const images = await Promise.all(refs.map(async (ref, i) => ({
    name: prefix + "-" + i + (ref.image.type === "image/jpeg" ? ".jpg" : ref.image.type === "image/webp" ? ".webp" : ".png"),
    image: Buffer.from(await ref.image.arrayBuffer()).toString("base64"),
  })));
  const workflow = buildPortraitWorkflow(compileModelPrompt(prompt,portraitModel), images.map(i => i.name), strength, randomInt(0, 2 ** 32), portraitModel, wardrobeOverride, loras, quality, refs.map(r => r.label));
  const downloads = loraDownloads(loras);
  // First-time LoRA or FLUX Redux/SigCLIP fetches run inside the worker handler; give the job and the poller room.
  const fluxRefs = portraitModel === "flux-dev" && refs.length > 0;
  const payload = JSON.stringify({ input: { workflow, images, ...(downloads.length ? { loras: downloads } : {}) }, ...(webhook ? { webhook } : {}), policy: { ttl: webhook ? 86400000 : 900000, executionTimeout: (downloads.length || fluxRefs) ? 1800000 : 720000 } });
  if (Buffer.byteLength(payload) > 9 * 1024 * 1024) throw new ArtworkProviderError("Portrait reference payload is too large.", 400);
  return payload;
}
export { portraitEndpoint };

type Job = { id?: string; status?: string; error?: unknown; output?: { images?: { type?: string; data?: string }[]; error?: unknown } };
export async function generateRunpodPortrait(prompt: string, refs: LoadedReference[], strength: number, signal: AbortSignal, portraitModel: PortraitModel = "realvisxl", wardrobeOverride = false, loras: PortraitLoraSelection[] = [], quality: PortraitQuality = "standard"): Promise<Response> {
  if (!portraitRunpodAvailable(refs)) throw new ArtworkProviderError("Runpod portrait routing is unavailable.", 503);
  const endpoint = "https://api.runpod.ai/v2/" + portraitEndpoint(portraitModel);
  const headers = { Authorization: "Bearer " + process.env.RUNPOD_API_KEY!.trim(), "Content-Type": "application/json" };
  const payload = await portraitPayload(prompt, refs, strength, portraitModel, wardrobeOverride, undefined, loras, quality);
  let jobId: string | undefined;
  const deadline = Date.now() + ((loras.length || (portraitModel === "flux-dev" && refs.length)) ? 1500000 : 540000);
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
      const detail = workerError(job);
      throw new ArtworkProviderError((detail ? detail.replace(/\.?$/, ". ") : "Runpod portrait failed or returned an invalid image. ") + "Job " + jobId + ".");
    }
    return new Response("event: image_generation.completed\ndata: " + JSON.stringify({ type: "image_generation.completed", b64_json: b64 }) + "\n\n", { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Image-Format": "png", "X-Image-Replay": "disabled", "X-Spark-Provider": "runpod-" + portraitModel } });
  } catch (error) {
    if (jobId) await fetch(endpoint + "/cancel/" + jobId, { method: "POST", headers, signal: AbortSignal.timeout(5000) }).then(r => r.body?.cancel()).catch(() => {});
    throw error instanceof ArtworkProviderError ? error : new ArtworkProviderError("Runpod portrait request interrupted. Check provider activity before retrying.");
  }
}
