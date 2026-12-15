import { z } from "zod";
import { heightAt, matchesMapArtwork, type ElevationModel } from "./elevation";
import { pointInPolygon, type Pt } from "./geometry";
import { polygonArea } from "./landmass";
import type { WorldPlan } from "./world-plan";

const point=z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)]);
const waterShape=z.object({name:z.string().max(60),pts:z.array(point).min(2).max(40)});
// River width is relative to the full map height. Older courses have no authored width.
const riverWidth=z.number().finite().min(.0001).max(.25);
export const hydrologySchema=z.object({
 version:z.literal(1),sourceImagePath:z.string().min(1),
 rivers:z.array(waterShape.extend({width:riverWidth.optional()})).max(80),
 lakes:z.array(waterShape.extend({pts:z.array(point).min(3).max(40),painted:z.literal(true).optional()})).max(60),
});
export type Hydrology=z.infer<typeof hydrologySchema>;
export type WaterKind="river"|"lake";
export type WaterSelection={kind:WaterKind;index:number};
export type WaterAction={type:"draw";kind:WaterKind}|{type:"move";selection:WaterSelection;vertex:number};
export const hydrologyPath=(projectId:string,mapId:string)=>`${projectId}/hydrology/${mapId}.json`;
const normPoint=(p:Pt)=>p.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
const distinct=(pts:Pt[])=>new Set(pts.map(p=>p.join(","))).size;
export function seedHydrology(source:string,plan:WorldPlan|null|undefined):Hydrology {
 const current=matchesMapArtwork(plan,source)?plan:null;
 return hydrologySchema.parse({version:1,sourceImagePath:source,rivers:current?.rivers??[],lakes:current?.lakes??[]});
}
export function waterFeature(model:Hydrology,s:WaterSelection){return (s.kind==="river"?model.rivers:model.lakes)[s.index];}
function checkPoints(kind:WaterKind,pts:Pt[]){
 const minimum=kind==="river"?2:3;
 if(pts.length<minimum||pts.length>40||distinct(pts)<minimum||pts.some(p=>!normPoint(p))||(kind==="lake"&&polygonArea(pts)<1e-8))
  throw new Error("Place distinct, valid points inside the map.");
}
export function addWaterFeature(model:Hydrology,kind:WaterKind,pts:Pt[]){
 checkPoints(kind,pts);
 const key=kind==="river"?"rivers":"lakes";
 if(model[key].length>=(kind==="river"?80:60))throw new Error("Water feature limit reached.");
 const selection:WaterSelection={kind,index:model[key].length};
 const next={...model,[key]:[...model[key],{name:"",pts:pts.map(p=>[...p] as Pt)}]};
 return {model:next,selection};
}
export function updateWaterFeature(model:Hydrology,s:WaterSelection,patch:{name?:string;pts?:Pt[];width?:number}):Hydrology{
 const f=waterFeature(model,s);if(!f)throw new Error("Select an existing water feature.");
 const pts=patch.pts??f.pts;checkPoints(s.kind,pts);
 const key=s.kind==="river"?"rivers":"lakes";
 const size=s.kind==="river"&&patch.width!==undefined?{width:riverWidth.parse(patch.width)}:{};
 return {...model,[key]:model[key].map((v,i)=>i===s.index?{...v,...size,name:patch.name===undefined?v.name:patch.name.trim().slice(0,60),pts}:v)};
}
export function removeWaterFeature(model:Hydrology,s:WaterSelection):Hydrology{
 const key=s.kind==="river"?"rivers":"lakes";
 return {...model,[key]:model[key].filter((_,i)=>i!==s.index)};
}
export function reverseRiver(model:Hydrology,index:number){
 const selection:WaterSelection={kind:"river",index};const f=waterFeature(model,selection);
 if(!f)throw new Error("Select a river first.");
 return updateWaterFeature(model,selection,{pts:[...f.pts].reverse()});
}
export type RiverAssessment={
 startM:number|null;endM:number|null;maxRise:number|null;outlet:string;connectedRiver:number|null;warnings:string[];
};
type Raster={mask:Uint8Array;width:number;height:number};
function nearestSegment(p:Pt,a:Pt,b:Pt,aspect:number){
 const dx=(b[0]-a[0])*aspect,dy=b[1]-a[1];
 const t=Math.max(0,Math.min(1,(((p[0]-a[0])*aspect)*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
 return Math.hypot((p[0]-a[0])*aspect-dx*t,p[1]-a[1]-dy*t);
}
export function assessRivers(model:Hydrology,elevation:ElevationModel|null|undefined,raster:Raster|null,aspect=1,world=false):RiverAssessment[]{
 const validRaster=raster&&raster.width>0&&raster.height>0&&raster.mask.length===raster.width*raster.height?raster:null;
 const landShare=validRaster?validRaster.mask.reduce((n,v)=>n+Number(!!v),0)/validRaster.mask.length:0;
 const reliable=!!validRaster&&landShare>.01&&landShare<.98;
 const waterNear=(p:Pt)=>{
  if(!validRaster||!reliable)return false;
  const {mask,width,height}=validRaster;
  const x=Math.min(width-1,Math.floor(p[0]*width)),y=Math.min(height-1,Math.floor(p[1]*height));
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   const xx=x+dx,yy=y+dy;
   if(xx>=0&&xx<width&&yy>=0&&yy<height&&!mask[yy*width+xx])return true;
  }
  return false;
 };
 // Evaluate the interpolated elevation, not zero-valued water pixels: those can include narrow rivers and inland lakes.
 const altitude=(p:Pt)=>elevation?heightAt(elevation,p[0],p[1],aspect):null;
 const tol=validRaster?Math.min(.025,Math.max(2/validRaster.height,.004)):.008;
 const result=model.rivers.map((r,index):RiverAssessment=>{
  const start=r.pts[0],end=r.pts.at(-1)!;
  const startM=altitude(start),endM=altitude(end);
  let low=startM??0,rise=0;
  const warnings:string[]=[];
  if(elevation){
   const totalLength=r.pts.slice(1).reduce((n,b,i)=>n+Math.hypot((b[0]-r.pts[i][0])*aspect,b[1]-r.pts[i][1]),0);
   for(let i=1;i<r.pts.length;i++){
    const a=r.pts[i-1],b=r.pts[i];
    const length=Math.hypot((b[0]-a[0])*aspect,b[1]-a[1]);
    const steps=Math.max(1,Math.min(256,Math.ceil(length/(totalLength||1)*256)));
    for(let j=1;j<=steps;j++){
     const h=altitude([a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps])!;
     rise=Math.max(rise,h-low);low=Math.min(low,h);
    }
   }
   if(rise>50)warnings.push("Estimated uphill rise of "+Math.round(rise)+" m. Review the course or elevation.");
  }else warnings.push("No saved elevation: downhill flow is unverified.");
  let outlet="Unconfirmed inland outlet",connectedRiver:number|null=null;
  const lake=model.lakes.findIndex(l=>pointInPolygon(end,l.pts)||l.pts.some((p,i)=>nearestSegment(end,p,l.pts[(i+1)%l.pts.length],aspect)<=tol));
  if(lake>=0)outlet="Lake: "+(model.lakes[lake].name||"Lake "+(lake+1));
  else {
   let best=tol;
   for(let other=0;other<model.rivers.length;other++){
    if(other===index)continue;
    const pts=model.rivers[other].pts;
    const otherMouth=pts.at(-1)!;
    // Separate rivers arriving at the same detected body of water are not automatically tributaries of each other.
    if(waterNear(end)&&Math.hypot((end[0]-otherMouth[0])*aspect,end[1]-otherMouth[1])<=tol)continue;
    for(let i=1;i<pts.length;i++){
     const d=nearestSegment(end,pts[i-1],pts[i],aspect);
     if(d<=best){best=d;connectedRiver=other;}
    }
   }
   if(connectedRiver!==null)outlet="Tributary of "+(model.rivers[connectedRiver].name||"River "+(connectedRiver+1));
   else if(waterNear(end))outlet="Detected water (sea or lake)";
   else if(!world&&Math.min(end[0],1-end[0],end[1],1-end[1])<=tol)outlet="Continues beyond this map";
   else warnings.push(reliable?"Outlet does not reach a detected water body, lake or another river.":"Outlet unverified: land/water detection is inconclusive.");
  }
  return {startM,endM,maxRise:elevation?rise:null,outlet,connectedRiver,warnings};
 });
 // A loop in the directed outlet graph cannot be a normal downhill drainage network.
 result.forEach((r,index)=>{
  const seen=new Set([index]);let next=r.connectedRiver;
  while(next!==null){
   if(seen.has(next)){r.warnings.push("River connections form a drainage loop. Review the source-to-mouth directions.");break;}
   seen.add(next);next=result[next]?.connectedRiver??null;
  }
 });
 return result;
}
