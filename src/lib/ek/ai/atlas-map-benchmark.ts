import {ATLAS_FINAL_GPT} from "../atlas-final-artwork";
import { ATLAS_TERRAIN_ONLY } from "../world-artwork-prompt";
import {TENCENT_IMAGE_MODEL,type TencentAspectRatio,type TencentResolution} from "./cloud-artwork-models";
import {STYLE_COLOUR_DIRECTION,type StyleRules} from "../map-styles";
import type {WorldPlan} from "../world-plan";
import {plannedLandCoverage} from "../world-land-balance";
import {polarDirection} from "../polar-settings";
import {orbitalTerrainPrompt} from "../atlas-map-scale";

export const ATLAS_MAP_TEST_MODELS=[
 {id:ATLAS_FINAL_GPT,label:"GPT Sunburst · Balanced",maxReferences:1,resolution:undefined},
 {id:TENCENT_IMAGE_MODEL,label:"Tencent HY Image 3.5",maxReferences:1,resolution:"2K"},
 {id:"bytedance-seed/seedream-5-5",label:"Seedream 5.5",maxReferences:1,resolution:"2K"},
 {id:"recraft/recraft-v4.1-utility",label:"Recraft V4.1 Utility",maxReferences:1,resolution:undefined},
] as const;
export type AtlasMapTestModel=typeof ATLAS_MAP_TEST_MODELS[number]["id"];
export const atlasMapTestModel=(id:string)=>ATLAS_MAP_TEST_MODELS.find(m=>m.id===id);
const ASPECTS:Record<string,TencentAspectRatio>={"2048x1024":"2:1","1536x1024":"3:2","1024x1024":"1:1","1024x1536":"2:3"};
export function atlasBenchmarkSettings(id:string,size:string):{aspectRatio:TencentAspectRatio;resolution?:TencentResolution}|null{
 const model=atlasMapTestModel(id),aspectRatio=Object.hasOwn(ASPECTS,size)?ASPECTS[size]:undefined;
 return model&&aspectRatio?{aspectRatio,resolution:model.resolution}:null;
}
export function supportsAtlasBenchmark(size:string){return Object.hasOwn(ASPECTS,size);}
function bounded(text:string,max:number){
 // Keep the shared prompt under the most restrictive local image-prompt budget.
 const encoder=new TextEncoder();let out="",bytes=0;
 for(const c of text){const n=encoder.encode(c).length;if(bytes+n>max)break;out+=c;bytes+=n;}
 return out;
}
/** One identical compact instruction for all candidates; the reference carries geometry. */
export function atlasBenchmarkPrompt(rules:StyleRules,brief:string,globe:boolean,plan?:WorldPlan,pixels?:number){
 const coverage=plan?plannedLandCoverage(plan):null;
 return [
  "IMAGE EDIT — render the attached authoritative physical fantasy world map as finished cartography. It is the exact geometry, not a style suggestion. Preserve every coastline, island, lake, river course, mountain location and biome extent at the same normalized coordinates. Keep the same framing and projection. Change visual treatment only; do not add major geographic features. This is a fictional planet, not Earth. Never substitute real-world geography.",
  plan?`Retain ${plan.landmasses?.length??0} landmass outlines${coverage===null?"":`, about ${Math.round(coverage*100)}% of the rectangular image is land`}. Preserve the ocean gaps, including polar ocean; satellite realism describes surface treatment only.`:"",
  plan?.polarSettings?polarDirection(plan.polarSettings)+" Preserve pale blue sea ice over ocean. Never interpret it as permanent land.":"",
  globe?"Use one continuous seamless 2:1 equirectangular world texture; north pole at top, south pole at bottom, equator halfway down. The left and right edges are the same meridian. No globe curvature or interrupted hemispheres.":"Use the same flat, edge-to-edge top-down map projection as the input.",
  orbitalTerrainPrompt("world",plan?.spanKm,pixels,{compact:true}),
  "Render only the supplied natural features into the base image. Do not draw political boundaries, region guides, labels, grids, text, frames, clouds, legends or compass roses.",
  STYLE_COLOUR_DIRECTION+" Terrain style: "+bounded(rules.terrain,280)+". Linework: "+bounded(rules.linework,100)+". Texture: "+bounded(rules.texture,130)+". Style notes: "+bounded(rules.notes??"",100)+".",
  "Author's world direction (only where compatible with the fixed geography): "+bounded(brief,200),
  plan?.customBiomes?.length?"Authored biome materials: "+bounded(plan.customBiomes.map(b=>b.name+": "+b.look).join("; "),160):"",
  ATLAS_TERRAIN_ONLY,
 ].join("\n\n");
}
