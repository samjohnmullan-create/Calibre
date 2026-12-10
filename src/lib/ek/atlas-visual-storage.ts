import {supabase} from "@/integrations/supabase/client";
import type {MapRow} from "./api";
import {appendVisual,selectVisual,type VisualRevision,type VisualHistory} from "./atlas-visual-revisions";
import {dataUrlToFile,loadImage} from "./ai/map-gen-client";
async function freshMap(expected:MapRow){
 const {data,error}=await supabase.from("maps").select("*").eq("project_id",expected.project_id).eq("id",expected.id).single();
 if(error||!data||data.image_path!==expected.image_path||data.updated_at!==expected.updated_at||JSON.stringify(data.visual_artwork??null)!==JSON.stringify(expected.visual_artwork??null))throw Error("Map or artwork history changed. Close and reopen the review.");
 const access=await supabase.rpc("can_edit_project",{_project:expected.project_id});if(access.error||!access.data)throw Error("Only world editors can approve artwork.");
 return data;
}
async function commit(map:MapRow,history:VisualHistory){
 // Compare-and-swap. No update to the source image, dimensions, terrain,
 // geometry or child calibration. Existing RLS applies to the new column.
 const {data,error}=await supabase.from("maps").update({visual_artwork:history as never,updated_at:new Date().toISOString()}).eq("project_id",map.project_id).eq("id",map.id).eq("updated_at",map.updated_at).eq("image_path",map.image_path!).select("id").maybeSingle();
 if(error||!data)throw Error("Artwork approval not confirmed. Refresh before trying again.");
}
export async function saveVisualArtwork(parent:MapRow,children:MapRow[],url:string,kind:VisualRevision["kind"],included:string[]){
 const current=await freshMap(parent);
 if(children.length){
  const {data,error}=await supabase.from("maps").select("id,parent_map_id,updated_at,calibration_status").eq("project_id",parent.project_id).in("id",children.map(c=>c.id));
  if(error||children.some(c=>!data?.some(r=>r.id===c.id&&r.parent_map_id===parent.id&&r.calibration_status==="calibrated"&&r.updated_at===c.updated_at)))throw Error("A child is uncalibrated or changed. Review its placement first.");
 }
 const id=crypto.randomUUID(),file=await dataUrlToFile(url,"visual-"+id+".png"),img=await loadImage(url),extension=file.type==="image/webp"?".webp":file.type==="image/png"?".png":null;
 if(!extension||file.size>25*1024*1024)throw Error("Visual revision must be a PNG or WebP under 25 MB.");
 const path=parent.project_id+"/maps/"+parent.id+"/visual-"+id+extension;
 const revision:VisualRevision={id,path,createdAt:new Date().toISOString(),kind,width:img.naturalWidth,height:img.naturalHeight,children:[...new Set(included)]};
 const next=appendVisual(current,revision);
 const previous=await supabase.from("map_assets").select("version").eq("project_id",parent.project_id).eq("map_id",parent.id).order("version",{ascending:false}).limit(1);
 if(previous.error)throw Error("Could not read artwork versions.");
 const up=await supabase.storage.from("project-files").upload(path,file,{upsert:false,contentType:file.type});
 if(up.error)throw up.error;
 const asset=await supabase.from("map_assets").insert({project_id:parent.project_id,map_id:parent.id,version:(previous.data?.[0]?.version??0)+1,storage_path:path,mime:file.type,size_bytes:file.size,width:revision.width,height:revision.height}).select("id").single();
 if(asset.error||!asset.data)throw Error("Artwork file uploaded but not registered. The active artwork was not changed; ask an editor to inspect the asset.");
 // A failed or ambiguous final update retains the registered asset for
 // recovery; never remove a possibly referenced storage object.
 await commit(current,next);
}
export async function restoreVisualArtwork(parent:MapRow,id:string|null){
 const current=await freshMap(parent);
 await commit(current,selectVisual(current,id));
}
