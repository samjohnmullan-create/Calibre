import type {Pt} from "./geometry";
import {latAt,bandMoisture,windAt,type Latitudes} from "./climate";
import {greatCircleAngle} from "./globe-survey";
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
export type PlanningGrid={width:number;height:number;land:Uint8Array;heightM:Float32Array;temperature:Float32Array;rain:Float32Array;latitudes:Latitudes;spanKm:number;world:boolean};
export type LakeCandidate={index:number;point:Pt;cells:number;maxDepth:number;spillHeight:number};
export type Drainage={lakeCandidates:LakeCandidate[];confluences:Pt[];downstream:Int32Array;runoff:Float64Array;basin:Int32Array;outlet:Int32Array;coastal:Uint8Array;closed:number;basins:number;streams:{name:string;pts:Pt[]}[]};
export const MAX_PLANNING_CELLS=20000;
export function validGrid(g:PlanningGrid){const n=g.width*g.height;return Number.isInteger(g.width)&&Number.isInteger(g.height)&&g.width>1&&g.height>1&&n<=MAX_PLANNING_CELLS&&[g.land,g.heightM,g.temperature,g.rain].every(a=>a.length===n)&&Number.isFinite(g.spanKm)&&g.spanKm>0;}
export function cellPoint(g:PlanningGrid,i:number):Pt{return [(i%g.width+.5)/g.width,(Math.floor(i/g.width)+.5)/g.height];}
export function pointCell(g:PlanningGrid,p:Pt){return p.every(x=>Number.isFinite(x)&&x>=0&&x<=1)?Math.min(g.height-1,Math.floor(p[1]*g.height))*g.width+Math.min(g.width-1,Math.floor(p[0]*g.width)):-1;}
const OFFSETS=[[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]] as const;
function neighbours(g:PlanningGrid,i:number,wrap=g.world){
 const x=i%g.width,y=Math.floor(i/g.width);const out:{id:number;dx:number;dy:number}[]=[];
 for(const [dx,dy] of OFFSETS){const yy=y+dy;let xx=x+dx;if(yy<0||yy>=g.height)continue;if(wrap)xx=(xx+g.width)%g.width;if(xx<0||xx>=g.width)continue;const id=yy*g.width+xx;if(id!==i&&!out.some(o=>o.id===id))out.push({id,dx,dy});}return out;
}
function kmBetween(g:PlanningGrid,a:number,b:number){return g.world?greatCircleAngle(cellPoint(g,a),cellPoint(g,b))*g.spanKm/(2*Math.PI):Math.hypot((a%g.width)-(b%g.width),Math.floor(a/g.width)-Math.floor(b/g.width))*g.spanKm/g.width;}
function border(g:PlanningGrid,i:number){return !g.world&&(i%g.width===0||i%g.width===g.width-1||i<g.width||i>=g.width*(g.height-1));}
/** Strict downhill D8 catchments. Flat cells and depressions are explicitly unresolved inland sinks;
 * no artificial uphill channels are introduced and no existing river data is modified. */
