import { compileModelPrompt } from "./model-prompt";
import { randomInt, randomUUID } from "node:crypto";
import type { LoadedReference } from "./artwork-reference.server";
import { ArtworkProviderError } from "./openrouter-artwork.server";
import { portraitLoras, MAX_PORTRAIT_LORAS, type PortraitLoraSelection } from "./portrait-loras";
import { loraDownloads } from "./runpod-portrait.server";

type Node = { class_type: string; inputs: Record<string, unknown> };
type Workflow = Record<string, Node>;

// ComfyUI's Qwen 2509 edit template. Keep this separate from SDXL/IPAdapter.
// These weights require a dedicated, validated worker configuration before enabling in production.
export const qwenEditAssets = {
  diffusion: { filename: "qwen_image_edit_2509_fp8_e4m3fn.safetensors", directory: "diffusion_models", url: "https://huggingface.co/Comfy-Org/Qwen-Image-Edit_ComfyUI/resolve/main/split_files/diffusion_models/qwen_image_edit_2509_fp8_e4m3fn.safetensors" },
  clip: { filename: "qwen_2.5_vl_7b_fp8_scaled.safetensors", directory: "text_encoders", url: "https://huggingface.co/Comfy-Org/Qwen-Image_ComfyUI/resolve/main/split_files/text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors" },
  vae: { filename: "qwen_image_vae.safetensors", directory: "vae", url: "https://huggingface.co/Comfy-Org/Qwen-Image_ComfyUI/resolve/main/split_files/vae/qwen_image_vae.safetensors" },
  lightning: { filename: "Qwen-Image-Edit-2509-Lightning-4steps-V1.0-bf16.safetensors", directory: "loras", url: "https://huggingface.co/lightx2v/Qwen-Image-Lightning/resolve/main/Qwen-Image-Edit-2509/Qwen-Image-Edit-2509-Lightning-4steps-V1.0-bf16.safetensors" },
} as const;

// Qwen edit follows a short instruction. Lore, connected world context and the full portrait rules bury the
// requested change (thousands of tokens, including "without using existing visual references"), so the model
// returns the source almost unchanged. Send only the requested change plus a preservation clause.
export function qwenEditInstruction(wardrobe: string, brief: string): string {
  const changes = [wardrobe.trim() ? "Change the clothing to: " + wardrobe.trim() : "", brief.trim()].filter(Boolean).join(". ");
  return changes.replace(/\.?$/, ". ") + "Keep the character's identity, face and anything not mentioned unchanged.";
}

