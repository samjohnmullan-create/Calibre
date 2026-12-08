import {bbox,pointInPolygon,type Pt,type Rect} from "./geometry";
import {polygonArea} from "./landmass";
import {loreBoundary} from "./lore-drafts";
import {ringsMeet} from "./world-geology";
import {plannedLandCoverage,worldLandBalanceTarget,type LandBalance} from "./world-land-balance";
import type {WorldPlan} from "./world-plan";

type Feature={kind:"peak"|"ridge"|"plateau"|"river"|"lake"|"biome";index:number;points:Pt[];owner:number;uncertain:boolean};
type Group={index:number;ring:Pt[];box:Rect;center:Pt;weight:number;features:Feature[]};
type Fit={sx:number;sy:number;tx:number;ty:number};
const center=(r:Rect):Pt=>[(r.x0+r.x1)/2,(r.y0+r.y1)/2];
const width=(r:Rect)=>r.x1-r.x0;
const height=(r:Rect)=>r.y1-r.y0;
const area=(r:Rect)=>width(r)*height(r);
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
const dist=(a:Pt,b:Pt,aspect:number)=>Math.hypot((a[0]-b[0])*aspect,a[1]-b[1]);
function onLand(p:Pt,ring:Pt[]){
 if(pointInPolygon(p,ring))return true;
 return ring.some((a,i)=>{
  const b=ring[(i+1)%ring.length],dx=b[0]-a[0],dy=b[1]-a[1];
  return Math.abs(dx*(p[1]-a[1])-dy*(p[0]-a[0]))<1e-9&&p[0]>=Math.min(a[0],b[0])-1e-9&&p[0]<=Math.max(a[0],b[0])+1e-9&&p[1]>=Math.min(a[1],b[1])-1e-9&&p[1]<=Math.max(a[1],b[1])+1e-9;
 });
}
function samples(points:Pt[]){
 const result=points.slice();
 for(let i=1;i<points.length;i++)result.push([(points[i-1][0]+points[i][0])/2,(points[i-1][1]+points[i][1])/2]);
 return result;
}
function featuresOf(plan:WorldPlan):Omit<Feature,"owner"|"uncertain">[]{
 const f:Omit<Feature,"owner"|"uncertain">[]=[];
 plan.elevation.peaks.forEach((p,index)=>f.push({kind:"peak",index,points:[[p.x,p.y]]}));
 plan.elevation.ridges.forEach((p,index)=>f.push({kind:"ridge",index,points:p.pts}));
 plan.elevation.plateaus.forEach((p,index)=>f.push({kind:"plateau",index,points:p.pts}));
 plan.rivers.forEach((p,index)=>f.push({kind:"river",index,points:p.pts}));
 plan.lakes.forEach((p,index)=>f.push({kind:"lake",index,points:p.pts}));
 plan.biomes.forEach((p,index)=>f.push({kind:"biome",index,points:p.pts}));
 return f;
}
/** Assign an entire feature, never individual vertices, so its geometry cannot
 * be torn across two continents. Flag ambiguous/outside proposals for review. */
function assign(plan:WorldPlan,groups:Group[],aspect:number){
 const features:Feature[]=[];
 for(const f of featuresOf(plan)){
  if(!f.points.length)continue;
  const pts=samples(f.points),mid=center(bbox(f.points));
  const scores=groups.map(g=>({index:g.index,share:pts.filter(p=>onLand(p,g.ring)).length/pts.length,distance:dist(mid,g.center,aspect)})).sort((a,b)=>b.share-a.share||a.distance-b.distance||a.index-b.index);
  const best=scores[0],second=scores[1];
  const item:Feature={...f,owner:best.index,uncertain:best.share<(f.kind==="river" ? .75 : 1)||!!second&&best.share-second.share<.15};
  features.push(item);groups[best.index].features.push(item);
 }
 return features;
}
/** Weighted recursive subdivision; each leaf owns a disjoint rectangular
 * envelope. Sorting by original centroids preserves broad relative ordering.
 * The rectangle is a packing constraint, not the coastline shape. */
