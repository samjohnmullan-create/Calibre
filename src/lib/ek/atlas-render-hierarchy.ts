import type {Feature,Layer,LoreEntry,MapRow} from "./api";
import {bbox,rectToAspect,applyAffine,coverageFromAffine,invertAffine,type Affine,type Pt,type Rect} from "./geometry";
import {namedAreaLayer} from "./atlas-named-geography";
import {isCanonical} from "./canon-status";
import {permanentLocation,type LocationEdge} from "./geographic-realm";
import {activeVisual,childArtworkFingerprint} from "./atlas-visual-revisions";
import {validMapTransform} from "./atlas-integrity";
import {settlementZone} from "./atlas-render-blueprint";
import {DEFAULT_STYLE_REF} from "./map-styles";

export const hierarchyScales=["world","continent","kingdom","province","region","settlement","district","building"] as const;
export const hierarchyLabel=(s:string)=>(({world:"World",continent:"Continent / island",kingdom:"Country",province:"State / province",region:"Region",settlement:"Settlement",district:"Local area",building:"Site"} as Record<string,string>)[s]??s);
export function entryRenderScale(entry:Pick<LoreEntry,"id"|"name"|"type"|"properties"|"realm_id"|"is_secret"|"summary">):string|null {
 if(entry.type==="continent"||entry.type==="kingdom"||entry.type==="settlement")return entry.type;
 if(entry.type==="landmark")return "building";
 if(entry.type!=="region"&&entry.type!=="territory")return null;
 const category=namedAreaLayer(entry);
 if(category==="historical"||category==="disputed"||category==="subsurface")return null;
 return category==="state"?"kingdom":category==="administrative"||category==="political"||entry.type==="territory"?"province":"region";
}
export function wholeAreaFrame(points:readonly Pt[],w:number,h:number,margin=.19):Rect|null{
 if(points.length<3||!points.every(p=>p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1))||!(w>0&&h>0))return null;
 const b=points.reduce((b,[x,y])=>({x0:Math.min(b.x0,x),y0:Math.min(b.y0,y),x1:Math.max(b.x1,x),y1:Math.max(b.y1,y)}),{x0:1,y0:1,x1:0,y1:0}),dx=b.x1-b.x0,dy=b.y1-b.y0;
 if(dx<=0||dy<=0)return null;
 const p={x0:Math.max(0,b.x0-dx*margin),y0:Math.max(0,b.y0-dy*margin),x1:Math.min(1,b.x1+dx*margin),y1:Math.min(1,b.y1+dy*margin)};
 const aspect=(p.x1-p.x0)*w/((p.y1-p.y0)*h);
 for(const a of [1.5,1,2/3].sort((a,b)=>Math.abs(Math.log(a/aspect))-Math.abs(Math.log(b/aspect)))){
  const r=rectToAspect(p,a,w,h);
  if(r.x0<=b.x0+1e-9&&r.y0<=b.y0+1e-9&&r.x1>=b.x1-1e-9&&r.y1>=b.y1-1e-9&&validMapTransform([r.x1-r.x0,0,r.x0,0,r.y1-r.y0,r.y0]))return r;
 }
 return null;
}
/** Render the selected feature in its surrounding terrain, not as an isolated
 * tile. This is reference context only: the write mask remains the saved zone.
 * At map edges or near a whole-map selection, keep the complete outline first. */
