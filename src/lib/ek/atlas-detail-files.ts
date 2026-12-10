import {loadWorldPlan,loadElevation,loadWater,loadLatitudes} from "./map-files";
import {worldPlanPath} from "./world-plan";
import {elevationPath,matchesMapArtwork} from "./elevation";
import {hydrologyPath} from "./hydrology";
import {climatePath,cleanLatitudes} from "./climate";
import type {MapRow} from "./api";
import type {DetailPhysical} from "./atlas-detail-context";
/** All reads use the caller's existing project storage permissions. */
export async function loadDetailPhysical(map:MapRow,spanKm:number|null):Promise<DetailPhysical>{
 const [savedPlan,savedElevation,savedWater,savedLat]=await Promise.all([
  loadWorldPlan(worldPlanPath(map.project_id,map.id)),loadElevation(elevationPath(map.project_id,map.id)),
  loadWater(hydrologyPath(map.project_id,map.id)),loadLatitudes(climatePath(map.project_id,map.id))
 ]);
 const plan=matchesMapArtwork(savedPlan,map.image_path)&&(!savedPlan?.elevation.sourceImagePath||savedPlan.elevation.sourceImagePath===map.image_path)?savedPlan:null;
 const elevation=matchesMapArtwork(savedElevation,map.image_path)?savedElevation:plan?.elevation??null;
 const water=matchesMapArtwork(savedWater,map.image_path)?savedWater:plan;
 return {plan,water,elevation,latitudes:savedLat??plan?.latitudes??(map.scale==="world"?cleanLatitudes({north:90,south:-90}):null),spanKm:spanKm??plan?.spanKm??null,aspect:map.width&&map.height?map.width/map.height:1,world:map.scale==="world"&&!!map.width&&!!map.height&&Math.abs(map.width/map.height-2)<.01};
}
