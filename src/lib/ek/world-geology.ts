import {bbox,pointInPolygon,type Pt} from "./geometry";
import {polygonArea} from "./landmass";
import {loreBoundary} from "./lore-drafts";
import {MAX_APPROVED_COASTLINE_VERTICES,PROCEDURAL_COASTLINE_TOTAL} from "./approved-coastlines";
import {plannedLandMask} from "./world-geography";
import type {WorldPlan,WorldGeology} from "./world-plan";
import {organicFittedCoast,coastProtection,preservesCoastFeatures,acceptableCoastArea} from "./organic-coastline";

type Rect=ReturnType<typeof bbox>;
const EPS=1e-10;
const intersects=(a:Rect,b:Rect)=>a.x0<=b.x1+EPS&&a.x1>=b.x0-EPS&&a.y0<=b.y1+EPS&&a.y1>=b.y0-EPS;
const cross=(a:Pt,b:Pt,c:Pt)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const onSegment=(a:Pt,b:Pt,p:Pt)=>Math.abs(cross(a,b,p))<EPS&&p[0]>=Math.min(a[0],b[0])-EPS&&p[0]<=Math.max(a[0],b[0])+EPS&&p[1]>=Math.min(a[1],b[1])-EPS&&p[1]<=Math.max(a[1],b[1])+EPS;
function segmentsMeet(a:Pt,b:Pt,c:Pt,d:Pt){
 if(Math.max(a[0],b[0])+EPS<Math.min(c[0],d[0])||Math.max(c[0],d[0])+EPS<Math.min(a[0],b[0])||Math.max(a[1],b[1])+EPS<Math.min(c[1],d[1])||Math.max(c[1],d[1])+EPS<Math.min(a[1],b[1]))return false;
 return cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0||onSegment(a,b,c)||onSegment(a,b,d)||onSegment(c,d,a)||onSegment(c,d,b);
}
export function ringsMeet(a:Pt[],b:Pt[]){
 if(!intersects(bbox(a),bbox(b)))return false;
 if(pointInPolygon(a[0],b)||pointInPolygon(b[0],a))return true;
 return a.some((p,i)=>b.some((q,j)=>segmentsMeet(p,a[(i+1)%a.length],q,b[(j+1)%b.length])));
}
function seeded(seed:number){
 let state=seed>>>0;
 return ()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
}
const round=(n:number)=>Math.round(n*100000)/100000;
const signedArea=(ring:Pt[])=>ring.reduce((s,p,i)=>{const q=ring[(i+1)%ring.length];return s+p[0]*q[1]-q[0]*p[1];},0);
function protectedBounds(plan:WorldPlan):Rect[]{
 // Conservative envelopes: an edge is left alone if its proposed change is
 // anywhere near a watercourse, ridge, plateau, biome or mountain anchor.
 const bounds:Rect[]=[];
 for(const shape of [...plan.rivers,...plan.lakes,...plan.elevation.ridges,...plan.elevation.plateaus,...plan.biomes]){
  if(shape.pts.length)bounds.push(bbox(shape.pts));
 }
 for(const peak of plan.elevation.peaks)bounds.push(bbox([[peak.x,peak.y]]));
 return bounds;
}
function refineRing(ring:Pt[],seed:number,protectedAreas:Rect[],maxVertices:number):Pt[]{
 if(ring.length>=maxVertices)return ring;
 const random=seeded(seed),result:Pt[]=[];
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length];result.push(a);
  const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
  const extra=Math.min(len>.12?2:1,maxVertices-ring.length-(result.length-i-1));
  // Keep small islands, meridian/pole edges and very short segments intact.
  if(extra<=0||len<.025||[a,b].some(p=>p.some(v=>v<.012||v>.988)))continue;
  const amp=Math.min(.018,len*.11);
  const corridor={x0:Math.min(a[0],b[0])-amp-.002,x1:Math.max(a[0],b[0])+amp+.002,y0:Math.min(a[1],b[1])-amp-.002,y1:Math.max(a[1],b[1])+amp+.002};
  if(protectedAreas.some(r=>intersects(corridor,r)))continue;
  for(let k=1;k<=extra;k++){
   const t=k/(extra+1),offset=amp*(random()>.5?1:-1)*(.35+.65*random());
   const p:Pt=[round(a[0]+dx*t-dy/len*offset),round(a[1]+dy*t+dx/len*offset)];
   if(p.every(v=>v>0&&v<1))result.push(p);
  }
 }
 return result;
}
/** Only for a newly proposed plan, before drainage, rendering and subdivision.
 * Existing saved plans are never passed through this operation. */
