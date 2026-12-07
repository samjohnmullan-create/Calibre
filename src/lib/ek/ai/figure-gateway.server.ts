import {TENCENT_IMAGE_MODEL} from "./cloud-artwork-models";
import {FIGURE_BACKDROP_LABELS,type FigureBackdrop} from "../figure-backdrop";
import { generateOpenRouterArtwork } from "./openrouter-artwork.server";
import { FIGURE_MODELS, figureSize, type FigureModel, type FigureResolution } from "../culture";
import type { LoadedReference } from "./artwork-reference.server";
/** Independent Calibre figure generation uses the same native-alpha engine as clothing. */
export const figureModel = FIGURE_MODELS[0];
export function generateBaseFigure(key:string,prompt:string,refs:LoadedReference[]=[],signal?:AbortSignal,quality:"medium"|"high"="medium",model:FigureModel=figureModel,resolution:FigureResolution="standard",backdrop:FigureBackdrop="magenta"){
  if(model===TENCENT_IMAGE_MODEL)return generateOpenRouterArtwork(key,prompt+"\nUse references only for the subject’s identity, anatomy and markings. Keep the neutral undergarment base and uncropped A-pose. Background must be uniformly "+FIGURE_BACKDROP_LABELS[backdrop]+", intended for subsequent local background removal; no shadows or scenery.",figureSize(model),false,refs,signal,TENCENT_IMAGE_MODEL,{cloudResolution:"1K",tencent:{aspectRatio:"2:3"}});
  return generateOpenRouterArtwork(key,prompt+"\nUse references only for the subject's identity, anatomy and markings. Keep the neutral undergarment base and transparent background.", figureSize(model,resolution),true,refs,signal,undefined,{legacyModel:model,quality});
}
