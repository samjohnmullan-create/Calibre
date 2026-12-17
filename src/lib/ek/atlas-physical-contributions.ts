import type {MapRow} from "./api";
import {applyAffine,bbox,coverageFromAffine,invertAffine,pointInPolygon,type Pt} from "./geometry";
import {validMapTransform} from "./atlas-integrity";
import {regionBoundaryWithin} from "./atlas-region-vectors";
import {heightAt,terrainGridSize,type ElevationModel} from "./elevation";
import {encodeSculpt,sculptOffset} from "./sculpt-grid";
import {childEdgeAlpha} from "./atlas-parent-blend";
import {hydrologySchema,type Hydrology} from "./hydrology";
import {plannedLandMask} from "./world-geography";
import {outlineError} from "./atlas-outline-edit";

export function physicalContributionTransform(parent:MapRow,child:MapRow){
 const tf=validMapTransform(child.transform);
 return child.parent_map_id===parent.id&&child.project_id===parent.project_id&&child.realm_id===parent.realm_id&&child.calibration_status==="calibrated"&&tf&&coverageFromAffine(tf).every(p=>p.every(n=>n>=0&&n<=1))?tf:null;
}
const dist=(p:Pt,a:Pt,b:Pt)=>{
 const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
 return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
};
const segments=(pts:Pt[],closed:boolean)=>[...pts.slice(1).map((b,i)=>[pts[i],b] as const),...(closed?[[pts.at(-1)!,pts[0]] as const]:[])];
export type WaterContribution={id:string;kind:"river"|"lake";name:string;pts:Pt[];width?:number;painted?:true;status:"ready"|"existing or conflict"|"local"|"blocked"};
export function waterContributions(parent:MapRow,child:MapRow,parentWater:Pick<Hydrology,"rivers"|"lakes">,childWater:Pick<Hydrology,"rivers"|"lakes">,land:Pt[][]):WaterContribution[]{
 const tf=physicalContributionTransform(parent,child),w=parent.width??0,h=parent.height??0;
 if(!tf||!w||!h||!land.length)return [];
 const tolerance=2/Math.min(w,h);
 return (["river","lake"] as const).flatMap(kind=>{
  const key=kind==="river"?"rivers":"lakes";
  return childWater[key].map((f,i)=>{
   const pts=f.pts.map(p=>applyAffine(tf,p)),b=bbox(pts);
   const width="width" in f&&typeof f.width==="number"?f.width*Math.hypot(tf[1]*w,tf[4]*h)/h:undefined;
   const existing=parentWater[key].some(old=>!!f.name.trim()&&old.name.trim().toLowerCase()===f.name.trim().toLowerCase()||
      pts.some(p=>segments(old.pts,kind==="lake").some(([a,b])=>dist(p,a,b)<tolerance))||
      kind==="lake"&&(pointInPolygon(pts[0],old.pts)||pointInPolygon(old.pts[0],pts)));
   const visible=kind==="lake"?Math.min((b.x1-b.x0)*w,(b.y1-b.y0)*h)>=2:Math.max((b.x1-b.x0)*w,(b.y1-b.y0)*h)>=3;
   // A clipped inherited lake or river ending at the child border could be a
   // continuation of parent water. Do not invent a merged course.
   const clipped=f.pts.some(p=>p.some(n=>n<1e-6||n>1-1e-6));
   const within=kind==="lake"?land.some(r=>regionBoundaryWithin(pts,r)):pts.some(p=>land.some(r=>pointInPolygon(p,r)));
   const status:WaterContribution["status"]=existing?"existing or conflict":!visible?"local":clipped||!within||!!outlineError(pts,kind==="lake")?"blocked":"ready";
   return {id:kind+":"+i,kind,name:f.name||"Unnamed "+kind,pts,status,...(width!==undefined&&width>=.0001&&width<=.25?{width}:{}),...("painted" in f&&f.painted?{painted:true as const}:{})};
  });
 });
}
export function appendWaterContributions(parent:Hydrology,items:WaterContribution[]){
 const ready=items.filter(i=>i.status==="ready");
 return hydrologySchema.parse({...parent,rivers:[...parent.rivers,...ready.filter(i=>i.kind==="river").map(({name,pts,width})=>({name,pts,width}))],lakes:[...parent.lakes,...ready.filter(i=>i.kind==="lake").map(({name,pts,painted})=>({name,pts,painted}))]});
}

/** Scale-filter relief by sampling only the parent's existing height grid.
 * Replace no anchors; write a feathered, signed adjustment on registered land. */
export function elevationContribution(parent:MapRow,child:MapRow,base:ElevationModel,detail:ElevationModel,land:Pt[][],lakes:Pt[][]){
 const tf=physicalContributionTransform(parent,child),inv=tf&&invertAffine(tf);
 if(!inv||!land.length||!parent.width||!parent.height||!child.width||!child.height)return null;
 const size=base.sculpt?{gw:base.sculpt.width,gh:base.sculpt.height}:terrainGridSize(parent.width,parent.height);
 const {gw,gh}=size,delta=new Float32Array(gw*gh),changes=new Float32Array(gw*gh),original={...base,sculpt:undefined};
 if(gw<2||gh<2)return null;
 const mask=plannedLandMask({landmasses:land,lakes:lakes.map(pts=>({name:"",pts}))},gw,gh);
 const aspect=parent.width/parent.height,childAspect=child.width/child.height;
 let changed=0,maxChange=0;
 for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){
  const p:Pt=[(x+.5)/gw,(y+.5)/gh],i=y*gw+x;
  const old=base.sculpt?sculptOffset(base.sculpt,...p):0;
  delta[i]=old;
  const at=applyAffine(inv,p);
  if(at.some(n=>n<=0||n>=1)||!mask[i])continue;
  const initial=heightAt(base,...p,aspect),candidate=heightAt(detail,...at,childAspect);
  const change=Math.round((candidate-initial)*childEdgeAlpha(...at,.15));
  if(Math.abs(change)<5)continue;
  const unsculpted=heightAt(original,...p,aspect);
  delta[i]=Math.max(-9000,Math.min(9000,initial+change-unsculpted));
  changes[i]=change;changed++;maxChange=Math.max(maxChange,Math.abs(change));
 }
 // Skip sub-grid artifacts and noisy differences with no meaningful footprint.
 return changed>=4?{model:{...base,sourceImagePath:parent.image_path??undefined,sculpt:encodeSculpt(delta,gw,gh)},changed,maxChange,changes,width:gw,height:gh}:null;
}
