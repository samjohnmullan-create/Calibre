import {z} from "zod";
import {atlasEnvironmentStyleSchema,type AtlasEnvironmentStyle} from "./atlas-environment-style";
export const ATLAS_FINAL_GPT="openai/gpt-image-2.6-sunburst",ATLAS_FINAL_TENCENT="tencent/hy-image-v3.5-preview";
export const ATLAS_FINAL_GPT_SIZE="3840x1920",ATLAS_FINAL_TENCENT_SIZE="4096x2048";
export const ATLAS_FINAL_MAX_BYTES=18*1024*1024;
export const ATLAS_FINAL_SEEDREAM_55="bytedance-seed/seedream-5-5",ATLAS_FINAL_SEEDREAM_45="bytedance-seed/seedream-4.5";
export const atlasFinalArtistSchema=z.enum(["gpt","tencent","seedream55","seedream45"]);
export type AtlasFinalArtist=z.infer<typeof atlasFinalArtistSchema>;
export const atlasFinalArtworkSchema=z.object({
 id:z.string().uuid(),artist:atlasFinalArtistSchema,
 width:z.number().int().min(1024).max(8192),height:z.number().int().min(512).max(4096),
 mime:z.enum(["image/png","image/webp","image/jpeg"]),bytes:z.number().int().positive().max(ATLAS_FINAL_MAX_BYTES),
 styleRef:z.string().min(1).max(128).optional(),environment:atlasEnvironmentStyleSchema.optional(),
}).refine(a=>a.artist==="seedream45"||a.artist==="seedream55"?Math.abs(a.width/a.height-2)<=.02&&a.width*a.height<=17000000:a.width===a.height*2&&a.width<=4096,"Final artwork must be a full 2:1 globe within the native pixel budget.");
export type AtlasFinalArtwork=z.infer<typeof atlasFinalArtworkSchema>;
export type AtlasFinalRenderSettings={styleRef:string;direction:string;environment?:AtlasEnvironmentStyle};
// The size string for tier-based artists is a routing/billing class, not an asserted native dimension.
export const atlasFinalSize=(artist:AtlasFinalArtist)=>artist==="gpt"?ATLAS_FINAL_GPT_SIZE:artist==="seedream55"?"2048x1024":ATLAS_FINAL_TENCENT_SIZE;
export const atlasFinalModel=(artist:AtlasFinalArtist)=>artist==="gpt"?ATLAS_FINAL_GPT:artist==="seedream55"?ATLAS_FINAL_SEEDREAM_55:artist==="seedream45"?ATLAS_FINAL_SEEDREAM_45:ATLAS_FINAL_TENCENT;
export const atlasFinalLabel=(artist:AtlasFinalArtist)=>({gpt:"GPT Sunburst",tencent:"Tencent HY Image 3.5",seedream55:"Seedream 5.5",seedream45:"Seedream 4.5"})[artist];
export const atlasFinalRequestLabel=(artist:AtlasFinalArtist)=>artist==="gpt"?"3840 × 1920 · max quality":artist==="seedream55"?"2K native tier · 2:1":"4K native tier · 2:1";
export const atlasFinalSeedreamTier=(artist:AtlasFinalArtist)=>artist==="seedream55"?"2K" as const:artist==="seedream45"?"4K" as const:undefined;
export function atlasFinalPath(userId:string,art:AtlasFinalArtwork){
 const ext=art.mime==="image/png"?"png":art.mime==="image/webp"?"webp":"jpg";
 return userId+"/"+art.id+"/guided-final."+ext;
}
