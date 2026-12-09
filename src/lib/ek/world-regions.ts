import { bbox, pointInPolygon, type Pt } from "./geometry";
import { polygonArea, splitPolygon } from "./landmass";
import type { WorldPlan } from "./world-plan";
import { physicalGrid } from "./world-geography";
import {loreBoundary} from "./lore-drafts";
import {MAX_APPROVED_COASTLINE_VERTICES} from "./approved-coastlines";
import { classifyBiome } from "./climate";
import {drainageModel} from "./geography-planning";
import {extendNaturalBoundary,splitAlongPolyline,watershedSamples,watershedFragmentation,type BasinSample} from "./region-partition";

export type RegionDensity = "off" | "sparse" | "moderate" | "dense";
export type ProposedRegion = { label:string; geometry:Pt[]; note:string };
const MAX_REGIONS=60;
const cross=(a:Pt,b:Pt,c:Pt)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function crosses(a:Pt,b:Pt,c:Pt,d:Pt){
  return cross(a,b,c)*cross(a,b,d)<-1e-14&&cross(c,d,a)*cross(c,d,b)<-1e-14;
}
function simple(p:Pt[]){
  if(p.length<3||p.some(q=>q.some(v=>!Number.isFinite(v)||v<0||v>1)))return false;
  if(new Set(p.map(q=>q.join(","))).size!==p.length)return false;
  for(let i=0;i<p.length;i++)for(let j=i+2;j<p.length;j++){
    if(i===0&&j===p.length-1)continue;
    if(crosses(p[i],p[(i+1)%p.length],p[j],p[(j+1)%p.length]))return false;
  }
  return polygonArea(p)>1e-8;
}
/** Intersections computed by the splitter can differ by a few floating-point
 * ulps from the parent edge. Tolerate those, not a real escape from the coast. */
function within(child:Pt[],parent:Pt[]){
 const onEdge=(p:Pt)=>parent.some((a,i)=>{const b=parent[(i+1)%parent.length];return Math.abs(cross(a,b,p))<1e-9&&p[0]>=Math.min(a[0],b[0])-1e-9&&p[0]<=Math.max(a[0],b[0])+1e-9&&p[1]>=Math.min(a[1],b[1])-1e-9&&p[1]<=Math.max(a[1],b[1])+1e-9;});
 return child.every((a,i)=>{const b=child[(i+1)%child.length],mid:Pt=[(a[0]+b[0])/2,(a[1]+b[1])/2];return [a,mid].every(q=>pointInPolygon(q,parent)||onEdge(q))&&!parent.some((c,j)=>crosses(a,b,c,parent[(j+1)%parent.length]));});
}
function overlaps(a:Pt[],b:Pt[]){
  if(a.some(p=>pointInPolygon(p,b))||b.some(p=>pointInPolygon(p,a)))return true;
  return a.some((p,i)=>b.some((q,j)=>crosses(p,a[(i+1)%a.length],q,b[(j+1)%b.length])));
}
type Cut={a:Pt;b:Pt;natural:boolean;path?:Pt[];organic?:boolean};
function naturalCuts(plan:WorldPlan):Cut[]{
  const out:Cut[]=[];
  const lines=[...plan.rivers.map(r=>r.pts),...plan.elevation.ridges.map(r=>r.pts)];
  for(const line of lines.slice(0,32))if(line.length>=3){const path=extendNaturalBoundary(line);if(path.length>=5)out.push({a:path[0],b:path[path.length-1],natural:true,path});}
  for(const line of lines){
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i];if(Math.hypot(a[0]-b[0],a[1]-b[1])>.025)out.push({a,b,natural:true});
    }
  }
  return out.slice(0,200);
}
function split(p:Pt[],preferred:Cut[],samples:readonly BasinSample[]){
  const bounds=bbox(p),area=polygonArea(p);
  const cuts:Cut[]=p.length>400?preferred.slice(0,24):[...preferred];
  // Prefer viable shared river/ridge paths; keep straight cuts as a fallback.
  const w=bounds.x1-bounds.x0,h=bounds.y1-bounds.y0;
  for(const t of [.38,.5,.62]){
    const x=bounds.x0+t*w,y=bounds.y0+t*h;
    for(const sign of [-1,1]){
      const vertical:Pt[]=[[x-sign*w*.12,bounds.y0-h],[x+sign*w*.10,bounds.y0+h*.25],[x-sign*w*.08,bounds.y0+h*.60],[x+sign*w*.08,bounds.y0+h*2]];
      const horizontal:Pt[]=[[bounds.x0-w,y-sign*h*.12],[bounds.x0+w*.25,y+sign*h*.10],[bounds.x0+w*.60,y-sign*h*.08],[bounds.x0+w*2,y+sign*h*.08]];
      cuts.push({a:vertical[0],b:vertical[3],natural:false,path:vertical,organic:true},{a:horizontal[0],b:horizontal[3],natural:false,path:horizontal,organic:true});
    }
    cuts.push({a:[x,0],b:[x,1],natural:false},{a:[0,y],b:[1,y],natural:false});
  }
  const local=samples.filter(s=>pointInPolygon(s.point,p));
  let best:{parts:[Pt[],Pt[]];score:number;natural:boolean;curved:boolean}|null=null;
  for(const c of cuts){
    const parts=c.path?splitAlongPolyline(p,c.path):splitPolygon(p,c.a,c.b);if(!parts||!parts.every(r=>simple(r)&&!!loreBoundary("region",r,MAX_APPROVED_COASTLINE_VERTICES)&&within(r,p)))continue;
    const areas=parts.map(polygonArea),small=Math.min(...areas);
    if(small<area*.24||Math.abs(areas[0]+areas[1]-area)>1e-7)continue;
    const score=small/area+(c.natural?(c.path?.length ? .18 : .09):c.organic ? .055 : 0)-.32*watershedFragmentation(local,parts[0]);
    if(!best||score>best.score)best={parts,score,natural:c.natural,curved:c.natural&&!!c.path};
  }
  return best;
}
/** Draft land regions, not sovereign borders. Partition the existing coast polygon;
 * never generate an independent image or infer new coastlines. */