function slots(groups:Group[],r:Rect,aspect:number,out:Rect[]){
 if(groups.length===1){out[groups[0].index]=r;return;}
 const xAxis=width(r)*aspect>=height(r);
 const order=[...groups].sort((a,b)=>a.center[xAxis?0:1]-b.center[xAxis?0:1]||a.index-b.index);
 const total=order.reduce((n,g)=>n+g.weight,0);
 let split=1,sum=order[0].weight,best=Math.abs(sum/total-.5),left=sum;
 for(let i=2;i<order.length;i++){sum+=order[i-1].weight;const score=Math.abs(sum/total-.5);if(score<best){best=score;split=i;left=sum;}}
 const ratio=left/total;
 if(xAxis){
  const x=r.x0+width(r)*ratio;
  slots(order.slice(0,split),{...r,x1:x},aspect,out);
  slots(order.slice(split),{...r,x0:x},aspect,out);
 }else{
  const y=r.y0+height(r)*ratio;
  slots(order.slice(0,split),{...r,y1:y},aspect,out);
  slots(order.slice(split),{...r,y0:y},aspect,out);
 }
}
function makeFit(g:Group,slot:Rect,scale:number,uniform:boolean):Fit{
 // A small proportional ocean margin gives strict separation even for tiny islands.
 const inset=Math.min(width(slot),height(slot))*.035;
 const inner={x0:slot.x0+inset,y0:slot.y0+inset,x1:slot.x1-inset,y1:slot.y1-inset};
 let sx=width(inner)/width(g.box),sy=height(inner)/height(g.box);
 if(uniform)sx=sy=Math.min(sx,sy);
 sx*=scale;sy*=scale;
 const w=width(g.box)*sx,h=height(g.box)*sy;
 const x=clamp(g.center[0]-w/2,inner.x0,inner.x1-w),y=clamp(g.center[1]-h/2,inner.y0,inner.y1-h);
 return {sx,sy,tx:x-g.box.x0*sx,ty:y-g.box.y0*sy};
}
function mapPoint(p:Pt,f:Fit):Pt{return [clamp(p[0]*f.sx+f.tx,0,1),clamp(p[1]*f.sy+f.ty,0,1)];}
function apply(plan:WorldPlan,groups:Group[],features:Feature[],rects:Rect[],scale:number,uniform:boolean){
 return applyFits(plan,groups,features,groups.map(g=>makeFit(g,rects[g.index],scale,uniform)));
}
function applyFits(plan:WorldPlan,groups:Group[],features:Feature[],fits:Fit[]){
 const next:WorldPlan={...plan,landmasses:groups.map(g=>g.ring.map(p=>mapPoint(p,fits[g.index]))),
  elevation:{...plan.elevation,peaks:[...plan.elevation.peaks],ridges:[...plan.elevation.ridges],plateaus:[...plan.elevation.plateaus]},
  rivers:[...plan.rivers],lakes:[...plan.lakes],biomes:[...plan.biomes]};
 for(const f of features){
  const fit=fits[f.owner],pts=f.points.map(p=>mapPoint(p,fit)),sizeScale=Math.sqrt(fit.sx*fit.sy);
  switch(f.kind){
   case "peak":{const p=plan.elevation.peaks[f.index];next.elevation.peaks[f.index]={...p,x:pts[0][0],y:pts[0][1],r:clamp(p.r*sizeScale,.005,.5)};break;}
   case "ridge":{const p=plan.elevation.ridges[f.index];next.elevation.ridges[f.index]={...p,pts,w:clamp(p.w*sizeScale,.005,.3)};break;}
   case "plateau":next.elevation.plateaus[f.index]={...plan.elevation.plateaus[f.index],pts};break;
   case "river":next.rivers[f.index]={...plan.rivers[f.index],pts};break;
   case "lake":next.lakes[f.index]={...plan.lakes[f.index],pts};break;
   case "biome":next.biomes[f.index]={...plan.biomes[f.index],pts};break;
  }
 }
 return next;
}
/** Uniformly expand around the original continent centers first. This is
 * especially important when the only failure is slightly low land coverage:
 * do not re-pack a coherent archipelago into rectangular slots. */
function localFit(g:Group,scale:number,offset:Pt):Fit|null{
 const b=g.box,w=width(b)*scale,h=height(b)*scale,margin=.002;
 if(w>1-2*margin||h>1-2*margin)return null;
 const tx=clamp(g.center[0]*(1-scale)+offset[0],margin-b.x0*scale,1-margin-b.x1*scale);
 const ty=clamp(g.center[1]*(1-scale)+offset[1],margin-b.y0*scale,1-margin-b.y1*scale);
 return {sx:scale,sy:scale,tx,ty};
}
function nearOriginalFits(groups:Group[],scale:number,aspect:number,move:boolean){
 const fits:Fit[]=[],placed:Pt[][]=[];
 const order=[...groups].sort((a,b)=>polygonArea(b.ring)-polygonArea(a.ring)||a.index-b.index);
 const offsets:Pt[]=[[0,0]];
 if(move){
  // Search nearby positions before farther ones, in physical map proportions.
  // No rectangular packing constraint is imposed on the final coastline.
  const step=.03;
  for(let radius=1;radius<=24;radius++){
   const count=Math.min(32,Math.max(8,Math.ceil(radius*4)));
   for(let i=0;i<count;i++){const angle=(i+.381966*radius)*Math.PI*2/count;offsets.push([Math.cos(angle)*radius*step/aspect,Math.sin(angle)*radius*step]);}
  }
 }
 for(const g of order){
  let chosen:Fit|null=null,outline:Pt[]|null=null;
  for(const offset of offsets){
   const fit=localFit(g,scale,offset);if(!fit)continue;
   const ring=g.ring.map(p=>mapPoint(p,fit));
   if(placed.some(r=>ringsMeet(r,ring)))continue;
   chosen=fit;outline=ring;break;
  }
  if(!chosen||!outline)return null;
  fits[g.index]=chosen;placed.push(outline);
 }
 return fits;
}
function tryOrganicPlacement(plan:WorldPlan,groups:Group[],features:Feature[],target:{min:number;max:number;aim:number},aspect:number,overlap:boolean){
 if(groups.length>24)return null;
 const total=groups.reduce((n,g)=>n+polygonArea(g.ring),0);
 const lakeArea=plan.lakes.reduce((n,l)=>n+polygonArea(l.pts),0);
 const net=Math.max(total*.5,total-lakeArea);
 const wanted=Math.sqrt(target.aim/net),minimum=Math.sqrt(Math.min(target.aim,target.min+.006)/net);
 // Prefer the existing centers for coverage-only failures. Only translate
 // groups if a direct expansion cannot achieve even the lower coverage bound.
 for(const move of overlap?[true]:[false,true]){
  for(let i=0;i<=8;i++){
   const scale=wanted+(minimum-wanted)*i/8;
   const fits=nearOriginalFits(groups,scale,aspect,move);if(!fits)continue;
   const candidate=applyFits(plan,groups,features,fits),coverage=plannedLandCoverage(candidate);
   if(coverage!==null&&coverage>=target.min&&coverage<=target.max&&candidate.landmasses!.every(r=>!!loreBoundary("region",r,64)))return {candidate,coverage};
  }
 }
 return null;
}
/** Repair only fresh, freely positioned original world drafts. A null return
 * means no safe fit: the caller still rejects the proposal or requests its
 * one bounded correction. Never invent a continent, drop a feature or edit
 * stored geography. Exact outlines and lore-controlled coverage bypass this
 * operation in the planner. */