export function drainageModel(g:PlanningGrid,options:{routeFlats?:boolean}={}):Drainage{
 if(!validGrid(g))throw Error("Invalid planning raster.");
 const n=g.land.length,downstream=new Int32Array(n).fill(-1),basin=new Int32Array(n).fill(-1),outlet=new Int32Array(n).fill(-1),runoff=new Float64Array(n),coastal=new Uint8Array(n),land:number[]=[];
 for(let i=0;i<n;i++){
  if(!g.land[i])continue;land.push(i);runoff[i]=Math.max(.05,(Number.isFinite(g.rain[i])?g.rain[i]:0)/1000);
  const ns=neighbours(g,i),water=ns.filter(o=>!g.land[o.id]);
  if(water.length){coastal[i]=1;outlet[i]=i;continue;}
  let grade=0;for(const o of ns){if(!g.land[o.id])continue;const fall=g.heightM[i]-g.heightM[o.id],s=fall/Math.max(.001,kmBetween(g,i,o.id));if(fall>.05&&s>grade){grade=s;downstream[i]=o.id;}}
  if(downstream[i]<0)outlet[i]=i;
 }
 // Optional flat routing is for new world generation. Reach only known water/edge outlets,
 // walk upstream over strict downstream links or equal-height (slightly downhill) unresolved cells.
 // Never lower terrain, fill an inland depression or replace an established downhill direction.
 if(options.routeFlats){
  const reached=new Uint8Array(n),queue:number[]=[];
  for(const i of land)if(downstream[i]<0&&(coastal[i]||border(g,i))){reached[i]=1;queue.push(i);}
  for(let k=0;k<queue.length;k++){
   const i=queue[k];
   for(const {id:j} of neighbours(g,i)){
    if(!g.land[j]||reached[j])continue;
    const fall=g.heightM[j]-g.heightM[i];
    if(downstream[j]!==i){
     if(downstream[j]>=0||coastal[j]||border(g,j)||fall<0||fall>.05)continue;
     downstream[j]=i;outlet[j]=-1;
    }
    reached[j]=1;queue.push(j);
   }
  }
 }
 // Equal-height links require a true topological order, rather than elevation sorting.
 let order:number[];
 if(options.routeFlats){
  const degree=new Int32Array(n);
  for(const i of land){const d=downstream[i];if(d>=0)degree[d]++;}
  order=land.filter(i=>degree[i]===0);
  for(let k=0;k<order.length;k++){const d=downstream[order[k]];if(d>=0&&--degree[d]===0)order.push(d);}
  if(order.length!==land.length)throw Error("Drainage network contains a cycle.");
 }else order=land.sort((a,b)=>g.heightM[b]-g.heightM[a]||a-b);
 for(const i of order){const d=downstream[i];if(d>=0)runoff[d]+=runoff[i];}
 for(let j=order.length-1;j>=0;j--){const i=order[j],d=downstream[i];basin[i]=d<0?i:basin[d];}
 const roots=land.filter(i=>downstream[i]<0),closed=roots.filter(i=>!coastal[i]&&!border(g,i)).length;
 // Separate catchment roots ranked by runoff. Omit seam-crossing paths rather than create a spurious line across the map.
 const streams:{name:string;pts:Pt[]}[]=[],used=new Set<number>();
 const sources=land.filter(i=>downstream[i]>=0&&runoff[i]>=Math.max(3,land.length*.0009)).sort((a,b)=>runoff[b]-runoff[a]||a-b);
 for(const source of sources){if(streams.length>=12)break;const root=basin[source];if(root<0||(!coastal[root]&&!border(g,root))||used.has(source))continue;
  const path:number[]=[source];let i=source;while(downstream[i]>=0&&path.length<=n){i=downstream[i];path.push(i);if(used.has(i))break;}
  if(path.length<4||path.some((v,j)=>j>0&&Math.abs(v%g.width-path[j-1]%g.width)>1))continue;
  // Compress only straight runs: keep all corners, and skip features too detailed for the canonical 40-point format.
  const reduced=compressCells(g,path);if(reduced.length>40)continue;
  const points=reduced.map(i=>cellPoint(g,i));
  // Extend an actual coastal outlet to its neighbouring water cell. Do not extend
  // tributaries that join an existing stream, or jump across the image seam.
  if(options.routeFlats&&i===root&&coastal[i]&&!used.has(i)&&points.length<40){
   const water=neighbours(g,i,false).filter(o=>!g.land[o.id]).sort((a,b)=>Math.abs(a.dx)+Math.abs(a.dy)-Math.abs(b.dx)-Math.abs(b.dy)||a.id-b.id)[0];
   if(water)points.push(cellPoint(g,water.id));
  }
  streams.push({name:"Proposed river "+(streams.length+1),pts:points});path.forEach(x=>used.add(x));
 }
 const incoming=new Uint8Array(n);for(const i of land){const d=downstream[i];if(d>=0&&runoff[i]>=2)incoming[d]++;}
 const confluences=land.filter(i=>incoming[i]>=2&&runoff[i]>=5).sort((a,b)=>runoff[b]-runoff[a]).slice(0,24).map(i=>cellPoint(g,i));
 return {downstream,runoff,basin,outlet,coastal,closed,basins:roots.length,streams,lakeCandidates:potentialLakes(g,coastal),confluences};
}
function compressCells(g:PlanningGrid,path:number[]){
 if(path.length<3)return path.slice();
 const direction=(a:number,b:number)=>[(b%g.width)-(a%g.width),Math.floor(b/g.width)-Math.floor(a/g.width)].join(",");
 const out=[path[0]];for(let i=1;i<path.length-1;i++)if(direction(path[i-1],path[i])!==direction(path[i],path[i+1]))out.push(path[i]);out.push(path[path.length-1]);return out;
}
export const MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"] as const;
/** Earth-like seasonal approximation around the annual means, with opposite hemispheres
 * and annual rainfall conserved. Not a forecast, axial-tilt simulation or historical climate. */
