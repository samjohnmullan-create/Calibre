import type {Feature,Layer,MapRow,LoreEntry} from "./api";
import {validMapTransform} from "./atlas-integrity";
import {clipDetailGeometry} from "./atlas-detail-context";
import {periodsOverlap} from "./atlas-feature-history";
import {withRegionBoundaries} from "./territories";
import {isCanonical} from "./canon-status";
import {outlineError} from "./atlas-outline-edit";
import type {Pt} from "./geometry";
export type InheritedCandidate={key:string;source:Feature;geometry:Pt[];name:string;status:"ready"|"existing"|"blocked";reason:string};
type MapInfo=Pick<MapRow,"id"|"project_id"|"realm_id"|"parent_map_id"|"calibration_status"|"transform">;
type Entry=Pick<LoreEntry,"id"|"project_id"|"realm_id"|"name"|"is_secret"|"properties">;
type LayerInfo=Pick<Layer,"id"|"project_id"|"visible"|"locked"|"category">;
export function reviewInheritedFeatures(parent:MapInfo,child:MapInfo,parentFeatures:Feature[],childFeatures:Feature[],entries:readonly Entry[],layers:readonly LayerInfo[]){
 const tf=validMapTransform(child.transform);
 if(!tf||child.calibration_status!=="calibrated"||child.parent_map_id!==parent.id||child.project_id!==parent.project_id||child.realm_id!==parent.realm_id||!child.realm_id)return {error:"Confirm same-world calibration before copying parent features.",items:[] as InheritedCandidate[]};
 const entryById=new Map(entries.filter(e=>e.project_id===parent.project_id&&!e.is_secret&&isCanonical(e.properties)).map(e=>[e.id,e])),layerById=new Map(layers.filter(l=>l.project_id===parent.project_id).map(l=>[l.id,l]));
 const target=childFeatures.filter(f=>f.project_id===child.project_id&&f.map_id===child.id);
 const items:InheritedCandidate[]=[];
 for(const f of withRegionBoundaries(parentFeatures.filter(f=>f.project_id===parent.project_id&&f.map_id===parent.id))){
  const e=f.lore_entry_id?entryById.get(f.lore_entry_id):null,l=f.layer_id?layerById.get(f.layer_id):null;
  if(!e||f.is_secret||e.realm_id&&e.realm_id!==child.realm_id||!["marker","line","area"].includes(f.kind))continue;
  const add=(status:InheritedCandidate["status"],reason:string,geometry:Pt[]=[],i=0)=>items.push({key:f.id+":"+i,source:f,geometry,name:e.name,status,reason});
  if(!l?.visible||l.locked||["fog","notes","landmass","climate"].includes(l.category)||f.style.region_proposal){continue;}
  let pieces:Pt[][];
  try{pieces=clipDetailGeometry(f.geometry,f.kind,tf);}catch{add("blocked","This boundary cannot be represented in the child.");continue;}
  if(!pieces.length)continue;
  if(pieces.length>1){add("blocked","Multiple clipped parts need individual review.",pieces[0]);continue;}
  const geometry=pieces[0]!;
  if(f.kind==="area"&&geometry.length===4&&geometry.every(p=>p.every(v=>v===0||v===1)))continue;
  if(target.some(x=>x.kind===f.kind&&x.lore_entry_id===f.lore_entry_id&&periodsOverlap(x,f))){add("existing","The child already has this lore in an overlapping period.",geometry);continue;}
  if(f.kind!=="marker"&&outlineError(geometry,f.kind==="area")){add("blocked","Projected outline is invalid.",geometry);continue;}
  // Two source representations with overlapping periods are not copied
  // automatically; the author can resolve them at the parent.
  if(items.some(x=>x.source.lore_entry_id===f.lore_entry_id&&x.source.kind===f.kind&&periodsOverlap(x.source,f))){add("blocked","Another parent placement overlaps this identity and period.",geometry);continue;}
  add("ready","New clipped placement; review before copying.",geometry);
 }
 for(const row of items.filter(i=>i.status==="ready"))if(items.some(i=>i!==row&&i.source.lore_entry_id===row.source.lore_entry_id&&i.source.kind===row.source.kind&&periodsOverlap(i.source,row.source))){row.status="blocked";row.reason="Competing parent records require review before copying.";}
 return {error:null,items};
}
export function copyInheritedFeature(item:InheritedCandidate,childId:string,id:string,now:string,sort:number):Feature{
 if(item.status!=="ready")throw Error("Only a reviewed new placement may be copied.");
 const {region_feature_id:_,history_group:__,promoted_from:___,inherited_from:____,...style}=item.source.style;
 return {...item.source,id,map_id:childId,geometry:item.geometry.map(p=>[...p] as Pt),style:{...style,inherited_from:item.source.id},created_at:now,updated_at:now,sort};
}