export function zoneContextFrame(points:readonly Pt[],w:number,h:number):Rect|null{
 return wholeAreaFrame(points,w,h,.4)??wholeAreaFrame(points,w,h);
}
export type RenderTarget={id:string;entryId:string|null;name:string;scale:string;rect:Rect|null;maps:MapRow[];reason?:string};
export function renderTargets(parent:MapRow,features:readonly Feature[],layers:readonly Layer[],lore:readonly LoreEntry[],relationships:readonly LocationEdge[],maps:readonly MapRow[],spanKm?:number|null):RenderTarget[]{
 const entries=new Map(lore.filter(e=>!e.is_secret&&isCanonical(e.properties)&&(!parent.realm_id||!e.realm_id||e.realm_id===parent.realm_id)).map(e=>[e.id,e]));
 const rank=(s:string)=>hierarchyScales.indexOf(s as typeof hierarchyScales[number]);
 const layerCategories=new Map(layers.map(l=>[l.id,l.category]));
 const candidates=new Map<string,{entryId:string|null;name:string;scale:string;points:Pt[];featureIds:string[];reason?:string}>();
 const outlines=new Map<string,Feature>();
 const candidateByFeature=new Map<string,string>();
 for(const f of features){
  if(f.map_id!==parent.id||f.is_secret||f.valid_from!=null||f.valid_to!=null||f.kind!=="area"||f.geometry.length<3||f.style?.region_proposal)continue;
  const e=f.lore_entry_id?entries.get(f.lore_entry_id):undefined;
  if(f.lore_entry_id&&!e)continue;
  outlines.set(f.id,f);
  if(f.lore_entry_id&&f.lore_entry_id===parent.lore_entry_id)continue;
  const category=layerCategories.get(f.layer_id??"");
  const loreScale=e?entryRenderScale(e):null;
  if(e&&!loreScale)continue;
  // A saved political border has an explicit geographic level even when
  // no lore entry was attached. Respect the island/landmass footprint too:
  // an inherited island outline is not a region within its own island map.
  const border=f.style?.atlas_border;
  const borderScale=category==="political"
    ?border==="country"?"kingdom":border==="state"?"province":border==="region"?"region":border==="area"?"district":null:null;
  const island=category==="landmass"&&(!e||loreScale==="continent"||loreScale==="region"&&(parent.scale==="world"||!!f.style?.inherited_from));
  const scale=borderScale??(island?"continent":loreScale);
  if(!scale||rank(scale)<=rank(parent.scale)||scale==="settlement"||scale==="building")continue;
  const id=e?.id??f.id, prior=candidates.get(id);
  candidateByFeature.set(f.id,id);
  if(prior){prior.points.push(...f.geometry);prior.featureIds.push(f.id);}
  else candidates.set(id,{entryId:e?.id??null,name:e?.name??f.label??(scale==="continent"?"Island ":hierarchyLabel(scale)+" ")+f.id.slice(0,6),scale,points:[...f.geometry],featureIds:[f.id]});
 }
 // A settlement marker is a render target only when its canonical physical
 // footprint can be located. Never invent a diameter or silently shrink it.
 if(rank(parent.scale)<rank("settlement"))for(const e of entries.values()){
  if(e.type!=="settlement"||e.id===parent.lore_entry_id)continue;
  const pins=features.filter(f=>f.map_id===parent.id&&f.lore_entry_id===e.id&&f.kind==="marker"&&!f.is_secret&&f.valid_from==null&&f.valid_to==null&&f.geometry.length===1);
  if(!pins.length)continue;
  const box=pins.length===1?settlementZone(e.properties,pins[0].geometry[0],spanKm??parent.span_km,parent.width??0,parent.height??0):null;
  candidates.set(e.id,{entryId:e.id,name:e.name,scale:"settlement",points:box?.inside?box.geometry:[],featureIds:[],reason:pins.length!==1?"Resolve duplicate town placements.":!box?"Set a real map width and settlement size in lore.":!box.inside?"The settlement extends outside this map.":undefined});
 }
 // Skip intermediate levels only when no mapped canonical intermediate exists.
 // Never infer a country from a region's name or rewrite an existing parent.
 const ancestors=(id:string)=>{
  const out=new Set<string>(),stack=[id];
  while(stack.length){const next=stack.pop()!;for(const r of relationships)if(permanentLocation(r)&&r.source_id===next&&entries.has(r.target_id)&&r.target_id!==id&&!out.has(r.target_id)){out.add(r.target_id);stack.push(r.target_id);}}
  return out;
 };
 const children=maps.filter(m=>m.parent_map_id===parent.id&&m.project_id===parent.project_id&&m.realm_id===parent.realm_id&&(!m.lore_entry_id||entries.has(m.lore_entry_id)));
 return [...candidates].flatMap(([id,t])=>{
  const chain=t.entryId?ancestors(t.entryId):new Set<string>();
  const intermediate=[...chain].filter(a=>a!==parent.lore_entry_id&&candidates.has(a)&&rank(candidates.get(a)!.scale)<rank(t.scale));
  // Drawn states/countries also have explicit feature-to-feature parents.
  // Follow only public, permanent outlines on this map, never infer by
  // overlap or suppress the children of the map's own footprint.
  const hasBorderAncestor=t.featureIds.some(fid=>{
   const seen=new Set([fid]);let next=outlines.get(fid)?.style?.atlas_parent;
   while(next&&!seen.has(next)){
    seen.add(next);
    const ancestor=candidateByFeature.get(next);
    if(ancestor&&ancestor!==id&&rank(candidates.get(ancestor)!.scale)<rank(t.scale))return true;
    next=outlines.get(next)?.style?.atlas_parent;
   }
   return false;
  });
  if(intermediate.length||hasBorderAncestor)return [];
  // Explicit conflicting geographic homes must be resolved in lore first.
  const explicitParents=[...chain].filter(a=>entries.get(a)?.type!=="world");
  const reason=t.reason??(parent.lore_entry_id&&parent.scale!=="world"&&explicitParents.length&&!chain.has(parent.lore_entry_id)?"Review this area's geographic parent in lore.":undefined);
  const rect=wholeAreaFrame(t.points,parent.width??0,parent.height??0);
  const related=children.filter(m=>t.entryId?m.lore_entry_id===t.entryId:!m.lore_entry_id&&m.name===t.name&&m.scale===t.scale);
  return [{id,entryId:t.entryId,name:t.name,scale:t.scale,rect,maps:related,reason}];
 }).sort((a,b)=>rank(a.scale)-rank(b.scale)||a.name.localeCompare(b.name));
}

