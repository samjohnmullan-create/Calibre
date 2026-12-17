import {supabase} from "@/integrations/supabase/client";
import type {MapRow} from "./api";
import {appendVisual,selectVisual,recordArtworkSites,activeVisual,childArtworkFingerprint,type ArtworkSites,type VisualRevision,type VisualHistory} from "./atlas-visual-revisions";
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
export async function saveVisualArtwork(parent:MapRow,children:MapRow[],url:string | Blob,kind:VisualRevision["kind"],included:string[],sites?:ArtworkSites,terrain?:Record<string,string>){
 const current=await freshMap(parent);
 if(children.length){
  const {data,error}=await supabase.from("maps").select("id,parent_map_id,updated_at,calibration_status").eq("project_id",parent.project_id).in("id",children.map(c=>c.id));
  if(error||children.some(c=>!data?.some(r=>r.id===c.id&&r.parent_map_id===parent.id&&r.calibration_status==="calibrated"&&r.updated_at===c.updated_at)))throw Error("A child is uncalibrated or changed. Review its placement first.");
 }
 const id=crypto.randomUUID();
 // A region edit already has a full-resolution PNG. Never transcode the
 // unedited part of the map or turn a large PNG into a lossy revision.
 let file:Blob,img:HTMLImageElement;
 if(typeof url!=="string"){
  if(kind!=="terrain"||url.type!=="image/png"||!url.size||url.size>25*1024*1024)
   throw Error("The lossless map revision must be a PNG under 25 MB.");
  file=url;
  const objectUrl=URL.createObjectURL(file);
  try{img=await loadImage(objectUrl);}finally{URL.revokeObjectURL(objectUrl);}
 }else{
  const png=(kind==="lore"||kind==="terrain") && url.startsWith("data:image/png;base64,") && url.length<35_000_000
    ? await (await fetch(url)).blob() : null;
  file=png&&png.size<=25*1024*1024?png:await dataUrlToFile(url,"visual-"+id+".png");
  img=await loadImage(url);
 }
 const extension=file.type==="image/webp"?".webp":file.type==="image/png"?".png":null;
 if(!extension||file.size>25*1024*1024)throw Error("Visual revision must be a PNG or WebP under 25 MB.");
 const path=parent.project_id+"/maps/"+parent.id+"/visual-"+id+extension;
 const revision:VisualRevision={id,path,createdAt:new Date().toISOString(),kind,sites,terrain,width:img.naturalWidth,height:img.naturalHeight,children:[...new Set(included)],childBasis:Object.fromEntries([...Object.entries(kind==="blend"?activeVisual(current)?.childBasis??{}:{}).filter(([id])=>included.includes(id)),...children.map(c=>[c.id,childArtworkFingerprint(c)])])};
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

export async function acknowledgeArtworkSites(map:MapRow,sites:ArtworkSites){
 const current=await freshMap(map);
 await commit(current,recordArtworkSites(current,sites));
}
