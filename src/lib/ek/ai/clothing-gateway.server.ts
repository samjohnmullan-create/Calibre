import { generateOpenRouterArtwork } from "./openrouter-artwork.server";
import type { LoadedReference } from "./artwork-reference.server";
export const clothingModel = "openai/gpt-image-2.6-flare";
export const riverflowClothingModel = "sourceful/riverflow-v2.6-pro";
export function generateClothing(key:string,image:Blob,prompt:string,size:string,signal?:AbortSignal,quality:"medium"|"high"="medium",model:typeof clothingModel|typeof riverflowClothingModel=clothingModel){
  const references:LoadedReference[]=[{path:"base",label:"Original base figure; preserve exact pose, canvas and garment placement",image}];
  return generateOpenRouterArtwork(key,prompt,size,true,references,signal,undefined,{legacyModel:model,quality});
}