export function seasonalClimate(annualTemp:number,annualRain:number,latitude:number,month:number,inland=.5){
 const hemisphere=latitude<0?-1:1,phase=Math.cos((clamp(month,0,11)-6)*Math.PI/6)*hemisphere,abs=Math.abs(latitude)/90;
 const amplitude=2+18*abs*(.55+.45*clamp(inland,0,1)),wet=abs<.32?.28:abs<.65?.12:-.12;
 return {temp:annualTemp+phase*amplitude,rain:Math.max(0,annualRain)/12*(1+wet*phase),wind:windAt(latitude).belt};
}
export function slopePercent(g:PlanningGrid,i:number){
 let sum=0,count=0;for(const o of neighbours(g,i)){if(!g.land[o.id])continue;sum+=Math.abs(g.heightM[o.id]-g.heightM[i])/Math.max(1,kmBetween(g,i,o.id)*1000)*100;count++;}return count?sum/count:100;
}
export type SiteKind="settlement"|"port"|"farm"|"fort";
export type SiteCandidate={index:number;point:Pt;score:number;reasons:string[];altitude:number;rainfall:number};
/** Optional candidate eligibility and known-water masks do not change the physical grid or drainage. */
export type SiteFilters={eligible?:Uint8Array;seaCoast?:Uint8Array;freshWater?:Uint8Array};
export function settlementSites(g:PlanningGrid,d:Drainage,kind:SiteKind,existing:Pt[]=[],resources:Pt[]=[],filters:SiteFilters={}):SiteCandidate[]{
 if(!validGrid(g)||Object.values(filters).some(mask=>mask&&mask.length!==g.land.length))return [];
 const candidates:SiteCandidate[]=[];
 const influence=(ps:Pt[],radius:number)=>{const result=new Uint8Array(g.land.length);for(const k of new Set(ps.map(p=>pointCell(g,p)).filter(i=>i>=0))){const x=k%g.width,y=Math.floor(k/g.width);for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){if(dx*dx+dy*dy>radius*radius)continue;const yy=y+dy,xx=g.world?(x+dx+g.width)%g.width:x+dx;if(yy>=0&&yy<g.height&&xx>=0&&xx<g.width)result[yy*g.width+xx]=1;}}return result;};
 const occupied=influence(existing,2),resourceField=influence(resources,3);
 const near=(i:number,ps:Pt[],cells:number)=>ps.some(p=>{const k=pointCell(g,p);if(k<0)return false;let x=Math.abs(i%g.width-k%g.width);if(g.world)x=Math.min(x,g.width-x);return Math.hypot(x,Math.floor(i/g.width)-Math.floor(k/g.width))<=cells;});
 for(let i=0;i<g.land.length;i++){if(!g.land[i]||occupied[i]||(filters.eligible&&!filters.eligible[i]))continue;
  const h=g.heightM[i],slope=slopePercent(g,i),rain=g.rain[i],temp=g.temperature[i],ns=neighbours(g,i);
  const coast=filters.seaCoast?!!filters.seaCoast[i]:!!d.coastal[i],river=filters.freshWater?!!filters.freshWater[i]:(ns.some(o=>g.land[o.id]&&d.runoff[o.id]>6)||d.runoff[i]>6),resource=!!resourceField[i];
  if(kind==="port"&&!coast)continue;
  const level=clamp(1-slope/14,0,1),comfort=clamp(1-Math.abs(temp-17)/32,0,1),moist=clamp(1-Math.abs(rain-850)/1400,0,1),fresh=river?1:moist*.45;
  const heightFit=clamp(1-h/3500,0,1);
  let score=kind==="fort"?(.30*clamp(h/1200,0,1)+.20*level+.15*comfort+.20*fresh+.15*Number(resource)):kind==="port"?(.32*level+.20*comfort+.17*fresh+.16*heightFit+.15*Number(resource)):kind==="farm"?(.35*level+.25*moist+.20*comfort+.10*heightFit+.10*fresh):(.28*level+.20*comfort+.19*fresh+.14*heightFit+.10*moist+.09*Number(resource));
  if(kind!=="fort"&&h>3000)score*=.4;
  const reasons=[slope<5?"Gentle modelled slope":slope>14?"Steep terrain":"Moderate slope",river?(filters.freshWater?"Near planned river or lake":"Modelled drainage nearby"):"Fresh water unverified",coast?(filters.seaCoast?"Near planned sea coast":"Artwork water edge"):"Inland",resource?"Near mapped resource":"No nearby mapped resource",Math.round(temp)+"°C annual · "+Math.round(rain)+" mm/yr"];
  candidates.push({index:i,point:cellPoint(g,i),score:Math.round(score*100),reasons,altitude:h,rainfall:rain});
 }
 candidates.sort((a,b)=>b.score-a.score||a.index-b.index);const out:SiteCandidate[]=[];
 for(const site of candidates){if(out.length>=8)break;if(near(site.index,out.map(s=>s.point),4))continue;out.push(site);}return out;
}
class Heap{
 private a:{id:number;cost:number}[]=[];
 push(v:{id:number;cost:number}){const a=this.a;a.push(v);let i=a.length-1;while(i){const p=(i-1)>>1;if(a[p].cost<=v.cost)break;a[i]=a[p];i=p;}a[i]=v;}
 pop(){const a=this.a;if(!a.length)return undefined;const top=a[0],last=a.pop()!;if(a.length){let i=0;while(i*2+1<a.length){let c=i*2+1;if(c+1<a.length&&a[c+1].cost<a[c].cost)c++;if(a[c].cost>=last.cost)break;a[i]=a[c];i=c;}a[i]=last;}return top;}
}
export type PlanningTravel="foot"|"horse"|"caravan"|"ship";
const SPEED:Record<PlanningTravel,number>={foot:30,horse:60,caravan:25,ship:160};
export type PlannedRoute={points:Pt[];km:number;days:number;climbM:number;mode:PlanningTravel};
/** Least-cost grid route with slope and climate penalties. No water crossing for land routes;
 * no land crossing for ships, no diagonal corner cutting, no automatic bridges. */
