import { buildQwenEditWorkflow, qwenEditAssets } from "./qwen-edit.server";
import { modelsForFamily, getPortraitModel } from "./portrait-models";
import { describe, expect, it, vi, afterEach } from "vitest";
import { buildPortraitWorkflow, portraitRunpodAvailable, portraitPayload } from "./runpod-portrait.server";
import type { LoadedReference } from "./artwork-reference.server";

afterEach(() => vi.unstubAllEnvs());
const ref = (size: number): LoadedReference => ({ path: "test/reference.png", label: "Cover", image: new Blob([new Uint8Array(size)], { type: "image/png" }) });

describe("RealVisXL portrait workflow", () => {
  it("uses reduced draft dimensions and SDXL sampling steps without changing standard defaults",()=>{
    const draft=buildPortraitWorkflow("portrait",[],50,42,"realvisxl",false,[],"draft");
    expect(draft["4"].inputs.width).toBe(640);expect(draft["4"].inputs.height).toBe(960);expect(draft["5"].inputs.steps).toBe(16);
    const normal=buildPortraitWorkflow("portrait",[],50,42);expect(normal["5"].inputs.steps).toBe(30);
    const flux=buildPortraitWorkflow("portrait",[],50,42,"flux-schnell",false,[],"draft");expect(flux["5"].inputs.steps).toBe(4);
  });
  it("builds a separate Qwen edit graph from the source image and two optional references", () => {
    const graph = buildQwenEditWorkflow("Change the coat to blue", ["cover.png","profile.png","detail.png"], 42);
    expect(graph["1"].inputs.unet_name).toBe(qwenEditAssets.diffusion.filename);
    expect(graph["4"].class_type).toBe("LoraLoaderModelOnly");
    expect(graph["8"].inputs.image1).toEqual(["6",0]);
    expect(graph["8"].inputs.image3).toEqual(["22",0]);
    expect(graph["8"].inputs.prompt).toBe("Change the coat to blue");
    expect(graph["10"].inputs.steps).toBe(4);
    expect(() => buildQwenEditWorkflow("Change clothing", [], 42)).toThrow();
    expect(() => buildQwenEditWorkflow("Change clothing", ["../other.png"], 42)).toThrow();
    expect(() => buildQwenEditWorkflow(" ", ["cover.png"], 42)).toThrow();
  });
  it("keeps FLUX model settings separate from SDXL reference and LoRA paths", () => {
    const graph = buildPortraitWorkflow("fantasy librarian", [], 50, 42, "flux-schnell");
    expect(graph["1"].inputs.ckpt_name).toBe("flux1-schnell-fp8.safetensors");
    expect(graph["4"].class_type).toBe("EmptySD3LatentImage");
    expect(graph["5"].inputs.steps).toBe(4);
    expect(graph["5"].inputs.cfg).toBe(1);
    expect(graph["20"]).toBeUndefined();
    expect(() => buildPortraitWorkflow("portrait", ["ref.png"], 50, 42, "flux-schnell")).toThrow();
    expect(() => buildPortraitWorkflow("portrait", [], 50, 42, "flux-schnell", false, [{id:"detail",strength:0.6}])).toThrow();
    const enhanced = buildPortraitWorkflow("portrait", [], 50, 42, "flux-schnell", false, [{id:"flux-realism",strength:0.65}]);
    expect(enhanced["100"].class_type).toBe("LoraLoaderModelOnly");
    expect(enhanced["5"].inputs.model).toEqual(["100",0]);
    expect(enhanced["2"].inputs.clip).toEqual(["1",1]);
    expect(() => buildPortraitWorkflow("portrait", [], 50, 42, "realvisxl", false, [{id:"flux-realism",strength:0.65}])).toThrow();
    expect(modelsForFamily("qwen")[0]?.id).toBe("qwen-edit-2509");
    expect(getPortraitModel("realvisxl")?.references).toBe(true);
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
  });
});
