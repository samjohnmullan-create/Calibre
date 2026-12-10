import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";
import {worldPlanInputSchema,worldPlanPath,type WorldPlan} from "../world-plan";
import {cleanModel,matchesMapArtwork,elevationPath,type ElevationModel} from "../elevation";
import {hydrologyPath,hydrologySchema} from "../hydrology";
import {climatePath,cleanLatitudes,type Latitudes} from "../climate";
import type {DetailPhysical} from "../atlas-detail-context";
import type {SpatialMap} from "../atlas-spatial-context";
async function read(db:SupabaseClient<Database>,path:string){
 const bucket=db.storage.from("project-files"),i=path.lastIndexOf("/"),name=path.slice(i+1);
 const list=await bucket.list(path.slice(0,i),{search:name,limit:100});
 if(list.error)throw Error("Physical data unavailable.");
 if(!list.data?.some(f=>f.name===name)){if((list.data?.length??0)<100)return null;}
 const {data,error}=await bucket.download(path);if(error||!data||data.size>2_000_000)throw Error("Physical data unavailable.");
 return JSON.parse(await data.text()) as unknown;
}
export async function loadAtlasPhysical(db:SupabaseClient<Database>,m:SpatialMap&{image_path:string|null}):Promise<DetailPhysical|null>{
 if(!m.image_path||!m.width||!m.height)return null;
 const [rawPlan,rawElevation,rawWater,rawLat]=await Promise.all([read(db,worldPlanPath(m.project_id,m.id)),read(db,elevationPath(m.project_id,m.id)),read(db,hydrologyPath(m.project_id,m.id)),read(db,climatePath(m.project_id,m.id))]);
 const p=rawPlan===null?null:worldPlanInputSchema.parse(rawPlan);
 const plan=p&&matchesMapArtwork(p,m.image_path)&&(!p.elevation.sourceImagePath||p.elevation.sourceImagePath===m.image_path)?p:null;
 const e=rawElevation as ElevationModel|null;
 if(e&&(!Array.isArray(e.peaks)||!Array.isArray(e.ridges)||!Array.isArray(e.plateaus)||e.version!==1||!Number.isFinite(e.lowlandM)))throw Error("Invalid elevation");
 const elevation=e&&matchesMapArtwork(e,m.image_path)?cleanModel(e):plan?.elevation??null;
 const w=rawWater===null?null:hydrologySchema.parse(rawWater),water=w&&matchesMapArtwork(w,m.image_path)?w:plan;
 const l=rawLat as Latitudes|null;
 const latitudes=l&&Number.isFinite(l.north)&&Number.isFinite(l.south)&&l.north>l.south?cleanLatitudes(l):plan?.latitudes??(m.scale==="world"?cleanLatitudes({north:90,south:-90}):null);
 return {plan,water,elevation,latitudes,spanKm:m.span_km??plan?.spanKm??null,aspect:m.width/m.height,world:m.scale==="world"&&Math.abs(m.width/m.height-2)<.01};
}