export function planTerrainRoute(g:PlanningGrid,a:Pt,b:Pt,mode:PlanningTravel,options?:{snowWater?:Float32Array}):PlannedRoute|null{
 if(!validGrid(g)||options?.snowWater&&(options.snowWater.length!==g.land.length||options.snowWater.some(v=>!Number.isFinite(v)||v<0)))return null;const start=pointCell(g,a),end=pointCell(g,b),sea=mode==="ship",pass=(i:number)=>i>=0&&(sea?!g.land[i]:!!g.land[i]);
 if(start===end||!pass(start)||!pass(end))return null;
 const n=g.land.length,dist=new Float64Array(n).fill(Infinity),prev=new Int32Array(n).fill(-1),heap=new Heap();dist[start]=0;heap.push({id:start,cost:0});
 while(true){const next=heap.pop();if(!next)break;const {id,cost}=next;if(cost!==dist[id])continue;if(id===end)break;
  // No seam wrapping in route output: a path is stored in ordinary flat-map coordinates.
  for(const o of neighbours(g,id,false)){if(!pass(o.id))continue;
   if(o.dx&&o.dy&&(!pass(id+o.dx)||!pass(id+o.dy*g.width)))continue;
   const km=Math.max(.001,kmBetween(g,id,o.id)),grade=sea?0:Math.abs(g.heightM[o.id]-g.heightM[id])/(km*1000);
   if(!sea&&grade>(mode==="foot"?.45:mode==="horse"?.30:.20))continue;
   const heat=sea?0:Math.max(0,Math.abs(g.temperature[o.id]-16)-15)/50,wet=sea?0:Math.max(0,g.rain[o.id]-1800)/6000;
   // Snow water-equivalent is a modelled precipitation index, not snow depth.
   const snow=sea||!options?.snowWater?0:Math.min(2,options.snowWater[o.id]/180)*(mode==="caravan"?1.3:mode==="horse"?1:.7);
   const weight=km*(1+grade*(mode==="caravan"?12:mode==="horse"?9:6)+heat+wet+snow)/SPEED[mode];
   if(cost+weight<dist[o.id]){dist[o.id]=cost+weight;prev[o.id]=id;heap.push({id:o.id,cost:dist[o.id]});}
  }
 }
 if(!Number.isFinite(dist[end]))return null;
 const cells:number[]=[];for(let i=end;i>=0;i=prev[i]){cells.push(i);if(i===start)break;if(cells.length>n)return null;}cells.reverse();
 let km=0,climbM=0;for(let i=1;i<cells.length;i++){km+=kmBetween(g,cells[i-1],cells[i]);if(!sea)climbM+=Math.max(0,g.heightM[cells[i]]-g.heightM[cells[i-1]]);}
 return {points:compressCells(g,cells).map(i=>cellPoint(g,i)),km,days:dist[end],climbM,mode};
}
export function planningGridFromRaster(input:{width:number;height:number;land:Uint8Array;heights:Float32Array;temp:Float32Array;rain:Float32Array;latitudes:Latitudes;spanKm:number;world:boolean}):PlanningGrid{
 const {width,height}=input,scale=Math.min(1,128/Math.max(width,height)),w=Math.max(2,Math.round(width*scale)),h=Math.max(2,Math.round(height*scale)),n=w*h;
 const land=new Uint8Array(n),heightM=new Float32Array(n),temperature=new Float32Array(n),rain=new Float32Array(n);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=y*w+x,src=Math.min(height-1,Math.floor((y+.5)*height/h))*width+Math.min(width-1,Math.floor((x+.5)*width/w));land[k]=input.land[src]?1:0;heightM[k]=input.heights[src];temperature[k]=input.temp[src];rain[k]=input.rain[src];}
 return {width:w,height:h,land,heightM,temperature,rain,latitudes:input.latitudes,spanKm:input.spanKm,world:input.world};
}

