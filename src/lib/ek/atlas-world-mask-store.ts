import type {QueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {featuresQuery,layersQuery,loreIndexQuery,qk,type Feature,type MapRow,type Layer} from "./api";
import {readWorldMask,validWorldMaskStyle,worldMaskType,worldMaskLore,maskLayerName,WORLD_MASK_GROUPS,worldMaskCoast,worldMaskSurface,maskSurfaceAnchor,MAX_WORLD_MASK_BATCH,type WorldMask} from "./atlas-world-masks";
import {displayArtworkPath} from "./atlas-visual-revisions";
import {loadWorldPlan,loadWater} from "./map-files";
import {worldPlanPath} from "./world-plan";
import {hydrologyPath} from "./hydrology";
import {matchesMapArtwork} from "./elevation";
import {outlineError} from "./atlas-outline-edit";

async function verified(qc:QueryClient,map:MapRow){
 const [fresh,layers,lore,features]=await Promise.all([
  supabase.from("maps").select("id,project_id,scale,image_path,width,height,visual_artwork,updated_at").eq("project_id",map.project_id).eq("id",map.id).single(),
  qc.fetchQuery({...layersQuery(map.project_id),staleTime:0}),
  qc.fetchQuery({...loreIndexQuery(map.project_id),staleTime:0}),
  qc.fetchQuery({...featuresQuery(map.id),staleTime:0})
 ]);
 if(fresh.error||fresh.data?.scale!=="world"||fresh.data.image_path!==map.image_path||fresh.data.width!==map.width||fresh.data.height!==map.height||fresh.data.updated_at!==map.updated_at||displayArtworkPath(fresh.data)!==displayArtworkPath(map))throw Error("Map changed. Reopen World terrain to keep masks aligned.");
 return {layers,lore,features};
}
async function deterministicLayerId(projectId:string,name:string){
 const b=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(projectId+":"+name)));
 b[6]=(b[6]&15)|128;b[8]=(b[8]&63)|128;
 const h=Array.from(b.slice(0,16),x=>x.toString(16).padStart(2,"0")).join("");
 return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-");
}
async function refresh(qc:QueryClient,map:MapRow){
 await qc.invalidateQueries({queryKey:qk.features(map.id)});
 void qc.invalidateQueries({predicate:q=>["entryFeatures","childFeatures","enclosingAreas","atlas-shared-context"].includes(String(q.queryKey[0]))});
}
export async function saveWorldMask(qc:QueryClient,map:MapRow,mask:WorldMask){
 const meta=validWorldMaskStyle(mask.meta),type=meta&&worldMaskType(meta.type);
 if(!meta||!type||mask.legacy)throw Error("Choose valid world terrain.");
 if(meta.mode==="area"&&outlineError(mask.geometry,true))throw Error("Draw a non-intersecting area outline.");
 const {features,layers,lore}=await verified(qc,map);
 if(worldMaskSurface(meta.type)!=="both"){
  const [p,w]=await Promise.all([loadWorldPlan(worldPlanPath(map.project_id,map.id)),loadWater(hydrologyPath(map.project_id,map.id))]);
  const plan=matchesMapArtwork(p,map.image_path)&&(!p?.elevation.sourceImagePath||p.elevation.sourceImagePath===map.image_path)?p:null;
  const coast=worldMaskCoast(map,features,layers,plan,matchesMapArtwork(w,map.image_path)?w:plan);
  if(!coast)throw Error("Register the coastline first.");
  if(!maskSurfaceAnchor(mask,map.width??1,map.height??1,coast))throw Error("The mask does not overlap its allowed physical surface.");
 }
 if(mask.loreId&&!worldMaskLore(map,lore,type[1]).some(e=>e.id===mask.loreId))throw Error("Choose established public lore from the appropriate world and category.");
 const old=features.find(f=>f.id===mask.id);
 if(old&&(!readWorldMask(old)||!layers.some(l=>l.id===old.layer_id&&l.visible&&!l.locked)))throw Error("This mask is locked, hidden or no longer editable.");
 const name=maskLayerName(type[1]),group=WORLD_MASK_GROUPS.find(g=>g.id===type[1])!;
 let layer=layers.find(l=>l.name===name&&l.category===group.category);
 if(!layer){
  const id=await deterministicLayerId(map.project_id,name);
  const created=await supabase.from("overlay_layers").insert({id,project_id:map.project_id,name,category:group.category,color:type[3],sort:Math.max(0,...layers.map(l=>l.sort+1))}).select("*").single();
  if(created.error||!created.data){await qc.invalidateQueries({queryKey:qk.layers(map.project_id)});throw Error("Layer creation could not be confirmed. Reopen World terrain.");}
  layer=created.data;await qc.invalidateQueries({queryKey:qk.layers(map.project_id)});
 }
 if(!layer.visible||layer.locked)throw Error("Show and unlock "+name+" before editing.");
 const row={id:mask.id,project_id:map.project_id,map_id:map.id,kind:meta.mode==="brush"?"line":"area",geometry:mask.geometry,style:{atlas_world_mask:meta,color:type[3]},lore_entry_id:mask.loreId,label:mask.loreId?null:mask.name.trim().slice(0,120)||type[2],layer_id:layer.id,sort:old?.sort??Math.max(0,...features.map(f=>f.sort+1)),is_secret:false};
 if(!readWorldMask(row as unknown as Feature))throw Error("Draw a valid mask before saving.");
 const result=old?await supabase.from("map_features").update({...row,updated_at:new Date().toISOString()} as never).eq("project_id",map.project_id).eq("map_id",map.id).eq("id",old.id).eq("updated_at",old.updated_at).select("id").single()
 :await supabase.from("map_features").insert(row as never).select("id").single();
 if(result.error||!result.data)throw Error(result.error?.message??"Could not confirm the saved mask.");
 await refresh(qc,map);
}

