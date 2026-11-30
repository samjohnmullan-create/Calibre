import { generateOpenRouterArtwork } from "./openrouter-artwork.server";
import { FIGURE_MODELS, type FigureModel } from "../culture";
import type { LoadedReference } from "./artwork-reference.server";
/** Independent Calibre figure generation uses the same native-alpha engine as clothing. */
export const figureModel = FIGURE_MODELS[0];
export function generateBaseFigure(key:string,prompt:string,refs:LoadedReference[]=[],signal?:AbortSignal,quality:"medium"|"high"="medium",model:FigureModel=figureModel){
  return generateOpenRouterArtwork(key,prompt+"\nUse references only for the subject's identity, anatomy and markings. Keep the neutral undergarment base and transparent background.", "1024x1536",true,refs,signal,undefined,{legacyModel:model,quality});
}