export function proposeWorldRegions(plan:WorldPlan,density:RegionDensity="moderate",aspect=1.5,world=false):ProposedRegion[]{
  if(density==="off"||!plan.landmasses?.length)return [];
  const source=plan.landmasses.filter(p=>simple(p)&&polygonArea(p)>=.0004).sort((a,b)=>polygonArea(b)-polygonArea(a));
  const land:Pt[][]=[];
  for(const p of source){if(land.length>=MAX_REGIONS)break;if(!land.some(q=>overlaps(p,q)))land.push(p);}
  if(!land.length)return [];
  const multiplier={sparse:2,moderate:4,dense:7}[density];
  const largest=polygonArea(land[0]),cuts=naturalCuts(plan);
  const grid=physicalGrid(plan,aspect,world);
  const samples=watershedSamples(grid,drainageModel(grid,{routeFlats:true}));
  const parts:{geometry:Pt[];natural:boolean;curved:boolean;island:number}[]=land.map((geometry,island)=>({geometry,natural:false,curved:false,island}));
  // Allocate a separate budget to each landmass. Islands with a small share
  // of the largest continent stay a single region, not subdivided to fill a quota.
  const budgets=land.map(p=>{const a=polygonArea(p),relative=a/largest;return relative<.12||a<.0025?1:Math.max(1,Math.round(multiplier*Math.sqrt(relative)));});
  const blocked=new Set<Pt[]>();
  while(parts.length<MAX_REGIONS){
    const counts=land.map((_,i)=>parts.filter(p=>p.island===i).length);
    const candidates=parts.filter(p=>!blocked.has(p.geometry)&&counts[p.island]<budgets[p.island]&&polygonArea(p.geometry)>=.0016).sort((a,b)=>polygonArea(b.geometry)-polygonArea(a.geometry));
    const chosen=candidates[0];if(!chosen)break;
    const result=split(chosen.geometry,cuts,samples);
    if(!result){blocked.add(chosen.geometry);continue;}
    const index=parts.indexOf(chosen);
    parts.splice(index,1,...result.parts.map(geometry=>({geometry,natural:chosen.natural||result.natural,curved:chosen.curved||result.curved,island:chosen.island})));
  }
  const facts=(geometry:Pt[])=>{
    let count=0,min=Infinity,max=-Infinity,temp=0,rain=0;
    const biomes=new Map<string,number>();
    for(let i=0;i<grid.land.length;i++){
      if(!grid.land[i]||!pointInPolygon([(i%grid.width+.5)/grid.width,(Math.floor(i/grid.width)+.5)/grid.height],geometry))continue;
      count++;min=Math.min(min,grid.heightM[i]);max=Math.max(max,grid.heightM[i]);temp+=grid.temperature[i];rain+=grid.rain[i];
      const name=classifyBiome(grid.temperature[i],grid.rain[i],grid.heightM[i]).label;
      biomes.set(name,(biomes.get(name)??0)+1);
    }
    if(!count)return "";
    const dominant=[...biomes].sort((a,b)=>b[1]-a[1]).slice(0,2).map(([name])=>name).join(", ");
    const named=(shapes:{name:string;pts:Pt[]}[])=>shapes.filter(s=>s.pts.some(pt=>pointInPolygon(pt,geometry))).map(s=>s.name).filter(Boolean).slice(0,8).join(", ");
    const rivers=named(plan.rivers),lakes=named(plan.lakes);
    return "\nInitial map estimates (review after changing boundaries): "+Math.round(min)+"–"+Math.round(max)+" m elevation; mean "+Math.round(temp/count)+"°C; "+Math.round(rain/count)+" mm annual rainfall; modelled biomes "+dominant+"."+(rivers?" Planned river points within area: "+rivers+".":"")+(lakes?" Planned lake points within area: "+lakes+".":"");
  };
  return parts.map((p,i)=>({label:"Region "+String(i+1).padStart(2,"0"),geometry:p.geometry,
    note:"Proposed geographic region; no political ownership assigned. "+(p.curved?"A subdivision follows part of a planned river or ridge curve, extended to its boundary.":p.natural?"Subdivision is biased toward a planned river or ridge alignment.":"Review the approximate subdivision against terrain and lore.")+" Basin-aware scoring is approximate, not an exact watershed boundary."+facts(p.geometry)}));
}
