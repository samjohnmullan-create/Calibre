import polygonClipping from "polygon-clipping";
import type {Feature,Layer,LoreEntry,MapRow} from "./api";
import {applyAffine,bbox,coverageFromAffine,type Pt} from "./geometry";
import {validMapTransform} from "./atlas-integrity";
import {periodsOverlap} from "./atlas-feature-history";
import {withRegionBoundaries} from "./territories";
import {isCanonical} from "./canon-status";
import {outlineError} from "./atlas-outline-edit";
import {parsePopulation} from "./settlement";
import {loreFact} from "./visual-lore";
import {polygonArea} from "./placement";
type MapInfo=Pick<MapRow,"id"|"project_id"|"parent_map_id"|"realm_id"|"scale"|"transform"|"calibration_status"|"width"|"height">;
type Entry=Pick<LoreEntry,"id"|"project_id"|"realm_id"|"name"|"type"|"is_secret"|"properties">;
type LayerInfo=Pick<Layer,"id"|"project_id"|"category"|"visible"|"locked">;
export type ReconciliationItem={source:Feature;name:string;status:"new"|"existing"|"conflict"|"local"|"blocked";reason:string;geometry:Pt[];parentFeatureId?:string};
const validPoint=(p:Pt)=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
const near=(a:Pt,b:Pt,tol:number)=>Math.hypot(a[0]-b[0],a[1]-b[1])<=tol;
function matches(a:Pt[],b:Pt[],kind:string,tol:number){
 if(a.length!==b.length||!a.length)return false;
 const match=(offset:number,reverse:boolean)=>a.every((p,i)=>near(p,b[(offset+(reverse?-i:i)+b.length)%b.length]!,tol));
 if(kind==="area")return b.some((p,i)=>near(a[0]!,p,tol)&&(match(i,false)||match(i,true)));
 return match(0,false)||kind==="line"&&match(b.length-1,true);
}
function intersects(a:Pt[],b:Pt[]){
 if(a.length<3||b.length<3)return false;
 try{const close=(r:Pt[])=>[...r,r[0]!];return polygonClipping.intersection([close(a)],[close(b)]).some(p=>p.length>0&&polygonArea(p[0] as Pt[])>1e-9);}catch{return true;}
}
function relevant(e:Entry,kind:string,g:Pt[],m:MapInfo){
 if(kind==="marker"){
  if(e.type!=="settlement"&&e.type!=="landmark")return false;
  if(m.scale==="world"){const pop=parsePopulation(loreFact(e.properties,"Population")),type=loreFact(e.properties,"Settlement type")||loreFact(e.properties,"Settlement tier");return e.type==="settlement"&&((pop??0)>=5000||/capital|city|major port|metropolis/i.test(type));}
  return true;
 }
 if(kind==="line"&&!["road","landmark"].includes(e.type))return false;
 if(kind==="area"&&!["region","kingdom","territory","biome","landmark","settlement"].includes(e.type))return false;
 const b=bbox(g);return Math.max(b.x1-b.x0,b.y1-b.y0)>=(m.scale==="world"?.008:.003);
}
export function reconcileChild(input:{parent:MapInfo;child:MapInfo;parentFeatures:readonly Feature[];childFeatures:readonly Feature[];entries:readonly Entry[];layers:readonly LayerInfo[]}){
 const {parent,child}=input,tf=validMapTransform(child.transform);
 if(parent.project_id!==child.project_id||child.parent_map_id!==parent.id||!tf||child.calibration_status!=="calibrated"||parent.realm_id!==child.realm_id||!coverageFromAffine(tf).every(validPoint))return {error:"Calibrate this direct child in the same world before promoting its details.",items:[] as ReconciliationItem[]};
 const entries=new Map(input.entries.filter(e=>e.project_id===parent.project_id).map(e=>[e.id,e])),layers=new Map(input.layers.filter(l=>l.project_id===parent.project_id).map(l=>[l.id,l]));
 const existing=withRegionBoundaries(input.parentFeatures.filter(f=>f.project_id===parent.project_id&&f.map_id===parent.id));
 const candidates=withRegionBoundaries(input.childFeatures.filter(f=>f.project_id===parent.project_id&&f.map_id===child.id));
 const items:ReconciliationItem[]=[],tol=Math.min(.002,2/Math.max(parent.width??1024,parent.height??1024));
 const conflict=(a:ReconciliationItem,b:ReconciliationItem)=>periodsOverlap(a.source,b.source)&&(a.source.lore_entry_id===b.source.lore_entry_id&&a.source.kind===b.source.kind||a.source.kind==="area"&&b.source.kind==="area"&&a.source.layer_id===b.source.layer_id&&intersects(a.geometry,b.geometry));
 for(const f of candidates){
  const e=f.lore_entry_id?entries.get(f.lore_entry_id):null,l=f.layer_id?layers.get(f.layer_id):null;
  if(f.is_secret||!e||e.is_secret||!isCanonical(e.properties))continue;
  const geometry=f.geometry.map(p=>applyAffine(tf,p));
  const add=(status:ReconciliationItem["status"],reason:string,parentFeatureId?:string)=>items.push({source:f,name:e.name,status,reason,geometry,parentFeatureId});
  if(!l||!l.visible||l.locked||["fog","notes","landmass","climate"].includes(l.category)||f.style.region_proposal||!["marker","line","area"].includes(f.kind)){add("blocked","Layer or feature is not eligible for parent promotion.");continue;}
  if(e.realm_id&&e.realm_id!==parent.realm_id||!parent.realm_id&&(f.valid_from!==null||f.valid_to!==null)){add("blocked","World or historical calendar needs review.");continue;}
  if(!geometry.length||!geometry.every(validPoint)||f.kind==="marker"&&geometry.length!==1||f.kind==="area"&&!!outlineError(geometry,true)||f.kind==="line"&&!!outlineError(geometry,false)){add("blocked","Projected geometry is not valid inside the parent.");continue;}
  const same=existing.filter(p=>p.lore_entry_id===f.lore_entry_id&&p.kind===f.kind&&periodsOverlap(p,f));
  const found=same.find(p=>!p.is_secret&&p.layer_id===f.layer_id&&p.valid_from===f.valid_from&&p.valid_to===f.valid_to&&matches(geometry,p.geometry,f.kind,tol));
  if(found){add("existing","A matching parent placement already exists.",found.id);continue;}
  if(same.length){add("conflict","Parent has another placement or overlapping historical version for this lore. Review manually.");continue;}
  if(!relevant(e,f.kind,geometry,parent)){add("local","Keep this detail at the child scale.");continue;}
  if(f.kind==="area"&&existing.some(p=>p.kind==="area"&&p.layer_id===f.layer_id&&periodsOverlap(p,f)&&intersects(geometry,p.geometry))){add("conflict","Another area on the same layer overlaps this outline.");continue;}
  add("new","New named placement at the parent scale.");
 }
 const conflicts=new Set<string>(),ready=items.filter(i=>i.status==="new");
 for(let i=0;i<ready.length;i++)for(let j=i+1;j<ready.length;j++)if(conflict(ready[i]!,ready[j]!)){conflicts.add(ready[i]!.source.id);conflicts.add(ready[j]!.source.id);}
 for(const i of ready)if(conflicts.has(i.source.id)){i.status="conflict";i.reason="Conflicting child contributions require manual review.";}
 return {error:null,items};
}
export function promotedFeature(item:ReconciliationItem,parentId:string,id:string,now:string,sort:number):Feature{
 if(item.status!=="new")throw Error("Only a reviewed new placement can be promoted.");
 const {region_feature_id:_,history_group:__,promoted_from:___,...style}=item.source.style;
 return {...item.source,id,map_id:parentId,geometry:item.geometry.map(p=>[...p] as Pt),style:{...style,promoted_from:item.source.id},sort,created_at:now,updated_at:now};
}
export function reconciliationSnapshot(items:readonly ReconciliationItem[],ids:readonly string[]){
 return JSON.stringify(items.filter(i=>ids.includes(i.source.id)).sort((a,b)=>a.source.id.localeCompare(b.source.id)).map(i=>[i.source.id,i.source.updated_at,i.source.lore_entry_id,i.source.layer_id,i.status,i.source.valid_from,i.source.valid_to,i.source.style,i.geometry]));
}
