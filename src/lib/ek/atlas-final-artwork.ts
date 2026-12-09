import {z} from "zod";
export const ATLAS_FINAL_GPT="openai/gpt-image-2.6-sunburst",ATLAS_FINAL_TENCENT="tencent/hy-image-v3.5-preview";
export const ATLAS_FINAL_GPT_SIZE="3840x1920",ATLAS_FINAL_TENCENT_SIZE="4096x2048";
export const ATLAS_FINAL_MAX_BYTES=18*1024*1024;
export const atlasFinalArtistSchema=z.enum(["gpt","tencent"]);
export type AtlasFinalArtist=z.infer<typeof atlasFinalArtistSchema>;
export const atlasFinalArtworkSchema=z.object({
 id:z.string().uuid(),artist:atlasFinalArtistSchema,
 width:z.number().int().min(1024).max(4096),height:z.number().int().min(512).max(2048),
 mime:z.enum(["image/png","image/webp","image/jpeg"]),bytes:z.number().int().positive().max(ATLAS_FINAL_MAX_BYTES),
}).refine(a=>a.width===a.height*2,"Final artwork must be a full 2:1 globe.");
export type AtlasFinalArtwork=z.infer<typeof atlasFinalArtworkSchema>;
export const atlasFinalSize=(artist:AtlasFinalArtist)=>artist==="gpt"?ATLAS_FINAL_GPT_SIZE:ATLAS_FINAL_TENCENT_SIZE;
export const atlasFinalModel=(artist:AtlasFinalArtist)=>artist==="gpt"?ATLAS_FINAL_GPT:ATLAS_FINAL_TENCENT;
export function atlasFinalPath(userId:string,art:AtlasFinalArtwork){
 const ext=art.mime==="image/png"?"png":art.mime==="image/webp"?"webp":"jpg";
 return userId+"/"+art.id+"/guided-final."+ext;
}
