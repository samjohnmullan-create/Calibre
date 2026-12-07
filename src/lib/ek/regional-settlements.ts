import {z} from "zod";
import {pointInPolygon,type Pt} from "./geometry";
import {physicalGrid,plannedLandMask} from "./world-geography";
import {cellPoint,pointCell,drainageModel,settlementSites,type PlanningGrid,type SiteCandidate} from "./geography-planning";
import {regionGeometry} from "./regional-spark";
import type {WorldPlan} from "./world-plan";

export const settlementKindSchema=z.enum(["settlement","port","farm","fort"]);
export const regionalSiteSchema=z.object({index:z.number().int().nonnegative(),point:z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)]),score:z.number(),altitude:z.number(),rainfall:z.number(),reasons:z.array(z.string().max(200)).max(10)});
export type RegionalSite=z.infer<typeof regionalSiteSchema>;
export type SettlementKind=z.infer<typeof settlementKindSchema>;
export function validSitePoint(raw:unknown):raw is Pt{return Array.isArray(raw)&&raw.length===2&&raw.every(v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1);}

/** Water polygon holes represent lakes, not seas. Keep separate masks for port eligibility. */
export function settlementWaterMasks(plan:WorldPlan,g:PlanningGrid){
 const n=g.land.length,seaCoast=new Uint8Array(n),freshWater=new Uint8Array(n);
 const mainland=plannedLandMask({landmasses:plan.landmasses,lakes:[]},g.width,g.height);
 const markNear=(mask:Uint8Array,i:number,radius:number)=>{
  const x=i%g.width,y=Math.floor(i/g.width);
  for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
   if(dx*dx+dy*dy>radius*radius)continue;
   const yy=y+dy,xx=g.world?(x+dx+g.width)%g.width:x+dx;
   if(yy>=0&&yy<g.height&&xx>=0&&xx<g.width)mask[yy*g.width+xx]=1;
  }
 };
 // Sea is outside the original land polygons. Inland lakes are within the original land.
 for(let i=0;i<n;i++){
  if(!mainland[i])markNear(seaCoast,i,1);
  else if(!g.land[i])markNear(freshWater,i,2);
 }
 // Sample the saved river polylines into the same raster rather than assuming drainage is a named river.
 for(const river of plan.rivers)for(let i=1;i<river.pts.length;i++){
  const a=river.pts[i-1],b=river.pts[i];if(!validSitePoint(a)||!validSitePoint(b))continue;
  const steps=Math.max(1,Math.ceil(2*Math.max(Math.abs(a[0]-b[0])*g.width,Math.abs(a[1]-b[1])*g.height)));
  for(let j=0;j<=steps;j++){const t=j/steps,k=pointCell(g,[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);if(k>=0)markNear(freshWater,k,2);}
 }
 return {seaCoast,freshWater};
}
/** Rank only sites inside the selected region. Never change coastlines to fit a settlement. */
export function regionalSettlementSites(plan:WorldPlan,geometry:Pt[],aspect:number,world:boolean,kind:SettlementKind,existing:Pt[]=[]):SiteCandidate[]{
 const ring=regionGeometry(geometry);
 if(!ring||!plan.landmasses?.length||!plan.spanKm||!Number.isFinite(plan.spanKm)||plan.spanKm<=0)return [];
 const grid=physicalGrid(plan,aspect,world);
 const eligible=Uint8Array.from(grid.land,(land,i)=>land&&pointInPolygon(cellPoint(grid,i),ring)?1:0);
 if(!eligible.some(Boolean))return [];
 const {seaCoast,freshWater}=settlementWaterMasks(plan,grid);
 return settlementSites(grid,drainageModel(grid),kind,existing.filter(validSitePoint),[],{eligible,seaCoast,freshWater}).map(s=>({...s,reasons:s.reasons.filter(reason=>reason!=="No nearby mapped resource")}));
}
export function sameRegionalSite(a:RegionalSite,b:RegionalSite){
 return a.index===b.index&&a.point[0]===b.point[0]&&a.point[1]===b.point[1]&&a.score===b.score&&a.altitude===b.altitude&&a.rainfall===b.rainfall&&a.reasons.join("|")===b.reasons.join("|");
}