/** Save one paint session in a single feature insert. Retain stable IDs for
 * retry and never update a previously persisted stroke during a batch. */
export async function saveWorldMasks(qc:QueryClient,map:MapRow,masks:readonly WorldMask[]){
 if(!masks.length)return;
 if(masks.length>MAX_WORLD_MASK_BATCH||new Set(masks.map(m=>m.id)).size!==masks.length)throw Error("Save a smaller set of terrain strokes.");
 const {features,layers,lore}=await verified(qc,map);
 const checked=masks.map(mask=>{
  const meta=validWorldMaskStyle(mask.meta),type=meta&&worldMaskType(meta.type);
  if(!meta||!type||mask.legacy||!readWorldMask({id:mask.id,kind:meta.mode==="brush"?"line":"area",geometry:mask.geometry,style:{atlas_world_mask:meta},label:mask.name,lore_entry_id:mask.loreId,layer_id:null,sort:0}))throw Error("Draw a valid terrain mask.");
  if(meta.mode==="area"&&outlineError(mask.geometry,true))throw Error("Draw a non-intersecting area outline.");
  if(mask.loreId&&!worldMaskLore(map,lore,type[1]).some(e=>e.id===mask.loreId))throw Error("Choose established public lore from the appropriate world and category.");
  return {mask,meta,type};
 });
 if(checked.some(m=>worldMaskSurface(m.meta.type)!=="both")){
  const [p,w]=await Promise.all([loadWorldPlan(worldPlanPath(map.project_id,map.id)),loadWater(hydrologyPath(map.project_id,map.id))]);
  const plan=matchesMapArtwork(p,map.image_path)&&(!p?.elevation.sourceImagePath||p.elevation.sourceImagePath===map.image_path)?p:null;
  const coast=worldMaskCoast(map,features,layers,plan,matchesMapArtwork(w,map.image_path)?w:plan);
  if(!coast)throw Error("Register the coastline first.");
  for(const {mask,meta} of checked)if(worldMaskSurface(meta.type)!=="both"&&!maskSurfaceAnchor(mask,map.width??1,map.height??1,coast))throw Error("One of the terrain strokes no longer overlaps its allowed physical surface.");
 }
 const byName=new Map(layers.map(l=>[l.name,l])),groups=new Map<string,Layer>();
 // Verify every layer before writing any strokes.
 for(const {type} of checked){
  const name=maskLayerName(type[1]),group=WORLD_MASK_GROUPS.find(g=>g.id===type[1])!;
  if(groups.has(name))continue;
  let layer=byName.get(name);
  if(layer&&layer.category!==group.category)throw Error("A world mask layer has an incompatible category.");
  if(layer&&(!layer.visible||layer.locked))throw Error("Show and unlock "+name+" before painting.");
  if(!layer){
   const id=await deterministicLayerId(map.project_id,name);
   const result=await supabase.from("overlay_layers").insert({id,project_id:map.project_id,name,category:group.category,color:type[3],sort:Math.max(0,...layers.map(l=>l.sort+1))+groups.size}).select("*").single();
   if(result.error||!result.data){await qc.invalidateQueries({queryKey:qk.layers(map.project_id)});throw Error("Layer creation could not be confirmed. Retry saving your strokes.");}
   layer=result.data;byName.set(name,layer);
  }
  if(!layer.visible||layer.locked)throw Error("Show and unlock "+name+" before painting.");
  groups.set(name,layer);
 }
 await qc.invalidateQueries({queryKey:qk.layers(map.project_id)});
 const existing=new Map(features.map(f=>[f.id,f]));
 let next=Math.max(0,...features.map(f=>f.sort+1));
 const rows=checked.flatMap(({mask,meta,type})=>{
  const layer=groups.get(maskLayerName(type[1]))!,label=mask.loreId?null:mask.name.trim().slice(0,120)||type[2];
  const old=existing.get(mask.id);
  if(old){
   const saved=readWorldMask(old);
   const same=saved&&saved.layerId===layer.id&&saved.loreId===mask.loreId&&old.label===label&&JSON.stringify(saved.geometry)===JSON.stringify(mask.geometry)&&saved.meta.type===meta.type&&saved.meta.mode===meta.mode&&saved.meta.width===meta.width&&saved.meta.strength===meta.strength&&saved.meta.feather===meta.feather;
   if(!same)throw Error("A stroke changed while saving. Review the saved masks before retrying.");
   return []; // The same batch may have succeeded before an interrupted response.
  }
  return [{id:mask.id,project_id:map.project_id,map_id:map.id,kind:meta.mode==="brush"?"line":"area",geometry:mask.geometry,style:{atlas_world_mask:meta,color:type[3]},lore_entry_id:mask.loreId,label,layer_id:layer.id,sort:next++,is_secret:false}];
 });
 if(rows.length){
  const result=await supabase.from("map_features").insert(rows as never).select("id");
  if(result.error||result.data?.length!==rows.length||rows.some(r=>!result.data?.some(x=>x.id===r.id))){await refresh(qc,map);throw Error(result.error?.message??"Could not confirm all terrain strokes. Retry saving.");}
 }
 await refresh(qc,map);
}
export async function removeWorldMask(qc:QueryClient,map:MapRow,id:string){
 const {features,layers}=await verified(qc,map),f=features.find(x=>x.id===id);
 if(!f||!readWorldMask(f)||!layers.some(l=>l.id===f.layer_id&&l.visible&&!l.locked))throw Error("Only an unlocked saved mask can be removed here.");
 const result=await supabase.from("map_features").delete().eq("project_id",map.project_id).eq("map_id",map.id).eq("id",id).eq("updated_at",f.updated_at).select("id").single();
 if(result.error||!result.data)throw Error("Could not confirm mask removal.");
 await refresh(qc,map);
}
