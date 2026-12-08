import type {GuidedRequest,GuidedPhysicalLayer} from "./atlas-guided-draft";
import {makeWorldPlan,worldPlanInputSchema,type WorldPlan,type WorldPlanDraft} from "./world-plan";
import {prepareWorldGeology} from "./world-geology";
import {prepareWorldTerrain} from "./terrain-detail";
import {plannedLandMask,physicalGrid} from "./world-geography";
import {drainageModel,cellPoint,type PlanningGrid} from "./geography-planning";
import {validateElevationLand,type ElevationModel} from "./elevation";
import {bbox,pointInPolygon,type Pt} from "./geometry";
import {polygonArea} from "./landmass";
import {traceSphericalMask,simplifySphericalRing} from "./spherical-crust";
import {loreBoundary} from "./lore-drafts";
import {assertWorldLandBalance} from "./world-land-balance";
import type {LoreBiome} from "./climate";
const empty:WorldPlanDraft={lowlandM:100,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:""};
function rng(seed:number){let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
export function initialStagedWorld(request:GuidedRequest,seed:number):WorldPlan{
 const coast=request.approvedCoastlines;
 const base:WorldPlan={...makeWorldPlan(empty,{north:90,south:-90},request.spanKm,request.requestedBiomes),landmasses:coast.rings,polarSettings:coast.poles,coastlineSource:coast.proceduralSeed===undefined?"image-silhouette":"procedural",...(coast.proceduralSeed===undefined?{}:{coastlineSeed:coast.proceduralSeed})};
 return prepareWorldGeology(base,{seed,coastlineDetail:"exact",islandDensity:request.islandDensity});
}
function coastDistance(mask:Uint8Array,w:number,h:number){
 const d=new Int16Array(mask.length).fill(-1),queue=new Int32Array(mask.length);let tail=0;
 for(let i=0;i<mask.length;i++)if(!mask[i]){queue[tail++]=i;d[i]=0;}
 for(let k=0;k<tail;k++){const i=queue[k],x=i%w,y=Math.floor(i/w);
  for(const j of [y>0?i-w:-1,y<h-1?i+w:-1,x>0?i-1:i+w-1,x<w-1?i+1:i-w+1])if(j>=0&&d[j]<0){d[j]=d[i]+1;queue[tail++]=j;}
 }
 return d;
}
/** Free terrain candidate: build connected, varied ridge belts along land
 * interiors. This is not a tectonics simulator and does not infer named
 * authored geography. A separate lore-aware Spark elevation pass is offered. */
export function localStagedElevation(request:GuidedRequest,seed:number):WorldPlan{
 const base=initialStagedWorld(request,seed),random=rng(seed),w=160,h=80,mask=plannedLandMask(base,w,h),dist=coastDistance(mask,w,h);
 const peaks:ElevationModel["peaks"]=[],ridges:ElevationModel["ridges"]=[],plateaus:ElevationModel["plateaus"]=[];
 const xy=(i:number):Pt=>[(i%w+.5)/w,(Math.floor(i/w)+.5)/h];
 const cell=(p:Pt)=>Math.floor(p[1]*h)*w+Math.floor(p[0]*w);
 const eligible=(p:Pt)=>p[0]>.005&&p[0]<.995&&p[1]>.005&&p[1]<.995&&mask[cell(p)]===1&&dist[cell(p)]>=2;
 const selected:Pt[]=[];
 const land=(base.landmasses??[]).slice().sort((a,b)=>polygonArea(b)-polygonArea(a));
 for(const ring of land.slice(0,18)){
  const area=polygonArea(ring);if(area<.003||ridges.length>=18)continue;const bounds=bbox(ring);
  const number=Math.min(3,Math.max(1,Math.round(area/.075)));
  for(let r=0;r<number&&ridges.length<18;r++){
   let best=-1,score=-1;
   for(let i=0;i<mask.length;i++){
    if(!mask[i]||dist[i]<3)continue;const p=xy(i);
    if(p[0]<bounds.x0||p[0]>bounds.x1||p[1]<bounds.y0||p[1]>bounds.y1||!pointInPolygon(p,ring)||selected.some(q=>Math.hypot((p[0]-q[0])*2,p[1]-q[1])<.065))continue;
    const rank=dist[i]*(.65+.7*random());if(rank>score){best=i;score=rank;}
   }
   if(best<0)continue;
   const start=xy(best);selected.push(start);
   const heading=random()*2*Math.PI,length=Math.min(12,Math.max(3,Math.round(Math.sqrt(area)*24))),step=.012+random()*.008;
   const walk=(direction:number)=>{
    let p=start,angle=heading+(direction<0?Math.PI:0);const out:Pt[]=[];
    for(let k=0;k<length;k++){
     angle+=(random()-.5)*.8;let found:Pt|null=null;
     for(const turn of [0,.45,-.45,.85,-.85]){
      const a=angle+turn,q:Pt=[p[0]+Math.cos(a)*step/2,p[1]+Math.sin(a)*step];
      const mid:Pt=[(p[0]+q[0])/2,(p[1]+q[1])/2];
      if(eligible(q)&&eligible(mid)&&pointInPolygon(q,ring)&&!out.some(v=>Math.hypot((v[0]-q[0])*2,v[1]-q[1])<step*.5)){found=q;angle=a;break;}
     }
     if(!found)break;p=found;out.push(p);
    }
    return out;
   };
   const pts=[...walk(-1).reverse(),start,...walk(1)];
   if(pts.length<3)continue;
   const m=Math.round(1200+random()*2900+Math.min(1100,dist[best]*55)),width=Math.min(.06,.012+random()*.022+Math.sqrt(area)*.022);
   ridges.push({pts,m,w:width});
   for(const k of [Math.floor(pts.length*.3),Math.floor(pts.length*.7)]){const [x,y]=pts[k];peaks.push({x,y,m:Math.min(8200,Math.round(m+350+random()*1400)),r:width*(.65+random()*.35),name:"Proposed summit "+(peaks.length+1)});}
  }
 }
 const elevation=validateElevationLand({version:1,lowlandM:Math.round(70+random()*180),peaks,ridges,plateaus,notes:"Seeded interior mountain belts and relief. Review against authored geography."},mask,w,h);
 return worldPlanInputSchema.parse(prepareWorldTerrain({...base,elevation},request.reliefDetail,seed,2,true));
}
/** Convert only a separately planned elevation result into the approved
 * geometry. Never take land/water/biomes from that model response. */
export function sparkStagedElevation(request:GuidedRequest,seed:number,result:Pick<WorldPlanDraft,"lowlandM"|"peaks"|"ridges"|"plateaus"|"notes">):WorldPlan{
 const base=initialStagedWorld(request,seed),planned=makeWorldPlan({...empty,...result},base.latitudes,base.spanKm,request.requestedBiomes),w=192,h=96,mask=plannedLandMask(base,w,h);
 const checked=validateElevationLand(planned.elevation,mask,w,h);
 if(checked.peaks.length!==planned.elevation.peaks.length||checked.ridges.length!==planned.elevation.ridges.length||checked.plateaus.length!==planned.elevation.plateaus.length)throw Error("The elevation proposal contains terrain outside the approved land. Review the brief and retry.");
 return worldPlanInputSchema.parse(prepareWorldTerrain({...base,elevation:checked},request.reliefDetail,seed,2,true));
}
function basinLake(grid:PlanningGrid,index:number,spill:number,limit:number):Pt[]|null{
 const {width:w,height:h}=grid,mask=new Uint8Array(grid.land.length),queue=[index];mask[index]=1;
 for(let k=0;k<queue.length;k++){
  const i=queue[k],x=i%w,y=Math.floor(i/w);
  if(x===0||x===w-1||y===0||y===h-1||queue.length>limit)return null;
  for(const j of [i-1,i+1,i-w,i+w]){
   if(!grid.land[j])return null;
   if(!mask[j]&&grid.heightM[j]<spill-.5){mask[j]=1;queue.push(j);}
  }
 }
 if(queue.length<3)return null;
 const raw=traceSphericalMask(mask,w,h);if(raw.length!==1)return null;
 for(let eps=.001;eps<=.02;eps*=1.4){
  const pts=simplifySphericalRing(raw[0],eps);
  if(pts.length>40)continue;
  const valid=loreBoundary("region",pts,40);if(valid&&valid.every(p=>grid.land[Math.min(h-1,Math.floor(p[1]*h))*w+Math.min(w-1,Math.floor(p[0]*w))]))return valid;
 }
 return null;
}
/** Preliminary climate supplies runoff; lakes come only from bounded
 * inland depressions below their estimated spill elevation. Rivers follow
 * the approved elevation and are recomputed after accepted lake proposals.
 * No height edits, coastline changes or invented lakes in dry basins. */
export function localStagedHydrology(plan:WorldPlan,balance:GuidedRequest["landBalance"]):WorldPlan{
 const dry={...plan,rivers:[],lakes:[],biomes:[],customBiomes:undefined},grid=physicalGrid(dry,2,true,160),d=drainageModel(grid,{routeFlats:true});
 const lakes:WorldPlan["lakes"]=[];
 for(const c of d.lakeCandidates){
  if(lakes.length>=5||c.maxDepth<25||grid.rain[c.index]<350||c.cells>grid.land.length*.015)continue;
  const pts=basinLake(grid,c.index,c.spillHeight,Math.min(100,Math.max(4,c.cells+4)));
  if(!pts||lakes.some(l=>pointInPolygon(pts[0],l.pts)||pointInPolygon(l.pts[0],pts)))continue;
  const next={...dry,lakes:[...lakes,{name:"Proposed lake "+(lakes.length+1),pts}]};
  try{assertWorldLandBalance(next,balance);lakes.push(next.lakes.at(-1)!);}catch{/* Preserve the chosen land budget. */}
 }
 const wet={...dry,lakes},streams=drainageModel(physicalGrid(wet,2,true,160),{routeFlats:true}).streams;
 return worldPlanInputSchema.parse({...wet,rivers:streams});
}
export function localStagedClimate(plan:WorldPlan):WorldPlan{
 // Climate is a deterministic derived grid, not a new elevation/water edit.
 physicalGrid(plan,2,true,160);
 return plan;
}
export function sparkStagedBiomes(plan:WorldPlan,request:GuidedRequest,biomes:WorldPlanDraft["biomes"],custom:LoreBiome[]):WorldPlan{
 const proposed=makeWorldPlan({...empty,biomes},plan.latitudes,plan.spanKm,request.requestedBiomes,custom);
 const grid=physicalGrid(plan,2,true,160),land=grid.land;
 const zones=proposed.biomes.filter(b=>{
  const ring=loreBoundary("region",b.pts,40);if(!ring)return false;
  let n=0,wet=0;
  for(let i=0;i<land.length;i++)if(pointInPolygon(cellPoint(grid,i),ring)){n++;if(!land[i])wet++;}
  return n>0&&wet/n<.025;
 });
 if(zones.length!==proposed.biomes.length||proposed.biomes.length!==biomes.length)throw Error("One or more biome zones are unknown or fall outside approved land. Review the lore and retry.");
 return worldPlanInputSchema.parse({...plan,biomes:zones,customBiomes:proposed.customBiomes,requestedBiomes:proposed.requestedBiomes});
}
export function generateLocalPhysicalLayer(request:GuidedRequest,plan:WorldPlan|null,layer:GuidedPhysicalLayer,seed:number):WorldPlan{
 if(layer==="elevation")return localStagedElevation(request,seed);
 if(!plan)throw Error("Generate the elevation layer first.");
 if(layer==="hydrology")return localStagedHydrology(plan,request.landBalance);
 if(layer==="climate")return localStagedClimate({...plan,biomes:[],customBiomes:undefined});
 // Local biomes are the natural climate classification. Explicit authored
 // zones can be generated by Spark in the same unapproved biome stage.
 return worldPlanInputSchema.parse({...plan,biomes:[],customBiomes:undefined});
}
