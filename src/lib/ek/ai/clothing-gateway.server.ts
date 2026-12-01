import { generateOpenRouterArtwork } from "./openrouter-artwork.server";
import { clothingModels, isWardrobeConceptModel, type ClothingModel } from "../clothing";
import type { LoadedReference } from "./artwork-reference.server";
export const [clothingModel, riverflowClothingModel] = clothingModels;
export function generateClothing(key:string,image:Blob,prompt:string,size:string,signal?:AbortSignal,quality:"medium"|"high"="medium",model:ClothingModel=clothingModel){
  const concept = isWardrobeConceptModel(model);
  const references:LoadedReference[]=[{path:"base",label:concept ? "Original character figure" : "Original base figure; preserve exact pose, canvas and garment placement",image}];
  return concept
    ? generateOpenRouterArtwork(key,prompt,size,false,references,signal,model)
    : generateOpenRouterArtwork(key,prompt,size,true,references,signal,undefined,{legacyModel:model,quality});
}
