import {
  ATLAS_FINAL_GPT, ATLAS_FINAL_GPT_SIZE, ATLAS_FINAL_TENCENT,
  ATLAS_FINAL_SEEDREAM_45, ATLAS_FINAL_SEEDREAM_55,
} from "./atlas-final-artwork";
import { isHdSize } from "./coins";

export const ATLAS_GPT_FLARE = "openai/gpt-image-2.6-flare";
export function isGptAtlasRenderer(model:string|undefined){return model===ATLAS_FINAL_GPT||model===ATLAS_GPT_FLARE;}

export type RenderQuality = "draft" | "balanced" | "ultra";
export const DEFAULT_RENDER_QUALITY: RenderQuality = "balanced";
export function isRenderQuality(value: unknown): value is RenderQuality {
  return value === "draft" || value === "balanced" || value === "ultra";
}
export function gptRenderQuality(value: RenderQuality): "medium" | "high" | "max" {
  return value === "draft" ? "medium" : value === "balanced" ? "high" : "max";
}
/** Draft uses the existing standard-resolution contract, while maintaining
 * the exact crop aspect ratio. Non-GPT models retain their own native tiers. */
export function renderRequestSize(model: string | undefined, size: string, quality: RenderQuality = "ultra"): string {
  if (!isGptAtlasRenderer(model) || quality !== "draft") return size;
  return ({
    "3840x1920":"2048x1024", "4096x2048":"2048x1024", "3072x2048":"1536x1024",
    "2048x3072":"1024x1536", "2048x2048":"1024x1024",
  } as Record<string,string>)[size] ?? size;
}

export type RenderKind = "refresh" | "region" | "settlement" | "draw-land";
export type RenderModel = { id:string; label:string };
const sizes = new Map<string,string>([
  ["1024x1024","1:1"], ["1536x1024","3:2"], ["1024x1536","2:3"],
  ["2048x2048","1:1"], ["3072x2048","3:2"], ["2048x3072","2:3"],
  ["2048x1024","2:1"], ["4096x2048","2:1"], [ATLAS_FINAL_GPT_SIZE,"2:1"],
] as const);
const tencent = {id:ATLAS_FINAL_TENCENT,label:"Tencent HY Image 3.5"};
const gpt = {id:ATLAS_FINAL_GPT,label:"GPT Sunburst"};
const flare = {id:ATLAS_GPT_FLARE,label:"GPT Flare · faster"};
const seedreamHD = {id:ATLAS_FINAL_SEEDREAM_45,label:"Seedream 4.5 · 4K"};
const seedream = {id:ATLAS_FINAL_SEEDREAM_55,label:"Seedream 5.5 · 2K"};

/** Edit models must accept every reference (including the separate
 * stencil for single-land edits). The first option is the existing default. */
export function renderModels(kind:RenderKind,size:string):readonly RenderModel[]{
  const ratio = sizes.get(size);
  if(!ratio)return [];
  if(kind==="draw-land")return size===ATLAS_FINAL_GPT_SIZE?[gpt,tencent,seedreamHD,flare]:[];
  if(!["region","refresh","settlement"].includes(kind)||size===ATLAS_FINAL_GPT_SIZE)return [];
  if(ratio==="2:1"&&kind!=="refresh")return [];
  return [tencent,isHdSize(size)?seedreamHD:seedream,gpt,flare];
}

/** Validated settings for a map edit, separate from single-guide benchmarks. */
export function renderModelSettings(model:string,size:string,quality:"medium"|"high"|"max"="max") {
  const ratio=sizes.get(size);
  if(!ratio)return null;
  if(isGptAtlasRenderer(model))return {
    size:size==="4096x2048"?ATLAS_FINAL_GPT_SIZE:size,
    quality, background:"opaque", output_format:"webp", output_compression:100,
  };
  if(model===(isHdSize(size)?ATLAS_FINAL_SEEDREAM_45:ATLAS_FINAL_SEEDREAM_55))return {
    aspect_ratio:ratio,resolution:isHdSize(size)?"4K":"2K",output_format:"jpeg",
  };
  return null;
}

export function validDrawRenderSize(model:string,width:number,height:number,quality:RenderQuality="ultra") {
  if(!model||isGptAtlasRenderer(model))return quality==="draft"?width===2048&&height===1024:width===3840&&height===1920;
  return (model===ATLAS_FINAL_TENCENT||model===ATLAS_FINAL_SEEDREAM_45)
    && Number.isInteger(width)&&Number.isInteger(height)&&width>=3840&&width<=4096&&height>0
    && width*height<=16777216&&Math.abs(width/height-2)<=.01;
}
