import {
  ATLAS_FINAL_GPT, ATLAS_FINAL_GPT_SIZE, ATLAS_FINAL_TENCENT,
  ATLAS_FINAL_SEEDREAM_45, ATLAS_FINAL_SEEDREAM_55,
} from "./atlas-final-artwork";
import { isHdSize } from "./coins";

export type RenderKind = "refresh" | "region" | "settlement" | "draw-land";
export type RenderModel = { id:string; label:string };
const sizes = new Map<string,string>([
  ["1024x1024","1:1"], ["1536x1024","3:2"], ["1024x1536","2:3"],
  ["2048x2048","1:1"], ["3072x2048","3:2"], ["2048x3072","2:3"],
  ["2048x1024","2:1"], ["4096x2048","2:1"], [ATLAS_FINAL_GPT_SIZE,"2:1"],
] as const);
const tencent = {id:ATLAS_FINAL_TENCENT,label:"Tencent HY Image 3.5"};
const gpt = {id:ATLAS_FINAL_GPT,label:"GPT Sunburst"};
const seedreamHD = {id:ATLAS_FINAL_SEEDREAM_45,label:"Seedream 4.5 · 4K"};
const seedream = {id:ATLAS_FINAL_SEEDREAM_55,label:"Seedream 5.5 · 2K"};

/** Edit models must accept every reference (including the separate
 * stencil for single-land edits). The first option is the existing default. */
export function renderModels(kind:RenderKind,size:string):readonly RenderModel[]{
  const ratio = sizes.get(size);
  if(!ratio)return [];
  if(kind==="draw-land")return size===ATLAS_FINAL_GPT_SIZE?[gpt,tencent,seedreamHD]:[];
  if(!["region","refresh","settlement"].includes(kind)||size===ATLAS_FINAL_GPT_SIZE)return [];
  if(ratio==="2:1"&&kind!=="refresh")return [];
  return [tencent,isHdSize(size)?seedreamHD:seedream,gpt];
}

/** Validated settings for a map edit, separate from single-guide benchmarks. */
export function renderModelSettings(model:string,size:string) {
  const ratio=sizes.get(size);
  if(!ratio)return null;
  if(model===ATLAS_FINAL_GPT)return {
    size:size==="4096x2048"?ATLAS_FINAL_GPT_SIZE:size,
    quality:"max", background:"opaque", output_format:"webp", output_compression:100,
  };
  if(model===(isHdSize(size)?ATLAS_FINAL_SEEDREAM_45:ATLAS_FINAL_SEEDREAM_55))return {
    aspect_ratio:ratio,resolution:isHdSize(size)?"4K":"2K",output_format:"jpeg",
  };
  return null;
}

export function validDrawRenderSize(model:string,width:number,height:number) {
  if(!model||model===ATLAS_FINAL_GPT)return width===3840&&height===1920;
  return (model===ATLAS_FINAL_TENCENT||model===ATLAS_FINAL_SEEDREAM_45)
    && Number.isInteger(width)&&Number.isInteger(height)&&width>=3840&&width<=4096&&height>0
    && width*height<=16777216&&Math.abs(width/height-2)<=.01;
}
