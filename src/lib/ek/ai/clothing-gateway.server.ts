import { garmentReferenceLimit } from "../garment-references";
import { generateOpenRouterArtwork, ArtworkProviderError } from "./openrouter-artwork.server";
import { clothingModels, isWardrobeConceptModel, type ClothingModel } from "../clothing";
import type { LoadedReference } from "./artwork-reference.server";
export const [clothingModel, riverflowClothingModel] = clothingModels;
export function generateClothing(key:string,image:Blob,prompt:string,size:string,signal?:AbortSignal,quality:"medium"|"high"="medium",model:ClothingModel=clothingModel,garments:LoadedReference[]=[]){
  if(garments.length>garmentReferenceLimit(model)||garments.some(r=>r.kind!=="garment"))throw new ArtworkProviderError("This model does not support that number of garment design references.",400);
  const concept = isWardrobeConceptModel(model);
  const references:LoadedReference[]=[{path:"base",label:concept ? "Original character figure" : "Original base figure; preserve exact pose, canvas and garment placement",image},...garments];
  return concept
    ? generateOpenRouterArtwork(key,prompt,size,false,references,signal,model)
    : generateOpenRouterArtwork(key,prompt,size,true,references,signal,undefined,{legacyModel:model,quality});
}