/** The frame may contain adjacent territories. Preserve physical geography
 * and unclassified features, but do not turn an explicitly unrelated border
 * into a child of the selected territory just because the crop overlaps it. */
export function childTargetFeatures(features:readonly Feature[],target:RenderTarget|undefined):Feature[]{
 if(!target||!["continent","kingdom","province","region","district"].includes(target.scale))return [...features];
 const selected=new Set(features.filter(f=>f.kind==="area"&&(target.entryId?f.lore_entry_id===target.entryId:f.id===target.id)).map(f=>f.id));
 if(!selected.size)return [...features];
 const byId=new Map(features.map(f=>[f.id,f]));
 return features.filter(f=>{
  if(selected.has(f.id)||!f.style?.atlas_border||!f.style.atlas_parent)return true;
  const seen=new Set([f.id]);let next:string|undefined=f.style.atlas_parent;
  while(next&&!seen.has(next)){
   if(selected.has(next))return true;
   seen.add(next);
   const ancestor=byId.get(next);
   if(!ancestor)return true; // no evidence of a conflicting parent
   next=ancestor.style?.atlas_parent;
  }
  return false;
 });
}
export function childSyncStatus(parent:MapRow,child:MapRow):"Not rendered"|"Different style"|"Calibrate first"|"Up to date"|"Update available"{
 if(!child.image_path)return "Not rendered";
 if((parent.style_ref??DEFAULT_STYLE_REF)!==(child.style_ref??DEFAULT_STYLE_REF))return "Different style";
 const tf=validMapTransform(child.transform);
 if(child.calibration_status!=="calibrated"||!tf||!coverageFromAffine(tf).every(p=>p.every(n=>n>=-1e-8&&n<=1+1e-8)))return "Calibrate first";
 return activeVisual(parent)?.childBasis?.[child.id]===childArtworkFingerprint(child)?"Up to date":"Update available";
}
export function pendingDescendantUpdates(parent:MapRow,maps:readonly MapRow[],seen=new Set<string>()):boolean{
 if(seen.has(parent.id))return false;
 const next=new Set(seen).add(parent.id);
 return maps.filter(c=>c.parent_map_id===parent.id&&c.project_id===parent.project_id&&c.realm_id===parent.realm_id).some(c=>childSyncStatus(parent,c)==="Update available"||pendingDescendantUpdates(c,maps,next));
}


/** Traverse registered descendant frames, composing affine transforms without
 * copying placements or mutating ancestors. Invalid or cross-world links stop
 * traversal; legacy approximate direct children retain their previous overlay. */
export function descendantFrames(parent:MapRow,maps:readonly MapRow[]){
 const results:{map:MapRow;transform:Affine;depth:number}[]=[];
 const seen=new Set([parent.id]);
 const queue=[{map:parent,transform:[1,0,0,0,1,0] as Affine,depth:0}];
 for(let i=0;i<queue.length;i++){
  const q=queue[i];
  for(const m of maps){
   if(seen.has(m.id)||m.parent_map_id!==q.map.id||m.project_id!==parent.project_id||m.realm_id!==parent.realm_id)continue;
   const tf=validMapTransform(m.transform);
   if(!tf||!coverageFromAffine(tf).every(p=>p.every(n=>n>=-1e-8&&n<=1+1e-8))||q.depth>0&&m.calibration_status!=="calibrated")continue;
   const o=applyAffine(q.transform,applyAffine(tf,[0,0])),x=applyAffine(q.transform,applyAffine(tf,[1,0])),y=applyAffine(q.transform,applyAffine(tf,[0,1]));
   const transform:Affine=[x[0]-o[0],y[0]-o[0],o[0],x[1]-o[1],y[1]-o[1],o[1]];
   const item={map:m,transform,depth:q.depth+1};
   seen.add(m.id);results.push(item);
   if(m.calibration_status==="calibrated")queue.push(item);
  }
 }
 return results;
}
export function childCoversOutline(child:Pick<MapRow,"transform"|"calibration_status">,points:readonly Pt[]){
 const tf=validMapTransform(child.transform),inv=tf&&invertAffine(tf);
 return child.calibration_status==="calibrated"&&!!inv&&points.length>=3&&points.every(p=>applyAffine(inv,p).every(n=>n>=-1e-8&&n<=1+1e-8));
}