export function prepareWorldGeology(plan:WorldPlan,options:{seed:number;coastlineDetail:WorldGeology["coastlineDetail"];islandDensity:WorldGeology["islandDensity"]},coverageRange?:{min:number;max:number}):WorldPlan{
 if(!plan.landmasses?.length)return plan;
 if(plan.geology)return plan;
 const rings=plan.landmasses.map(r=>loreBoundary("region",r,MAX_APPROVED_COASTLINE_VERTICES));
 if(rings.some(r=>!r))throw Error("Spark proposed an invalid coastline. Generate a fresh world plan.");
 const originals=rings as Pt[][];
 for(let i=0;i<originals.length;i++)for(let j=i+1;j<originals.length;j++)if(ringsMeet(originals[i],originals[j]))throw Error("Spark proposed overlapping landmasses. Generate a fresh world plan.");
 const coast=originals.slice(),protectedAreas=protectedBounds(plan);
 const respectsCoverage=(candidate:Pt[],index:number)=>{
  if(!coverageRange)return true;
  const landmasses=coast.map((r,j)=>j===index?candidate:r),mask=plannedLandMask({landmasses,lakes:plan.lakes},128,128),fraction=mask.reduce((n,v)=>n+v,0)/mask.length;
  return fraction>=coverageRange.min&&fraction<=coverageRange.max;
 };
 let remaining=Math.max(0,PROCEDURAL_COASTLINE_TOTAL-originals.reduce((n,r)=>n+r.length,0)),refined=0;
 if(options.coastlineDetail==="natural"){
  const order=originals.map((ring,index)=>({index,area:polygonArea(ring)})).sort((a,b)=>b.area-a.area||a.index-b.index).slice(0,16);
  for(const {index,area} of order){
   if(area<.0004||remaining<1)continue;
   const ring=originals[index],seed=((options.seed>>>0)+Math.imul(index+1,2654435761))>>>0,limit=Math.min(64,ring.length+remaining);
   // Layout fitting precedes coastline refinement. Re-naturalise fitted silhouettes
   // rather than letting a conservative biome bounding box freeze each straight edge.
   if(plan.layoutAdjustment){
    const protection=coastProtection(plan,ring),b=bbox(ring),span=Math.min(b.x1-b.x0,b.y1-b.y0);
    let changed=false;
    for(const strength of [1,.65,.35]){
     const candidate=organicFittedCoast(ring,seed,strength,limit,protection);
     if(candidate.length<=ring.length||!loreBoundary("region",candidate,64)||!acceptableCoastArea(candidate,ring)||Math.sign(signedArea(candidate))!==Math.sign(signedArea(ring))||!preservesCoastFeatures(candidate,protection,span)||!respectsCoverage(candidate,index)||coast.some((other,j)=>j!==index&&ringsMeet(candidate,other)))continue;
     coast[index]=candidate;remaining-=candidate.length-ring.length;refined++;changed=true;break;
    }
    if(changed)continue;
   }
   const candidate=refineRing(ring,seed,protectedAreas,limit);
   if(candidate.length===ring.length||!loreBoundary("region",candidate,64))continue;
   if(Math.sign(signedArea(candidate))!==Math.sign(signedArea(ring))||Math.abs(polygonArea(candidate)-area)>area*.07)continue;
   if(!respectsCoverage(candidate,index)||coast.some((other,j)=>j!==index&&ringsMeet(candidate,other)))continue;
   coast[index]=candidate;remaining-=candidate.length-ring.length;refined++;
  }
 }
 return {...plan,landmasses:coast,geology:{version:1,...options,refinedLandmasses:refined,oceanDepthModel:plan.spanKm?"shelf-distance-v1":null}};
}
export function geologicalPlanningDirection(detail:WorldGeology["coastlineDetail"],islands:WorldGeology["islandDensity"]){
 return [
  "Use coherent continental shapes with varied mountain belts, long peninsulas, enclosed bays and irregular coastal shelves. Place connected mountain ridges within land rather than scattering identical isolated peaks. Preserve explicit lore geography.",
  islands==="archipelago"?"Where consistent with lore, propose distinct curved island chains and island arcs of varied sizes near continental margins, rather than evenly scattered identical dots. Islands are separate coastline polygons.":islands==="sparse"?"Keep secondary islands relatively sparse; do not remove islands explicitly required by lore.":"Include islands or archipelagos where appropriate to the world and authored lore, not at a forced count.",
  detail==="exact"?"Make the planned coastline vertices the intended final outline.":"Use ordered outline vertices as major coastline anchors; a conservative deterministic refinement may add bays and headlands between them before rendering. Put named river mouths and important geography explicitly at their intended positions.",
 ].join(" ");
}
export type OceanDepthField={width:number;height:number;depthM:Float32Array;cellKm:number};
/** A reproducible distance-to-coast shelf model, not measured bathymetry or tectonics.
 * Inland lakes are deliberately excluded from ocean depths. Longitude wraps on globes. */
