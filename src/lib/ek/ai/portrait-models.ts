export const portraitFamilies = [
  { id: "sdxl", label: "SDXL", status: "available", description: "Character portraits with profile references and SDXL enhancements." },
  { id: "flux", label: "FLUX", status: "available", description: "Fast text-to-image generation; visual reference conditioning is not yet supported." },
  { id: "qwen", label: "Qwen", status: "planned", description: "Edit an existing character image; requires a verified Qwen worker." },
] as const;
export type PortraitFamily = typeof portraitFamilies[number]["id"];
export const portraitModels = [
  { id: "auto", family: "sdxl", label: "Automatic · RealVisXL", references: true, loras: true, checkpoint: null },
  { id: "realvisxl", family: "sdxl", label: "RealVisXL · Natural realism", references: true, loras: true, checkpoint: "RealVisXL_V5.0_fp16.safetensors" },
  { id: "cyberrealistic", family: "sdxl", label: "CyberRealistic XL · Realistic people", references: true, loras: true, checkpoint: "CyberRealisticXLPlay_V5.7.safetensors" },
  { id: "nightvision", family: "sdxl", label: "NightVision XL · Cinematic realism", references: true, loras: true, checkpoint: "nightvisionxl_V900.safetensors" },
  { id: "albedobase", family: "sdxl", label: "AlbedoBase XL · Fantasy realism", references: true, loras: true, checkpoint: "albedobaseXL_v12.safetensors" },
  { id: "flux-schnell", family: "flux", label: "FLUX.1 Schnell", references: false, loras: false, checkpoint: "flux1-schnell-fp8.safetensors" },
  { id: "qwen-edit-2509", family: "qwen", label: "Qwen Image Edit 2509", references: true, loras: false, checkpoint: null },
] as const;
export type PortraitModelId = typeof portraitModels[number]["id"];
export type PortraitMode = "reference" | "generate" | "edit";
export const getPortraitModel = (id: string) => portraitModels.find(m => m.id === id);
export const modelsForFamily = (family: PortraitFamily) => portraitModels.filter(m => m.family === family);
export const DEFAULT_PORTRAIT_MODEL: PortraitModelId = "auto";