/** Priority flood estimates the elevation at which inland depressions would spill.
 * It does not fill actual saved terrain or assert a lake has enough water to exist. */
export function potentialLakes(g:PlanningGrid,coastal:Uint8Array):LakeCandidate[]{
 if(!validGrid(g)||coastal.length!==g.land.length)return [];
 const n=g.land.length,seen=new Uint8Array(n),filled=new Float32Array(n),heap=new Heap();
 for(let i=0;i<n;i++)if(g.land[i]&&(coastal[i]||border(g,i))){seen[i]=1;filled[i]=g.heightM[i];heap.push({id:i,cost:filled[i]});}
 while(true){const p=heap.pop();if(!p)break;for(const o of neighbours(g,p.id)){if(seen[o.id]||!g.land[o.id])continue;seen[o.id]=1;filled[o.id]=Math.max(g.heightM[o.id],p.cost);heap.push({id:o.id,cost:filled[o.id]});}}
 const done=new Uint8Array(n),candidates:LakeCandidate[]=[];
 const deep=(i:number)=>!!seen[i]&&!!g.land[i]&&filled[i]-g.heightM[i]>=5;
 for(let i=0;i<n;i++){if(done[i]||!deep(i))continue;const stack=[i];done[i]=1;let cells=0,deepest=i,depth=0;
  while(stack.length){const k=stack.pop()!;cells++;const d=filled[k]-g.heightM[k];if(d>depth){depth=d;deepest=k;}for(const o of neighbours(g,k)){if(!done[o.id]&&deep(o.id)){done[o.id]=1;stack.push(o.id);}}}
  if(cells>=2)candidates.push({index:deepest,point:cellPoint(g,deepest),cells,maxDepth:depth,spillHeight:filled[deepest]});
 }
 return candidates.sort((a,b)=>b.cells*b.maxDepth-a.cells*a.maxDepth||a.index-b.index).slice(0,12);
}
