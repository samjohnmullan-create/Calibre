import { buildQwenEditWorkflow, qwenEditAssets, qwenEditInstruction, qwenEditPayload } from "./qwen-edit.server";
import { modelsForFamily, getPortraitModel } from "./portrait-models";
import { describe, expect, it, vi, afterEach } from "vitest";
import { buildPortraitWorkflow, portraitRunpodAvailable, portraitPayload, portraitEndpoint, PORTRAIT_NEGATIVE, loraDownloads, workerError, fluxReduxAssets, referenceWeight, fluxReferenceSettings } from "./runpod-portrait.server";
import { portraitLoras, lorasForFamily } from "./portrait-loras";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LoadedReference } from "./artwork-reference.server";

afterEach(() => vi.unstubAllEnvs());
const ref = (size: number): LoadedReference => ({ path: "test/reference.png", label: "Cover", image: new Blob([new Uint8Array(size)], { type: "image/png" }) });

describe("RealVisXL portrait workflow", () => {
  it("uses reduced draft dimensions and SDXL sampling steps without changing standard defaults",()=>{
    const draft=buildPortraitWorkflow("portrait",[],50,42,"realvisxl",false,[],"draft");
    expect(draft["4"].inputs.width).toBe(640);expect(draft["4"].inputs.height).toBe(960);expect(draft["5"].inputs.steps).toBe(16);
    const normal=buildPortraitWorkflow("portrait",[],50,42);expect(normal["5"].inputs.steps).toBe(30);
    const flux=buildPortraitWorkflow("portrait",[],50,42,"flux-dev",false,[],"draft");
    expect(flux["5"].inputs.width).toBe(640);expect(flux["5"].inputs.height).toBe(960);
    expect(flux["17"].inputs.steps).toBe(10);expect(flux["30"].inputs.width).toBe(640);expect(flux["30"].inputs.height).toBe(960);
    const fluxStd=buildPortraitWorkflow("portrait",[],50,42,"flux-dev");
    expect(fluxStd["5"].inputs.width).toBe(832);expect(fluxStd["5"].inputs.height).toBe(1248);expect(fluxStd["17"].inputs.steps).toBe(10);
  });
  it("builds a separate Qwen edit graph from the source image and two optional references", () => {
    const graph = buildQwenEditWorkflow("Change the coat to blue", ["cover.png","profile.png","detail.png"], 42);
    expect(graph["1"].inputs.unet_name).toBe(qwenEditAssets.diffusion.filename);
    expect(graph["4"].class_type).toBe("LoraLoaderModelOnly");
    expect(graph["8"].inputs.image1).toEqual(["6",0]);
    expect(graph["8"].inputs.image3).toEqual(["22",0]);
    expect(graph["8"].inputs.prompt).toBe("Change the coat to blue");
    expect(graph["10"].inputs.steps).toBe(4);
    expect(graph["4"].inputs.lora_name).toBe(qwenEditAssets.lightning.filename);
    expect(graph["4"].inputs.model).toEqual(["1",0]);
    expect(graph["5"].inputs.model).toEqual(["4",0]);
    expect(graph["100"]).toBeUndefined();
    expect(getPortraitModel("qwen-edit-2509")?.loras).toBe(true);
    expect(lorasForFamily("qwen").map(l => l.id)).toEqual(["qwen-skin-detail","qwen-nsfw-unlock"]);
    expect(lorasForFamily("qwen").filter(l => l.category === "Mature themes").map(l => l.id)).toEqual(["qwen-nsfw-unlock"]);
    expect(lorasForFamily("flux").some(l => l.id.startsWith("qwen-"))).toBe(false);
    expect(() => buildQwenEditWorkflow("Change clothing", ["cover.png"], 42, [{id:"flux-nsfw-unlock",strength:0.7}])).toThrow(/not compatible with Qwen/);
    expect(() => buildQwenEditWorkflow("Change clothing", ["cover.png"], 42, [{id:"detail",strength:0.6}])).toThrow(/not compatible with Qwen/);
    expect(() => buildQwenEditWorkflow("Change clothing", [], 42)).toThrow();
    expect(() => buildQwenEditWorkflow("Change clothing", ["../other.png"], 42)).toThrow();
    expect(() => buildQwenEditWorkflow(" ", ["cover.png"], 42)).toThrow();
  });
  it("sends Qwen only the requested edit, not the lore or portrait rules", () => {
    expect(qwenEditInstruction("", "Change the coat to blue")).toBe("Change the coat to blue. Keep the character's identity, face and anything not mentioned unchanged.");
    expect(qwenEditInstruction(" red silk gown ", "Make her smile.")).toBe("Change the clothing to: red silk gown. Make her smile. Keep the character's identity, face and anything not mentioned unchanged.");
    expect(qwenEditInstruction("leather armour", "")).toMatch(/^Change the clothing to: leather armour\. Keep/);
  });
  it("chains selected Qwen LoRAs after Lightning and appends their triggers", () => {
    const graph = buildQwenEditWorkflow("Change the coat to blue", ["cover.png"], 42, [{id:"qwen-skin-detail",strength:0.9},{id:"qwen-nsfw-unlock",strength:0.8}]);
    expect(graph["4"].inputs.lora_name).toBe(qwenEditAssets.lightning.filename);
    expect(graph["4"].inputs.model).toEqual(["1",0]);
    expect(graph["100"]).toEqual({ class_type: "LoraLoaderModelOnly", inputs: { model: ["4",0], lora_name: "spark-qwen-skin.safetensors", strength_model: 0.9 } });
    expect(graph["101"]).toEqual({ class_type: "LoraLoaderModelOnly", inputs: { model: ["100",0], lora_name: "spark-qwen-nsfw.safetensors", strength_model: 0.8 } });
    expect(graph["102"]).toBeUndefined();
    expect(graph["5"].inputs.model).toEqual(["101",0]);
    expect(graph["8"].inputs.prompt).toBe("Change the coat to blue, make the subjects skin details more prominent and natural");
    expect(graph["9"].inputs.prompt).toBe("");
    expect(() => buildQwenEditWorkflow("Change clothing", ["cover.png"], 42, [{id:"qwen-skin-detail",strength:0.6},{id:"flux-lustly-uncensored",strength:0.8}])).toThrow(/not compatible with Qwen/);
    expect(() => buildQwenEditWorkflow("Change clothing", ["cover.png"], 42, [{id:"qwen-skin-detail",strength:1.5}])).toThrow(/not compatible with Qwen/);
    expect(() => buildQwenEditWorkflow("Change clothing", ["cover.png"], 42, [{id:"qwen-skin-detail",strength:1},{id:"qwen-nsfw-unlock",strength:0.6},{id:"detail",strength:0.5},{id:"lighting",strength:0.5}])).toThrow(/up to three/);
  });
  it("sends selected Qwen LoRAs as input.loras for the on-demand worker loader", async () => {
    const image = { type: "image/png", size: 12, arrayBuffer: async () => new Uint8Array(12).buffer } as unknown as Blob;
    const payload = JSON.parse(await qwenEditPayload("Change the coat to blue", [{ path: "test/reference.png", label: "Cover", image }], "https://example.test/callback", [{id:"qwen-nsfw-unlock",strength:0.8}]));
    expect(payload.input.workflow["100"].inputs.lora_name).toBe("spark-qwen-nsfw.safetensors");
    expect(payload.input.workflow["5"].inputs.model).toEqual(["100",0]);
    expect(payload.input.loras).toEqual([{ name: "spark-qwen-nsfw.safetensors", url: "https://huggingface.co/wiikoo/Qwen-lora-nsfw/resolve/6b01c0a1a863b6641fe274d2ef85dc6eb07958f5/loras/Qwen-NSFW-Beta4.safetensors", sha256: "ddfa427e14f7637fc38a555265dcb60a85e0f7975eded6ed3443f9ec029551ee" }]);
    expect(payload.policy.executionTimeout).toBe(1800000);
  });
  it("accepts every registry LoRA id in the generate-artwork allow-list", () => {
    const route = readFileSync(join(process.cwd(), "src/lib/ek/ai/artwork-request.server.ts"), "utf8");
    const allowList = route.match(/loras: z\.array\(z\.object\(\{id:z\.enum\(\[([^\]]*)\]/)?.[1] ?? "";
    const ids = [...allowList.matchAll(/"([^"]+)"/g)].map(m => m[1]);
    expect(ids.sort()).toEqual(portraitLoras.map(l => l.id).sort());
    for (const item of portraitLoras) {
      expect(item.url).toMatch(/^https:\/\/huggingface\.co\/.+\.safetensors$/);
      expect(item.file).toMatch(/^[A-Za-z0-9_.-]+\.safetensors$/);
    }
  });
  it("keeps the Lightning LoRA and omits input.loras when no Qwen LoRA is selected", async () => {
    const image = { type: "image/png", size: 12, arrayBuffer: async () => new Uint8Array(12).buffer } as unknown as Blob;
    const payload = JSON.parse(await qwenEditPayload("Change the coat to blue", [{ path: "test/reference.png", label: "Cover", image }], "https://example.test/callback"));
    expect(payload.input.workflow["4"].inputs.lora_name).toBe(qwenEditAssets.lightning.filename);
    expect(payload.input.workflow["5"].inputs.model).toEqual(["4",0]);
    expect(payload.input.loras).toBeUndefined();
    expect(payload.policy.executionTimeout).toBe(720000);
    expect(payload.webhook).toBe("https://example.test/callback");
  });
  it("keeps FLUX model settings separate from SDXL reference and LoRA paths", () => {
    const graph = buildPortraitWorkflow("fantasy librarian", [], 50, 42, "flux-dev");
    expect(graph["12"].inputs.unet_name).toBe("flux1-dev.safetensors");
    expect(graph["12"].inputs.weight_dtype).toBe("fp8_e4m3fn");
    expect(graph["11"].class_type).toBe("DualCLIPLoader");
    expect(graph["11"].inputs.clip_name1).toBe("t5xxl_fp8_e4m3fn.safetensors");
    expect(graph["11"].inputs.clip_name2).toBe("clip_l.safetensors");
    expect(graph["10"].inputs.vae_name).toBe("ae.safetensors");
    expect(graph["13"].class_type).toBe("SamplerCustomAdvanced");
    expect(graph["16"].inputs.sampler_name).toBe("euler");
    expect(graph["17"].inputs.scheduler).toBe("simple");
    expect(graph["17"].inputs.steps).toBe(10);
    expect(graph["17"].inputs.denoise).toBe(1);
    expect(graph["26"].class_type).toBe("FluxGuidance");
    expect(graph["26"].inputs.guidance).toBe(3.5);
    expect(graph["26"].inputs.conditioning).toEqual(["6",0]);
    expect(graph["22"].inputs.conditioning).toEqual(["26",0]);
    expect(graph["30"].class_type).toBe("ModelSamplingFlux");
    expect(graph["30"].inputs.model).toEqual(["12",0]);
    expect(graph["30"].inputs.width).toBe(832);
    expect(graph["30"].inputs.height).toBe(1248);
    expect(graph["17"].inputs.model).toEqual(["30",0]);
    expect(graph["22"].inputs.model).toEqual(["30",0]);
    expect(graph["6"].inputs.clip).toEqual(["11",0]);
    expect(getPortraitModel("flux-dev")?.checkpoint).toBe("flux1-dev.safetensors");
    expect(getPortraitModel("flux-dev")?.label).toBe("FLUX.1-dev");
    expect(getPortraitModel("flux-dev")?.references).toBe(true);
    expect(graph["1"]).toBeUndefined();
    expect(graph["20"]).toBeUndefined();
    expect(graph["40"]).toBeUndefined();
    expect(graph["41"]).toBeUndefined();
    expect(() => buildPortraitWorkflow("portrait", [], 50, 42, "flux-dev", false, [{id:"detail",strength:0.6}])).toThrow();
    const enhanced = buildPortraitWorkflow("portrait", [], 50, 42, "flux-dev", false, [{id:"flux-realism",strength:0.65},{id:"flux-nsfw-unlock",strength:0.7}]);
    expect(enhanced["100"].class_type).toBe("LoraLoaderModelOnly");
    expect(enhanced["100"].inputs.model).toEqual(["12",0]);
    expect(enhanced["101"].inputs.model).toEqual(["100",0]);
    expect(enhanced["101"].inputs.lora_name).toBe("aidmaNSFWunlock.safetensors");
    expect(enhanced["30"].inputs.model).toEqual(["101",0]);
    expect(enhanced["17"].inputs.model).toEqual(["30",0]);
    expect(enhanced["22"].inputs.model).toEqual(["30",0]);
    expect(enhanced["6"].inputs.text).toBe("portrait, aidmaNSFWunlock");
    expect(() => buildPortraitWorkflow("portrait", [], 50, 42, "realvisxl", false, [{id:"flux-realism",strength:0.65}])).toThrow();
    expect(modelsForFamily("qwen")[0]?.id).toBe("qwen-edit-2509");
    expect(getPortraitModel("realvisxl")?.references).toBe(true);
  });
  it("applies official FLUX Redux after FluxGuidance when references are present", () => {
    const none = buildPortraitWorkflow("portrait", [], 50, 42, "flux-dev");
    const graph = buildPortraitWorkflow("portrait", ["cover.png", "gallery.webp"], 50, 42, "flux-dev", false, [], "standard", ["Cover", "Figure"]);
    expect(graph["12"].inputs.unet_name).toBe("flux1-dev.safetensors");
    expect(graph["26"].class_type).toBe("FluxGuidance");
    expect(graph["40"]).toEqual({ class_type: "CLIPVisionLoader", inputs: { clip_name: fluxReduxAssets.clipVision.filename } });
    expect(graph["41"]).toEqual({ class_type: "StyleModelLoader", inputs: { style_model_name: fluxReduxAssets.style.filename } });
    expect(graph["50"].inputs.image).toBe("cover.png");
    expect(graph["51"].inputs.clip_vision).toEqual(["40", 0]);
    expect(graph["51"].inputs.crop).toBe("center");
    expect(graph["52"].class_type).toBe("StyleModelApply");
    expect(graph["52"].inputs.conditioning).toEqual(["26", 0]);
    expect(graph["52"].inputs.style_model).toEqual(["41", 0]);
    expect(graph["52"].inputs.clip_vision_output).toEqual(["51", 0]);
    expect(graph["52"].inputs.strength_type).toBe("multiply");
    expect(graph["53"].inputs.image).toBe("gallery.webp");
    expect(graph["55"].inputs.conditioning).toEqual(["52", 0]);
    expect(graph["22"].inputs.conditioning).toEqual(["55", 0]);
    expect(Number(graph["52"].inputs.strength)).toBeGreaterThan(Number(graph["55"].inputs.strength));
    expect(graph["20"]).toBeUndefined();
    expect(none["40"]).toBeUndefined();
    expect(none["22"].inputs.conditioning).toEqual(["26", 0]);
    expect(JSON.stringify(none["12"])).toBe(JSON.stringify(graph["12"]));
    expect(() => buildPortraitWorkflow("portrait", ["../x.png"], 50, 42, "flux-dev")).toThrow(/Invalid reference filename/);
  });
  it("computes referenceWeight from slider, rank, wardrobe cap and Clothing labels", () => {
    expect(referenceWeight(0, 1, 50, false, "Cover")).toBe(0.5);
    expect(referenceWeight(0, 1, 20, false, "Cover")).toBe(0.2);
    expect(referenceWeight(0, 1, 100, false, "Cover")).toBe(1);
    expect(referenceWeight(0, 1, 80, true, "Cover")).toBe(0.35);
    expect(referenceWeight(0, 2, 50, false, "Cover")).toBe(0.5 / Math.sqrt(2));
    expect(referenceWeight(1, 2, 50, false, "Figure")).toBe(0.5 * 0.6 / Math.sqrt(2));
    expect(referenceWeight(1, 2, 50, false, "Clothing")).toBe(0.5 * 0.6 * 0.35 / Math.sqrt(2));
    expect(referenceWeight(1, 2, 50, false, " clothing ")).toBe(0.5 * 0.6 * 0.35 / Math.sqrt(2));
  });
  it("passes Clothing labels from portraitPayload into the SDXL workflow", async () => {
    const image = { type: "image/png", size: 12, arrayBuffer: async () => new Uint8Array(12).buffer } as unknown as Blob;
    const body = JSON.parse(await portraitPayload("portrait", [
      { path: "test/cover.png", label: "Cover", image },
      { path: "test/outfit.png", label: "Clothing", image },
    ], 50, "realvisxl", false));
    expect(body.input.workflow["31"].inputs.weight).toBe(referenceWeight(0, 2, 50, false, "Cover"));
    expect(body.input.workflow["33"].inputs.weight).toBe(referenceWeight(1, 2, 50, false, "Clothing"));
  });
  it("downweights Clothing references for SDXL IP-Adapter and FLUX Redux", () => {
    const sdxl = buildPortraitWorkflow("portrait", ["cover.png", "outfit.png"], 50, 42, "realvisxl", false, [], "standard", ["Cover", "Clothing"]);
    expect(sdxl["31"].inputs.weight).toBe(referenceWeight(0, 2, 50, false, "Cover"));
    expect(sdxl["33"].inputs.weight).toBe(referenceWeight(1, 2, 50, false, "Clothing"));
    expect(Number(sdxl["33"].inputs.weight)).toBeLessThan(Number(sdxl["31"].inputs.weight) * 0.6);
    const flux = buildPortraitWorkflow("portrait", ["cover.png", "outfit.png"], 50, 42, "flux-dev", false, [], "standard", ["Cover", "Clothing"]);
    expect(flux["52"].inputs.strength).toBe(referenceWeight(0, 2, 50, false, "Cover"));
    expect(flux["55"].inputs.strength).toBe(referenceWeight(1, 2, 50, false, "Clothing"));
    expect(lorasForFamily("sdxl").map(l => l.id)).toEqual(expect.arrayContaining(["detail","photoreal","sharp-focus","looking-at-viewer","view-from-behind","confident-pose","sexy"]));
    expect(lorasForFamily("sdxl").filter(l => l.category === "Mature themes").map(l => l.id)).toEqual(expect.arrayContaining(["horror","figure","chiaroscuro","sexy"]));
    expect(lorasForFamily("sdxl").find(l => l.id === "sexy")?.category).toBe("Mature themes");
    expect(lorasForFamily("flux").some(l => l.id === "photoreal")).toBe(false);
  });
  it("chains curated LoRAs before reference conditioning and updates CLIP", () => {
    const graph = buildPortraitWorkflow("portrait", ["cover.png"], 50, 42, "realvisxl", false, [{id:"detail",strength:0.6},{id:"lighting",strength:0.5}]);
    expect(graph["100"].class_type).toBe("LoraLoader");
    expect(graph["101"].inputs.model).toEqual(["100",0]);
    expect(graph["2"].inputs.clip).toEqual(["101",1]);
    expect(graph["20"].inputs.model).toEqual(["101",0]);
    expect(graph["2"].inputs.text).toContain("cinematic lighting");
    expect(graph["5"].inputs.model).toEqual(["31",0]);
  });
  it("submits background jobs with a callback and a longer recovery window", async () => {
    const payload = JSON.parse(await portraitPayload("test portrait", [], 50, "realvisxl", false, "https://example.test/callback"));
    expect(payload.webhook).toBe("https://example.test/callback");
    expect(payload.policy.ttl).toBe(86400000);
    expect(payload.input.workflow["1"].inputs.ckpt_name).toBe("RealVisXL_V5.0_fp16.safetensors");
  });
  it("supports a text-only portrait without loading adapter nodes", () => {
    const graph = buildPortraitWorkflow("silver-haired elf", [], 75, 42);
    expect(graph["1"].inputs.ckpt_name).toBe("RealVisXL_V5.0_fp16.safetensors");
    expect(graph["2"].inputs.text).toBe("silver-haired elf");
    expect(graph["5"].inputs.model).toEqual(["1", 0]);
    expect(graph["20"]).toBeUndefined();
    expect(graph["3"].inputs.text).toBe(PORTRAIT_NEGATIVE);
    expect(PORTRAIT_NEGATIVE).toMatch(/painting.*illustration/);
  });

  it("connects every reference to the sampler and weights the primary image more strongly", () => {
    const graph = buildPortraitWorkflow("portrait", ["cover.png", "gallery.webp"], 75, 42);
    expect(graph["30"].inputs.image).toBe("cover.png");
    expect(graph["32"].inputs.image).toBe("gallery.webp");
    expect(graph["31"].inputs.model).toEqual(["20", 0]);
    expect(graph["33"].inputs.model).toEqual(["31", 0]);
    expect(graph["5"].inputs.model).toEqual(["33", 0]);
    expect(Number(graph["31"].inputs.weight)).toBeGreaterThan(Number(graph["33"].inputs.weight));
  });

  it("increases adapter influence with the identity slider", () => {
    const low = buildPortraitWorkflow("portrait", ["cover.png"], 20, 42);
    const high = buildPortraitWorkflow("portrait", ["cover.png"], 100, 42);
    expect(high["31"].inputs.weight).toBe(1);
    expect(low["31"].inputs.weight).toBe(0.2);
  });

  it("uses identical settings across alternative models and reduces old wardrobe influence", () => {
    const normal = buildPortraitWorkflow("portrait", ["cover.png"], 80, 42);
    const changed = buildPortraitWorkflow("new outfit", ["cover.png"], 80, 42, "cyberrealistic", true);
    expect(changed["1"].inputs.ckpt_name).toBe("CyberRealisticXLPlay_V5.7.safetensors");
    expect(changed["5"].inputs.steps).toBe(normal["5"].inputs.steps);
    expect(changed["31"].inputs.weight).toBe(0.35);
    expect(changed["31"].inputs.end_at).toBe(0.45);
    expect(buildPortraitWorkflow("portrait", [], 50, 42, "nightvision")["1"].inputs.ckpt_name).toBe("nightvisionxl_V900.safetensors");
    expect(buildPortraitWorkflow("portrait", [], 50, 42, "albedobase")["1"].inputs.ckpt_name).toBe("albedobaseXL_v12.safetensors");
  });

  it("uses the validated endpoint by default and supports opt-out and bounded references", () => {
    vi.stubEnv("RUNPOD_API_KEY", "test-key");
    vi.stubEnv("SPARK_RUNPOD_PORTRAIT_ENDPOINT", "test-endpoint");
    vi.stubEnv("SPARK_RUNPOD_PORTRAITS", "false");
    expect(portraitRunpodAvailable([])).toBe(false);
    vi.stubEnv("SPARK_RUNPOD_PORTRAITS", undefined);
    vi.stubEnv("SPARK_RUNPOD_PORTRAIT_ENDPOINT", undefined);
    expect(portraitRunpodAvailable([ref(10)])).toBe(true);
    expect(portraitRunpodAvailable(Array.from({length: 5}, () => ref(1)))).toBe(false);
    expect(portraitRunpodAvailable([ref(7 * 1024 * 1024)])).toBe(false);
    expect(portraitEndpoint()).toBe("qivsl84stixz8x");
    expect(portraitEndpoint("realvisxl")).toBe("qivsl84stixz8x");
    expect(portraitEndpoint("flux-dev")).toBe("h9kdaok8xww8x2");
    vi.stubEnv("SPARK_RUNPOD_FLUX_ENDPOINT", "flux-test");
    expect(portraitEndpoint("flux-dev")).toBe("flux-test");
    expect(portraitEndpoint("realvisxl")).toBe("qivsl84stixz8x");
  });

  it("passes registry LoRA download URLs in the Runpod payload and lengthens the worker timeout", async () => {
    const none = JSON.parse(await portraitPayload("portrait", [], 50, "flux-dev", false));
    expect(none.input.loras).toBeUndefined();
    expect(none.policy.executionTimeout).toBe(720000);
    const body = JSON.parse(await portraitPayload("portrait", [], 50, "flux-dev", false, undefined, [
      {id: "flux-nsfw-unlock", strength: 0.7},
      {id: "flux-lustly-uncensored", strength: 0.8},
      {id: "flux-uncensored-v2", strength: 0.75},
    ]));
    expect(body.input.workflow["12"].inputs.unet_name).toBe("flux1-dev.safetensors");
    expect(body.input.workflow["100"].inputs.model).toEqual(["12", 0]);
    expect(body.input.workflow["100"].inputs.lora_name).toBe("aidmaNSFWunlock.safetensors");
    expect(body.input.workflow["30"].inputs.model).toEqual(["102", 0]);
    expect(body.input.workflow["17"].inputs.model).toEqual(["30", 0]);
    expect(body.input.workflow["22"].inputs.model).toEqual(["30", 0]);
    expect(body.input.loras).toEqual([
      { name: "aidmaNSFWunlock.safetensors", url: "https://huggingface.co/Drockdgd/aidmaNSFWunlock-FLUX-V0.2/resolve/d9ddca975cc1cc5411d836a772948cdfaffd7b4f/aidmaNSFWunlock-FLUX-V0.2.safetensors", sha256: "7d3408f4a7b7890f470c1cce7f7255b6d8e03ea770a2829066c1ce41145562ec" },
      { name: "lustly-uncensored-v1.safetensors", url: "https://huggingface.co/lustlyai/Flux_Lustly.ai_Uncensored_nsfw_v1/resolve/f3d088d9b3ecbcb7fd24dac5154b7d8391fbd309/flux_lustly-ai_v1.safetensors", sha256: "b1470828b182a72ac2c1b75eed8f20b21a096555bf3a6cdac29f5ed530ca5ebe" },
      { name: "flux-uncensored-v2.safetensors", url: "https://huggingface.co/longlong1988/Flux-Uncensored-V2/resolve/ace06ccd7b358989198482e4cfba1d497f1e709e/lora.safetensors", sha256: "5266abdf521187efbb37f93f3c0f583e576056daf9bc689d9e49e8cf76f28068" },
    ]);
    expect(body.policy.executionTimeout).toBe(1800000);
    expect(loraDownloads([{id: "flux-realism", strength: 0.65}])[0]).toEqual({
      name: "spark-flux-realism.safetensors",
      url: "https://huggingface.co/hugovntr/flux-schnell-realism/resolve/d0e607fc454a61a99d593e9e99d475bd5866b816/schnell-realism_v2.3.safetensors",
    });
    const image = { type: "image/png", size: 12, arrayBuffer: async () => new Uint8Array(12).buffer } as unknown as Blob;
    const withRefs = JSON.parse(await portraitPayload("portrait", [{ path: "test/reference.png", label: "Cover", image }], 50, "flux-dev", false));
    expect(withRefs.input.loras).toBeUndefined();
    expect(withRefs.policy.executionTimeout).toBe(1800000);
    expect(withRefs.input.workflow["41"].inputs.style_model_name).toBe(fluxReduxAssets.style.filename);
  });

  it("surfaces Calibre LoRA and checkpoint download errors from the worker", () => {
    expect(workerError({ error: "Calibre LoRA download was unauthorized for flux-uncensored-v2.safetensors. Set HF_TOKEN or CIVITAI_API_TOKEN on the worker if this file is gated." }))
      .toMatch(/^Calibre LoRA download was unauthorized/);
    expect(workerError({ output: { error: "Calibre reference model download was unauthorized for flux1-redux-dev.safetensors. Set HF_TOKEN on the worker if this file is gated." } }))
      .toMatch(/^Calibre reference model download was unauthorized/);
    expect(workerError({ output: { error: "Calibre checkpoint download failed." } })).toBe("Calibre checkpoint download failed.");
    expect(workerError({ output: { error: "Value not in list" } })).toBe("Value not in list");
    expect(workerError({ output: { error: { message: "lora_name not in list" } } })).toBe("lora_name not in list");
  });

  it("keeps the worker LoRA URL map in sync with the portrait registry", () => {
    // SDXL and FLUX workers share one map; the Qwen worker maps Qwen LoRAs plus its baked Lightning LoRA.
    const workers: [string, string[]][] = [["character-art-start.sh", ["sdxl","flux"]], ["flux-dev-start.sh", ["sdxl","flux"]], ["qwen-edit-start.sh", ["qwen"]]];
    for (const [name, families] of workers) {
      const script = readFileSync(join(process.cwd(), "ops/runpod", name), "utf8");
      expect(script).toContain("LoraLoaderModelOnly");
      expect(script).toContain("/comfyui/models/loras");
      expect(script).toContain("input.loras");
      if (name === "qwen-edit-start.sh") { expect(script).toContain(qwenEditAssets.lightning.filename); expect(script).toContain(qwenEditAssets.lightning.url); }
      if (name === "flux-dev-start.sh") {
        expect(script).toContain(fluxReduxAssets.style.filename);
        expect(script).toContain(fluxReduxAssets.style.url);
        expect(script).toContain(fluxReduxAssets.style.sha256);
        expect(script).toContain(fluxReduxAssets.clipVision.filename);
        expect(script).toContain(fluxReduxAssets.clipVision.url);
        expect(script).toContain(fluxReduxAssets.clipVision.sha256);
        expect(script).toContain("StyleModelLoader");
        expect(script).toContain("/comfyui/models/style_models");
        expect(script).toContain("/comfyui/models/clip_vision");
      }
      for (const item of portraitLoras.filter(l => families.includes(l.family))) {
        expect(script).toContain(item.file);
        expect(script).toContain(item.url);
        if ("sha256" in item) expect(script).toContain(item.sha256);
      }
    }
  });
});


describe("FLUX reference composition balance", () => {
  it("uses the tested attention weighting at the full-body cap", () => {
    const graph = buildPortraitWorkflow("full length portrait", ["cover.png"], 40, 42, "flux-dev");
    expect(graph["52"].inputs.strength_type).toBe("attn_bias");
    expect(graph["52"].inputs.strength).toBeCloseTo(0.01);
  });
  it("reduces outfit influence even when slider is high", () => {
    expect(fluxReferenceSettings(0,1,100,true,"Cover").strength_type).toBe("attn_bias");
    expect(fluxReferenceSettings(0,1,100,true,"Cover").strength).toBeLessThan(0.01);
  });
  it("retains ordinary likeness conditioning and downweights secondary clothing", () => {
    expect(fluxReferenceSettings(0,1,50,false,"Cover")).toEqual({strength:0.5,strength_type:"multiply"});
    expect(fluxReferenceSettings(1,2,40,false,"Clothing").strength).toBeLessThan(fluxReferenceSettings(0,2,40,false,"Cover").strength);
  });
});