export function fitProposedWorldLayout(plan:WorldPlan,balance:LandBalance,aspect:number):WorldPlan|null{
 const target=worldLandBalanceTarget(balance);
 if(!target||plan.sourceImagePath||plan.elevation.sourceImagePath||plan.elevation.detail||plan.geology||plan.layoutAdjustment||!plan.landmasses?.length||!Number.isFinite(aspect)||aspect<.25||aspect>4)return null;
 const rings=plan.landmasses.map(r=>loreBoundary("region",r,64));
 if(rings.some(r=>!r))return null;
 const clean=rings as Pt[][],before=plannedLandCoverage(plan);
 if(before===null)return null;
 const overlap=clean.some((r,i)=>clean.slice(i+1).some(q=>ringsMeet(r,q)));
 const coverage=before<target.min||before>target.max;
 if(!overlap&&!coverage)return plan;
 const groups:Group[]=clean.map((ring,index)=>{const box=bbox(ring);return {index,ring,box,center:center(box),weight:0,features:[]};});
 const features=assign(plan,groups,aspect);
 // Include every assigned point (including river mouths) in its own envelope.
 // Weight by bounding envelope, keeping the draft's relative land areas.
 for(const g of groups){
  g.box=bbox([...g.ring,...g.features.flatMap(f=>f.points)]);
  g.weight=area(g.box);
  if(g.weight<=1e-9||polygonArea(g.ring)/g.weight<.015)return null;
 }
 const organic=tryOrganicPlacement(plan,groups,features,target,aspect,overlap);
 let chosen:WorldPlan|null=organic?.candidate??null,chosenCoverage=organic?.coverage??0;
 if(!chosen)for(const margin of [.025,.01]){
  const rects:Rect[]=[];slots(groups,{x0:margin,y0:margin,x1:1-margin,y1:1-margin},aspect,rects);
  for(const uniform of [true,false]){
   const max=apply(plan,groups,features,rects,1,uniform),maxCoverage=plannedLandCoverage(max)??0;
   if(maxCoverage<target.min)continue;
   let candidate=max,actual=maxCoverage;
   if(maxCoverage>target.aim){
    let lo=0,hi=1;
    for(let k=0;k<10;k++){
     const t=(lo+hi)/2,test=apply(plan,groups,features,rects,t,uniform),c=plannedLandCoverage(test)??0;
     if(c>target.aim)hi=t;else lo=t;
     if(c>=target.min&&c<=target.max&&Math.abs(c-target.aim)<Math.abs(actual-target.aim)){candidate=test;actual=c;}
    }
   }
   if(actual<target.min||actual>target.max)continue;
   const outlines=candidate.landmasses!;
   if(outlines.some(r=>!loreBoundary("region",r,64))||outlines.some((r,i)=>outlines.slice(i+1).some(q=>ringsMeet(r,q))))continue;
   if(!chosen||Math.abs(actual-target.aim)<Math.abs(chosenCoverage-target.aim)){chosen=candidate;chosenCoverage=actual;}
   // Prefer shape-preserving uniform fits whenever close to the desired coverage.
   if(Math.abs(actual-target.aim)<.035)break;
  }
  if(chosen&&Math.abs(chosenCoverage-target.aim)<.035)break;
 }
 if(!chosen)return null;
 return {...chosen,layoutAdjustment:{version:1,reason:overlap?(coverage?"both":"overlap"):"coverage",method:organic?"local":"packed",landmasses:clean.length,beforeCoverage:before,afterCoverage:chosenCoverage,uncertainFeatures:features.filter(f=>f.uncertain).length}};
}
