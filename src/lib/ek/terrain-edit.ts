import { cleanModel, validateElevationLand, type ElevationModel } from "./elevation";
import { polygonArea } from "./landmass";
import type { Pt } from "./geometry";

export type TerrainKind = "peak" | "ridge" | "plateau";
export type TerrainSelection = { kind: TerrainKind; index: number };
export type TerrainFeature = { name: string; height: number; width?: number; points: Pt[] };
export type TerrainAction = { type: "add"; kind: TerrainKind } | { type: "move"; selection: TerrainSelection; vertex?: number };
const validPoint=(p:Pt)=>p.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
const distinct=(points:Pt[])=>new Set(points.map(p=>p.join(","))).size;

export function terrainFeature(model:ElevationModel,selection:TerrainSelection):TerrainFeature|null{
  const {kind,index}=selection;
  if(kind==="peak"){
    const p=model.peaks[index];
    return p?{name:p.name||"Peak "+(index+1),height:p.m,width:p.r,points:[[p.x,p.y]]}:null;
  }
  if(kind==="ridge"){
    const p=model.ridges[index];return p?{name:"Range "+(index+1),height:p.m,width:p.w,points:p.pts}:null;
  }
  const p=model.plateaus[index];return p?{name:"Plateau "+(index+1),height:p.m,points:p.pts}:null;
}
export function terrainSelections(model:ElevationModel):TerrainSelection[]{
  return [
    ...model.peaks.map((_,index)=>({kind:"peak" as const,index})),
    ...model.ridges.map((_,index)=>({kind:"ridge" as const,index})),
    ...model.plateaus.map((_,index)=>({kind:"plateau" as const,index})),
  ];
}
function checkShape(kind:TerrainKind,points:Pt[]){
  const min=kind==="peak"?1:kind==="ridge"?2:3;
  if(points.length<min||points.length>40||distinct(points)<min||points.some(p=>!validPoint(p))||
     (kind==="peak"&&points.length!==1)||(kind==="plateau"&&polygonArea(points)<1e-8))
    throw new Error("Place valid, distinct points on the map before finishing this feature.");
}
export function addTerrainFeature(model:ElevationModel,kind:TerrainKind,points:Pt[]):{model:ElevationModel;selection:TerrainSelection}{
  checkShape(kind,points);
  if(kind==="peak"){
    if(model.peaks.length>=80)throw new Error("This terrain already has 80 peaks.");
    return {model:{...model,peaks:[...model.peaks,{x:points[0][0],y:points[0][1],m:Math.max(2500,model.lowlandM),r:.035,name:""}]},selection:{kind,index:model.peaks.length}};
  }
  if(kind==="ridge"){
    if(model.ridges.length>=40)throw new Error("This terrain already has 40 ranges.");
    return {model:{...model,ridges:[...model.ridges,{pts:points.map(p=>[...p] as Pt),m:Math.max(2000,model.lowlandM),w:.025}]},selection:{kind,index:model.ridges.length}};
  }
  if(model.plateaus.length>=30)throw new Error("This terrain already has 30 plateaus.");
  return {model:{...model,plateaus:[...model.plateaus,{pts:points.map(p=>[...p] as Pt),m:Math.max(800,model.lowlandM)}]},selection:{kind,index:model.plateaus.length}};
}
export function updateTerrainFeature(model:ElevationModel,s:TerrainSelection,patch:{name?:string;height?:number;width?:number;points?:Pt[]}):ElevationModel{
  const f=terrainFeature(model,s);if(!f)throw new Error("Select an existing terrain feature.");
  const points=patch.points??f.points;checkShape(s.kind,points);
  const m=patch.height??f.height,w=patch.width??f.width;
  if(!Number.isFinite(m)||m<0||m>(s.kind==="plateau"?6000:9000))throw new Error("Enter an altitude within the supported range.");
  if(w!==undefined&&(!Number.isFinite(w)||w<.005||w>(s.kind==="peak"?.5:.3)))throw new Error("Enter a supported feature width.");
  if(s.kind==="peak")return {...model,peaks:model.peaks.map((p,i)=>i===s.index?{...p,x:points[0][0],y:points[0][1],m,r:w!,name:patch.name===undefined?p.name:patch.name.trim().slice(0,60)}:p)};
  if(s.kind==="ridge")return {...model,ridges:model.ridges.map((p,i)=>i===s.index?{...p,pts:points,m,w:w!}:p)};
  return {...model,plateaus:model.plateaus.map((p,i)=>i===s.index?{...p,pts:points,m}:p)};
}
/** Relocate the whole feature by its first point, or move one selected vertex.
 * Reject an out-of-bounds move instead of distorting the shape at the map edge. */
export function moveTerrainFeature(model:ElevationModel,s:TerrainSelection,target:Pt,vertex?:number):ElevationModel{
  const feature=terrainFeature(model,s);if(!feature||!validPoint(target))throw new Error("Choose a point inside the map.");
  const points=feature.points;
  if(vertex!==undefined){
    if(!Number.isInteger(vertex)||vertex<0||vertex>=points.length)throw new Error("Choose a valid vertex.");
    return updateTerrainFeature(model,s,{points:points.map((p,i)=>i===vertex?target:p)});
  }
  const dx=target[0]-points[0][0],dy=target[1]-points[0][1];
  return updateTerrainFeature(model,s,{points:points.map(([x,y],i)=>i===0?target:[x+dx,y+dy] as Pt)});
}
export function removeTerrainFeature(model:ElevationModel,s:TerrainSelection):ElevationModel{
  if(!terrainFeature(model,s))return model;
  if(s.kind==="peak")return {...model,peaks:model.peaks.filter((_,i)=>i!==s.index)};
  if(s.kind==="ridge")return {...model,ridges:model.ridges.filter((_,i)=>i!==s.index)};
  return {...model,plateaus:model.plateaus.filter((_,i)=>i!==s.index)};
}
export function terrainDraftWarnings(model:ElevationModel,mask:Uint8Array|null|undefined,width:number,height:number){
  const warnings:string[]=[];
  if(model.detail)warnings.push("Procedural relief preserves planned water corridors. Review drainage if terrain or watercourses have changed.");
  if([...model.peaks,...model.ridges,...model.plateaus].some(p=>p.m<model.lowlandM))warnings.push("Some feature heights are below the lowland elevation. The relief model cannot draw depressions; review those heights.");
  if(!mask||mask.length!==width*height)return [...warnings,"Land/water could not be checked. Inspect the artwork manually."];
  const land=mask.reduce((n,v)=>n+Number(!!v),0)/mask.length;
  if(land<.01||land>.98)return [...warnings,"Land/water detection is inconclusive. Inspect the artwork manually."];
  const checked=validateElevationLand(model,mask,width,height);
  for(const [name,total,valid] of [["peaks",model.peaks.length,checked.peaks.length],["ranges",model.ridges.length,checked.ridges.length],["plateaus",model.plateaus.length,checked.plateaus.length]] as const){
    if(total>valid)warnings.push((total-valid)+" "+name+" may overlap water. Review the artwork; colour detection is approximate.");
  }
  return warnings;
}
export function manualTerrainDraft(saved:ElevationModel|null|undefined,sourceImagePath:string):ElevationModel{
  return cleanModel(saved?{...saved,sourceImagePath}:{sourceImagePath,notes:"Author-defined elevation."});
}