export function modelOceanDepths(plan:WorldPlan,aspect:number,world:boolean,longest=384):OceanDepthField|null{
 if(plan.geology?.oceanDepthModel!=="shelf-distance-v1"||!plan.landmasses?.length||!plan.spanKm||!Number.isFinite(plan.spanKm)||plan.spanKm<=0||!Number.isFinite(aspect)||aspect<.25||aspect>4)return null;
 const size=Math.min(512,Math.max(16,Math.round(Number.isFinite(longest)?longest:384)));
 const width=Math.max(2,Math.round(size*Math.min(1,aspect))),height=Math.max(2,Math.round(size*Math.min(1,1/aspect))),n=width*height;
 const mainland=plannedLandMask({landmasses:plan.landmasses,lakes:[]},width,height);
 const dist=new Int32Array(n).fill(-1),queue=new Int32Array(n);let tail=0;
 for(let i=0;i<n;i++)if(mainland[i]){dist[i]=0;queue[tail++]=i;}
 if(!tail||tail===n)return null;
 for(let head=0;head<tail;head++){
  const i=queue[head],x=i%width,y=Math.floor(i/width);
  const add=(xx:number,yy:number)=>{
   if(yy<0||yy>=height)return;
   if(world)xx=(xx+width)%width;
   if(xx<0||xx>=width)return;
   const j=yy*width+xx;if(dist[j]>=0)return;dist[j]=dist[i]+1;queue[tail++]=j;
  };
  add(x-1,y);add(x+1,y);add(x,y-1);add(x,y+1);
 }
 const cellKm=plan.spanKm/width,depthM=new Float32Array(n);
 for(let i=0;i<n;i++)if(!mainland[i]){
  const km=Math.max(0,(dist[i]-.5)*cellKm);
  depthM[i]=km<=150?20+180*km/150:km<=800?200+3300*(km-150)/650:3500+1000*Math.min(1,(km-800)/1000);
 }
 return {width,height,depthM,cellKm};
}
export function oceanDepthColor(depth:number):[number,number,number]{
 const t=Math.max(0,Math.min(1,depth/4500)),s=Math.sqrt(t);
 return [Math.round(78-55*s),Math.round(151-95*s),Math.round(178-82*s)];
}
