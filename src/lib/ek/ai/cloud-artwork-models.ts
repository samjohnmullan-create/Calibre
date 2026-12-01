export const GROK_IMAGE_MODEL = "x-ai/grok-imagine-image-2.0";
export const MUSE_IMAGE_MODEL = "meta/muse-image";

// Explicit, server-allowlisted cloud image choices. Keep the legacy default unchanged.
export const cloudArtworkModels = [
  { id: "bytedance-seed/seedream-5-0-pro", label: "Seedream 5.0 Pro", maxReferences: 4, price: "US$0.045/image + reference fees", description: "Realistic scenes and multi-image editing." },
  { id: "tencent/hy-image-v3.5-preview", label: "Tencent HY Image 3.5 Preview", maxReferences: 4, price: "Provider pricing", description: "General generation and multi-reference editing." },
  { id: GROK_IMAGE_MODEL, label: "Grok Imagine Image 2.0", maxReferences: 3, price: "From US$0.04/image + reference fees", description: "Image generation and reference editing." },
  { id: MUSE_IMAGE_MODEL, label: "Meta Muse Image", maxReferences: 4, price: "US$0.01/image", description: "Image composition and editing with references." },
  { id: "recraft/recraft-v4.1", label: "Recraft V4.1", maxReferences: 1, price: "US$0.035/image", description: "Concept art, design and photography." },
  { id: "recraft/recraft-v4", label: "Recraft V4", maxReferences: 1, price: "US$0.04/image", description: "Illustrations, symbols and typography." },
] as const;
export type CloudArtworkModelId = typeof cloudArtworkModels[number]["id"];
export function getCloudArtworkModel(id: string) { return cloudArtworkModels.find(model => model.id === id); }

export const TENCENT_IMAGE_MODEL="tencent/hy-image-v3.5-preview";
export const TENCENT_RESOLUTIONS=["1K","1.5K","2K","4K"] as const;
export type TencentResolution=typeof TENCENT_RESOLUTIONS[number];
export function supportsTencentResolution(model:string|undefined,resolution:string|undefined):boolean {return resolution===undefined||(model===TENCENT_IMAGE_MODEL&&TENCENT_RESOLUTIONS.some(r=>r===resolution));}

export const TENCENT_ASPECT_RATIOS = ["1:1", "1:2", "1:4", "2:1", "2:3", "3:2", "3:4", "4:1", "4:3", "4:5", "5:4", "9:16", "16:9"] as const;
export const TENCENT_REFERENCE_MODES = ["identity", "match", "shared"] as const;
export const TENCENT_FACE_CROP_SIZE = 768;
export const TENCENT_FACE_CROP_MAX_LENGTH = 350_000;
export type TencentAspectRatio = typeof TENCENT_ASPECT_RATIOS[number];
export type TencentReferenceMode = typeof TENCENT_REFERENCE_MODES[number];
export type TencentFaceCrop = { path: string; jpeg: string };