export function buildQwenEditWorkflow(direction: string, filenames: string[], seed: number, loras: PortraitLoraSelection[] = []): Workflow {
  if (!direction.trim()) throw new ArtworkProviderError("Describe what should change in the existing image.", 400);
  if (!filenames.length || filenames.length > 3) throw new ArtworkProviderError("Qwen edit requires one source image and up to two additional references.", 400);
  if (filenames.some(f => !/^[a-zA-Z0-9_.-]+$/.test(f) || f.includes(".."))) throw new ArtworkProviderError("Invalid reference filename.", 400);
  const w: Workflow = {
    "1": { class_type: "UNETLoader", inputs: { unet_name: qwenEditAssets.diffusion.filename, weight_dtype: "default" } },
    "2": { class_type: "CLIPLoader", inputs: { clip_name: qwenEditAssets.clip.filename, type: "qwen_image", device: "default" } },
    "3": { class_type: "VAELoader", inputs: { vae_name: qwenEditAssets.vae.filename } },
    "4": { class_type: "LoraLoaderModelOnly", inputs: { model: ["1",0], lora_name: qwenEditAssets.lightning.filename, strength_model: 1 } },
    "5": { class_type: "ModelSamplingAuraFlow", inputs: { model: ["4",0], shift: 3 } },
    "6": { class_type: "FluxKontextImageScale", inputs: { image: ["20",0] } },
    "7": { class_type: "VAEEncode", inputs: { pixels: ["6",0], vae: ["3",0] } },
    "8": { class_type: "TextEncodeQwenImageEditPlus", inputs: { clip: ["2",0], vae: ["3",0], image1: ["6",0], prompt: direction } },
    "9": { class_type: "TextEncodeQwenImageEditPlus", inputs: { clip: ["2",0], vae: ["3",0], image1: ["6",0], prompt: "" } },
    "10": { class_type: "KSampler", inputs: { model: ["5",0], positive: ["8",0], negative: ["9",0], latent_image: ["7",0], seed, steps: 4, cfg: 1, sampler_name: "euler", scheduler: "simple", denoise: 1 } },
    "11": { class_type: "VAEDecode", inputs: { samples: ["10",0], vae: ["3",0] } },
    "12": { class_type: "SaveImage", inputs: { images: ["11",0], filename_prefix: "spark-qwen-edit" } },
  };
  // Selected Qwen-family LoRAs chain after the baked-in Lightning LoRA (node 4) and before ModelSamplingAuraFlow (node 5).
  // FLUX and SDXL LoRAs use different architectures and are rejected here.
  if (loras.length > MAX_PORTRAIT_LORAS) throw new ArtworkProviderError("Select up to three enhancements.", 400);
  let model: [string, number] = ["4", 0];
  loras.forEach((selected, i) => {
    const item = portraitLoras.find(l => l.id === selected.id);
    if (!item || (item.family as string) !== "qwen" || !Number.isFinite(selected.strength) || selected.strength < 0.1 || selected.strength > 1) throw new ArtworkProviderError("The selected enhancement is not compatible with Qwen.", 400);
    const id = String(100 + i);
    w[id] = { class_type: "LoraLoaderModelOnly", inputs: { model, lora_name: item.file, strength_model: selected.strength } };
    model = [id, 0];
    if (item.trigger) w["8"].inputs.prompt = String(w["8"].inputs.prompt) + ", " + item.trigger;
  });
  w["5"].inputs.model = model;
  filenames.forEach((filename,i) => {
    const node = String(20+i);
    w[node] = { class_type: "LoadImage", inputs: { image: filename } };
    if (i>0) {
      w["8"].inputs["image"+(i+1)] = [node,0];
      w["9"].inputs["image"+(i+1)] = [node,0];
    }
  });
  return w;
}

export function qwenEditEndpoint(): string | null {
  const endpoint = process.env.SPARK_RUNPOD_QWEN_EDIT_ENDPOINT?.trim() ?? "tel3vmevcexyrh";
  // Dedicated Calibre endpoint passed the live four-step coat-change test. Other endpoints require explicit verification.
  const verified = process.env.SPARK_QWEN_EDIT_VERIFIED !== "false" && (endpoint === "tel3vmevcexyrh" || process.env.SPARK_QWEN_EDIT_VERIFIED === "true");
  return verified && /^[a-zA-Z0-9_-]+$/.test(endpoint) && !!process.env.RUNPOD_API_KEY?.trim() ? endpoint : null;
}

export async function qwenEditPayload(direction: string, refs: LoadedReference[], webhook: string, loras: PortraitLoraSelection[] = []) {
  if (!refs.length || refs.length > 3 || refs.reduce((n, r) => n + r.image.size, 0) > 6 * 1024 * 1024) throw new ArtworkProviderError("Qwen edit needs one to three images totaling no more than 6 MB.",400);
  const prefix = randomUUID();
  const images = await Promise.all(refs.map(async (r,i) => ({
    name: prefix + "-" + i + (r.image.type === "image/jpeg" ? ".jpg" : r.image.type === "image/webp" ? ".webp" : ".png"),
    image: Buffer.from(await r.image.arrayBuffer()).toString("base64"),
  })));
  const workflow = buildQwenEditWorkflow(compileModelPrompt(direction,"qwen-edit-2509"),images.map(i=>i.name),randomInt(0,2**32),loras);
  // Same input.loras contract as portraitPayload; the worker must run the Calibre on-demand LoRA loader.
  const downloads = loraDownloads(loras);
  const payload = JSON.stringify({input:{workflow,images,...(downloads.length ? {loras:downloads} : {})},webhook,policy:{ttl:86400000,executionTimeout:downloads.length ? 1800000 : 720000}});
  if (Buffer.byteLength(payload) > 9 * 1024 * 1024) throw new ArtworkProviderError("Qwen edit payload too large.",400);
  return payload;
}
