import type {WorldPlan} from "./world-plan";
import type {NamedGeographyExport} from "./atlas-named-geography-schema";
import type {NamedSites,NamedSite} from "./atlas-named-sites-schema";
import type {SiteEntry} from "./atlas-named-sites";
import {resolveGeographicRealms,publicCanonical,type LocationEdge} from "./geographic-realm";
import {namedRegionKind} from "./atlas-named-geography";
import {bbox,pointInPolygon,type Pt} from "./geometry";
import {physicalGrid,plannedLandMask} from "./world-geography";
import {planTerrainRoute,pointCell,cellPoint,type PlanningGrid} from "./geography-planning";
import {greatCircleAngle} from "./globe-survey";
import {polarIceAt} from "./polar-settings";
import {MAX_NAMED_ROUTES,MAX_ROUTE_STOPS,MAX_NAMED_ROUTE_VERTICES,namedRoutesSchema,type NamedRoutes,type NamedRoute} from "./atlas-named-routes-schema";

type Stop=NamedSite&{point:Pt};
export type RouteTarget={entry:SiteEntry;basis:string;mode:NamedRoute["mode"];stopIds:string[];stops:Stop[];rings:Pt[][];from:number|null;to:number|null;issue:string|null};
const property=(e:SiteEntry,key:string)=>String((Array.isArray(e.properties)?e.properties:[]).find(p=>p&&typeof p.key==="string"&&p.key.trim().toLowerCase()===key.toLowerCase())?.value??"");
const hash=(v:unknown)=>{const s=JSON.stringify(v);let a=0x811c9dc5,b=0x9e3779b9;for(let i=0;i<s.length;i++){a=Math.imul(a^s.charCodeAt(i),0x01000193);b=Math.imul(b^s.charCodeAt(i),0x85ebca6b);}return (a>>>0).toString(16).padStart(8,"0")+(b>>>0).toString(16).padStart(8,"0");};
const modeFor=(e:SiteEntry,anc:SiteEntry[]):NamedRoute["mode"]=>{
 const kind=property(e,"Route kind").toLowerCase(),name=e.name.toLowerCase(),hint=[e.summary??"",kind].join(" ");
 if(anc.some(a=>["region","territory","kingdom"].includes(a.type)&&namedRegionKind(a)==="subsurface")||/\b(underground|subsurface|tunnel)\b/i.test(hint)||/\bunder[- ]road\b/i.test(name))return "deferred";
 if(/\b(mixed|multimodal)\b/i.test(kind)||/\bcauseways?\b/i.test(hint)&&/\bchannels?\b/i.test(hint)||/\blittle roads\b/i.test(name)||/\bminor paths, alleys\b/i.test(hint)||/\briver road\b/i.test(name))return "deferred";
 if(/\b(ship|shipping|sea|ocean|ferry|marine|naval)\b/i.test(kind)||/\b(ferry|shipping lane|sea route|ocean passage)\b/i.test(name))return "sea";
 return "land";
};
const pointEqual=(a:Pt,b:Pt)=>Math.abs(a[0]-b[0])<1e-10&&Math.abs(a[1]-b[1])<1e-10;
const distance=(a:Pt,b:Pt)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const haversineKm=(a:Pt,b:Pt,span:number)=>greatCircleAngle(a,b)*span/(2*Math.PI);
export const namedRouteLength=(points:Pt[],span:number)=>points.slice(1).reduce((n,p,i)=>n+haversineKm(points[i],p,span),0);

function orderStops(stops:Stop[],explicit:string){
 if(explicit.trim()){
  const names=explicit.split(/[;\n]/).map(s=>s.trim().toLowerCase()).filter(Boolean);
  const ordered=names.map(name=>stops.filter(s=>s.entryId.toLowerCase()===name||s.name.toLowerCase()===name));
  return ordered.length===stops.length&&ordered.every(v=>v.length===1)&&new Set(ordered.map(v=>v[0].entryId)).size===stops.length?ordered.map(v=>v[0]):null;
 }
 if(stops.length<=2)return stops.slice().sort((a,b)=>a.point[0]-b.point[0]||a.point[1]-b.point[1]||a.entryId.localeCompare(b.entryId));
 // Infer only an approximate geographic ordering, not a canonical
 // historical itinerary. Use the long axis of the linked locations.
 let a=stops[0],b=stops[1],best=-1;
 for(const x of stops)for(const y of stops){const d=greatCircleAngle(x.point,y.point);if(d>best){a=x;b=y;best=d;}}
 if(a.point[0]>b.point[0]||a.point[0]===b.point[0]&&a.point[1]>b.point[1])[a,b]=[b,a];
 const dx=b.point[0]-a.point[0],dy=(b.point[1]-a.point[1])*.5;
 return stops.slice().sort((x,y)=>((x.point[0]-y.point[0])*dx+(x.point[1]-y.point[1])*.5*dy)||x.entryId.localeCompare(y.entryId));
}

/** Permanent route-owned connects edges specify stops. Other associated
 * landmarks, regions, feeder roads and reverse village access links do
 * not silently become compulsory stops. Dated links require era review. */
export function namedRouteTargets(entries:readonly SiteEntry[],edges:readonly LocationEdge[],named:NamedGeographyExport,sites:NamedSites){
 const allEntries=new Map(entries.map(e=>[e.id,e])),byId=new Map(entries.filter(publicCanonical).map(e=>[e.id,e])),resolved=resolveGeographicRealms(entries,edges),bySite=new Map(sites.items.map(s=>[s.entryId,s]));
 const result:RouteTarget[]=[];
 for(const e of [...byId.values()].filter(e=>e.type==="road").sort((a,b)=>a.id.localeCompare(b.id))){
  const r=resolved.get(e.id);if(e.realm_id!==named.realmId&&r?.realmId!==named.realmId)continue;
  const anc=[...(r?.ancestors??[])].filter(id=>id!==e.id).map(id=>byId.get(id)).filter((v):v is SiteEntry=>!!v).sort((a,b)=>a.id.localeCompare(b.id));
  const mode=modeFor(e,anc),parents=anc.filter(a=>a.type==="continent"),rings=named.continents.filter(c=>parents.some(a=>a.id===c.entryId)).map(c=>c.geometry);
  const links=edges.filter(x=>x.source_id===e.id&&x.rel_type==="connects").sort((a,b)=>a.target_id.localeCompare(b.target_id)||(a.valid_from??-Infinity)-(b.valid_from??-Infinity)||(a.valid_to??Infinity)-(b.valid_to??Infinity));
  // Resolve public endpoints only. An inaccessible settlement link is
  // never leaked as a name or ID in the returned catalogue.
  const stopsEdges=links.filter(l=>byId.get(l.target_id)?.type==="settlement"&&resolved.get(l.target_id)?.realmId===named.realmId);
  const unavailableStop=links.some(l=>!allEntries.has(l.target_id)||allEntries.get(l.target_id)?.type==="settlement"&&!stopsEdges.some(x=>x.target_id===l.target_id));
  const allIds=[...new Set(stopsEdges.map(l=>l.target_id))];
  const stopIds=allIds.length<=MAX_ROUTE_STOPS?allIds:[];
  const stops=stopIds.flatMap(id=>{const s=bySite.get(id);return s?.point&&s.environment==="surface"?[{...s,point:s.point}]:[];});
  const periodFrom=Math.max(e.start_year??-Infinity,...stops.map(s=>s.from??-Infinity)),periodTo=Math.min(e.end_year??Infinity,...stops.map(s=>s.to??Infinity));
  let issue:string|null=null,ordered=stops;
  if(!r||r.realmId!==named.realmId||!r.ancestors.has(named.worldEntryId))issue="Route has no resolved permanent home in the selected world.";
  else if(mode==="deferred")issue="This is a subsurface, mixed-mode or local network, or follows named rivers. Review its specialised geometry separately.";
  else if(mode==="land"&&(parents.length!==1||!rings.length))issue="A land route needs one reviewed parent continent.";
  else if(allIds.length>MAX_ROUTE_STOPS)issue="Too many linked stops for one world-scale route; split or review its authored itinerary.";
  else if(stopsEdges.some(l=>l.valid_from!=null||l.valid_to!=null))issue="Dated route connections need an explicit historical itinerary.";
  else if(unavailableStop)issue="A route connection is unavailable, noncanonical or outside the selected world. Review its eligible stops.";
  else if(stopIds.length<2)issue="Add at least two permanent road-to-settlement connects relationships.";
  else if(stops.length!==stopIds.length||stopIds.some(id=>resolved.get(id)?.realmId!==named.realmId))issue="One or more linked settlements are unplaced, underground or outside this world.";
  else if(mode==="land"&&stops.some(s=>s.continentId!==parents[0].id))issue="A linked stop is outside the land route's parent continent.";
  else if(periodFrom>periodTo)issue="The road and linked settlements have no shared valid era.";
  else{
   const sorted=orderStops(stops,property(e,"Route stop order"));
   if(!sorted)issue="Explicit route stop order must identify each linked settlement exactly once.";
   else ordered=sorted;
  }
  const basis=hash([e.id,e.name,e.summary,e.realm_id,e.start_year,e.end_year,e.properties,anc.map(a=>[a.id,a.type,a.properties]),rings,stopsEdges.map(l=>[l.target_id,l.valid_from??null,l.valid_to??null]),stopIds.map(id=>bySite.get(id)??null),issue]);
  result.push({entry:e,basis,mode,stopIds:issue?stopIds:ordered.map(s=>s.entryId),stops:ordered,rings,from:periodFrom<=periodTo&&Number.isFinite(periodFrom)?periodFrom:e.start_year??null,to:periodFrom<=periodTo&&Number.isFinite(periodTo)?periodTo:e.end_year??null,issue});
 }
 if(result.length>MAX_NAMED_ROUTES)throw Error("The world exceeds the "+MAX_NAMED_ROUTES+" named-route review capacity. No routes were silently omitted.");
 return result.sort((a,b)=>a.entry.name.localeCompare(b.entry.name)||a.entry.id.localeCompare(b.entry.id));
}

type Ring={pts:Pt[];box:ReturnType<typeof bbox>};
const ringsOf=(rs:Pt[][]):Ring[]=>rs.map(pts=>({pts,box:bbox(pts)}));
const contains=(rs:Ring[],p:Pt)=>rs.some(r=>p[0]>=r.box.x0&&p[0]<=r.box.x1&&p[1]>=r.box.y0&&p[1]<=r.box.y1&&pointInPolygon(p,r.pts));
const lerp=(a:Pt,b:Pt,t:number):Pt=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const cross=(x:number,y:number,u:number,v:number)=>x*v-y*u;
/** Split each straight map segment at all exact boundary crossings.
 * Midpoint checks cover every open interval, including tiny islands and
 * lakes that a coarse grid can miss. A coastline is not altered. */
function segmentIntervals(a:Pt,b:Pt,rings:Ring[]){
 const dx=b[0]-a[0],dy=b[1]-a[1],d2=dx*dx+dy*dy,ts=[0,1];
 if(d2<1e-24)return [a];
 for(const r of rings){
  if(Math.max(a[0],b[0])<r.box.x0||Math.min(a[0],b[0])>r.box.x1||Math.max(a[1],b[1])<r.box.y0||Math.min(a[1],b[1])>r.box.y1)continue;
  for(let i=0;i<r.pts.length;i++){
   const p=r.pts[i],q=r.pts[(i+1)%r.pts.length],ux=q[0]-p[0],uy=q[1]-p[1],vx=p[0]-a[0],vy=p[1]-a[1],den=cross(dx,dy,ux,uy);
   if(Math.abs(den)>1e-15){const t=cross(vx,vy,ux,uy)/den,s=cross(vx,vy,dx,dy)/den;if(t>0&&t<1&&s>=-1e-10&&s<=1+1e-10)ts.push(t);}
   else if(Math.abs(cross(vx,vy,dx,dy))<1e-14){for(const k of [p,q]){const t=((k[0]-a[0])*dx+(k[1]-a[1])*dy)/d2;if(t>0&&t<1)ts.push(t);}}
  }
 }
 ts.sort((a,b)=>a-b);
 const out:Pt[]=[];for(let i=1;i<ts.length;i++)if(ts[i]-ts[i-1]>1e-10)out.push(lerp(a,b,(ts[i]+ts[i-1])/2));
 return out;
}
type Domain={sea:boolean;land:Ring[];lakes:Ring[];plan:WorldPlan};
const domain=(plan:WorldPlan,sea:boolean,allowed?:Pt[][]):Domain=>({sea,land:ringsOf(sea?plan.landmasses??[]:allowed??plan.landmasses??[]),lakes:ringsOf(plan.lakes.map(l=>l.pts)),plan});
function validAt(d:Domain,p:Pt){
 return p.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&!contains(d.lakes,p)&&(d.sea?!contains(d.land,p)&&!polarIceAt(d.plan.polarSettings,p[0],p[1]):contains(d.land,p));
}
function validSegment(d:Domain,a:Pt,b:Pt){
 if(Math.abs(a[0]-b[0])>.5||!validAt(d,a)||!validAt(d,b))return false;
 if(!segmentIntervals(a,b,[...d.land,...d.lakes]).every(p=>validAt(d,p)))return false;
 if(d.sea){const steps=Math.max(1,Math.ceil(distance(a,b)*512));for(let i=1;i<steps;i++){const p=lerp(a,b,i/steps);if(polarIceAt(d.plan.polarSettings,p[0],p[1]))return false;}}
 return true;
}
export function routeLineFits(plan:WorldPlan,geometry:Pt[],mode:"land"|"sea",allowed?:Pt[][]){
 if(geometry.length<2)return false;
 const d=domain(plan,mode==="sea",allowed);
 return geometry.slice(1).every((p,i)=>validSegment(d,geometry[i],p));
}
/** A sea route ends offshore near a mapped port, not on dry land.
 * The short unsurveyed shore approach must exit land only once and
 * never pass through an inland lake or another island. */
function portApproach(d:Domain,a:Pt,b:Pt){
 if(distance(a,b)>.012||!contains(d.land,a)||contains(d.lakes,a)||!validAt(d,b))return false;
 let sea=false;
 for(const p of segmentIntervals(a,b,[...d.land,...d.lakes])){
  if(contains(d.lakes,p))return false;
  if(contains(d.land,p)){if(sea)return false;}else sea=true;
 }
 return sea;
}
function snap(g:PlanningGrid,d:Domain,p:Pt){
 const i=pointCell(g,p);if(i<0)return null;
 const x=i%g.width,y=Math.floor(i/g.width),candidates:Pt[]=[];
 for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){
  const xx=x+dx,yy=y+dy;if(xx<0||xx>=g.width||yy<0||yy>=g.height)continue;
  const j=yy*g.width+xx;if(d.sea?g.land[j]:!g.land[j])continue;
  const q=cellPoint(g,j);if(distance(p,q)<=.012)candidates.push(q);
 }
 candidates.sort((a,b)=>distance(a,p)-distance(b,p));
 return candidates.find(q=>d.sea?portApproach(d,p,q):validSegment(d,p,q))??null;
}
function gridFor(g:PlanningGrid,d:Domain){
 const mask=plannedLandMask({landmasses:d.land.map(r=>r.pts),lakes:d.sea?[]:d.lakes.map(r=>({name:"",pts:r.pts}))},g.width,g.height);
 if(d.sea)for(let i=0;i<mask.length;i++){const p=cellPoint(g,i);if(polarIceAt(d.plan.polarSettings,p[0],p[1]))mask[i]=1;}
 return {...g,land:mask};
}
function leg(g:PlanningGrid,d:Domain,a:Pt,b:Pt){
 const p=snap(g,d,a),q=snap(g,d,b);
 if(!p||!q)return null;
 const mode=d.sea?"ship":"caravan",speed=d.sea?160:25;
 if(pointEqual(p,q)&&d.sea)return null;
 const route=pointEqual(p,q)?{points:[p],days:0,km:0}:planTerrainRoute(g,p,q,mode);
 if(!route)return null;
 const geometry=(d.sea?route.points:[a,...route.points,b]).filter((p,i,all)=>!i||!pointEqual(p,all[i-1]));
 if(geometry.length<2||geometry.length>500||!geometry.slice(1).every((p,i)=>validSegment(d,geometry[i],p)))return null;
 const km=namedRouteLength(geometry,g.spanKm),days=route.days+Math.max(0,km-route.km)/speed;
 return km>0&&days>0?{geometry,km,days}:null;
}
const unresolved=(t:RouteTarget,reason:string):NamedRoute=>({entryId:t.entry.id,name:t.entry.name.slice(0,120),basis:t.basis,mode:t.mode,stopIds:t.stopIds,geometry:null,stopIndices:[],km:null,days:null,from:t.from,to:t.to,reason:reason.slice(0,320)});
function fitsRoute(r:NamedRoute,t:RouteTarget,plan:WorldPlan){
 if(!r.geometry)return true;
 if(t.issue||t.mode==="deferred"||r.mode!==t.mode||r.stopIds.join("|")!==t.stopIds.join("|")||r.from!==t.from||r.to!==t.to||!plan.spanKm)return false;
 const d=domain(plan,t.mode==="sea",t.rings);
 if(!r.geometry.slice(1).every((p,i)=>validSegment(d,r.geometry![i],p)))return false;
 if(!r.stopIds.every((id,i)=>{const p=t.stops.find(s=>s.entryId===id)?.point,q=r.geometry![r.stopIndices[i]];return !!p&&!!q&&(d.sea?portApproach(d,p,q):pointEqual(p,q));}))return false;
 return Math.abs(namedRouteLength(r.geometry,plan.spanKm)-r.km!)<.01;
}
export function proposeNamedRoutes(plan:WorldPlan,named:NamedGeographyExport,targets:readonly RouteTarget[],previous?:NamedRoutes){
 if(!plan.spanKm||!plan.landmasses?.length)throw Error("A calibrated world with approved land and water is required.");
 const base=physicalGrid(plan,2,true,192),old=new Map(previous?.items.map(r=>[r.entryId,r])??[]),items:NamedRoute[]=[];let vertices=0,attemptedLegs=0;
 for(const t of targets){
  const existing=old.get(t.entry.id);
  if(existing?.basis===t.basis&&existing.geometry&&fitsRoute(existing,t,plan)&&vertices+existing.geometry.length<=MAX_NAMED_ROUTE_VERTICES){items.push(existing);vertices+=existing.geometry.length;continue;}
  if(existing?.basis===t.basis&&!existing.geometry&&existing.reason.startsWith("Deferred by the author")){items.push(existing);continue;}
  if(t.issue||t.mode==="deferred"){items.push(unresolved(t,t.issue??"Specialised route requires review."));continue;}
  if(attemptedLegs+t.stops.length-1>96){items.push(unresolved(t,"This review pass reached its route-calculation budget. Refresh to continue remaining routes."));continue;}
  attemptedLegs+=t.stops.length-1;
  const d=domain(plan,t.mode==="sea",t.rings),g=gridFor(base,d),geometry:Pt[]=[],indices=[0];let days=0,failure="";
  for(let i=1;i<t.stops.length;i++){
   const a=t.stops[i-1],b=t.stops[i],l=leg(g,d,a.point,b.point);
   if(!l){failure="No safe "+(d.sea?"open-water":"dry-land")+" path between "+a.name+" and "+b.name+" at world-map resolution.";break;}
   if(geometry.length&&!pointEqual(geometry.at(-1)!,l.geometry[0])){failure="A shared stop needs a consistent shoreline approach.";break;}
   geometry.push(...(geometry.length?l.geometry.slice(1):l.geometry));indices.push(geometry.length-1);days+=l.days;
   if(geometry.length>500||vertices+geometry.length>MAX_NAMED_ROUTE_VERTICES){failure="Route exceeds the saved geometry budget; review at local scale.";break;}
  }
  if(failure||geometry.length<2){items.push(unresolved(t,failure||"No continuous route could be recovered."));continue;}
  const row:NamedRoute={...unresolved(t,"Reviewed endpoint proposal"),geometry,stopIndices:indices,km:namedRouteLength(geometry,plan.spanKm),days,reason:(property(t.entry,"Route stop order")?"Authored stop order. ":"Proposed geographic stop order, not an authored itinerary. ")+(d.sea?"Open-water route with nearby port approaches; depth, tides and currents unverified.":"Terrain-following dry-land route; bridge locations, road surface and seasonal closures unverified.")};
  if(!fitsRoute(row,t,plan)){items.push(unresolved(t,"Route does not fit exact accepted geometry; no line saved."));continue;}
  items.push(row);vertices+=geometry.length;
 }
 return namedRoutesSchema.parse({realmId:named.realmId,approved:false,items});
}
export function deferNamedRoute(routes:NamedRoutes,entryId:string){
 if(routes.approved||!routes.items.some(r=>r.entryId===entryId))throw Error("Reopen the named route review first.");
 return namedRoutesSchema.parse({...routes,items:routes.items.map(r=>r.entryId===entryId?{...r,geometry:null,stopIndices:[],km:null,days:null,reason:"Deferred by the author; no route geometry will import."}:r)});
}
export function namedRouteChanges(routes:NamedRoutes|undefined,targets:readonly RouteTarget[],plan:WorldPlan){
 const old=new Map(routes?.items.map(r=>[r.entryId,r])??[]),ids=new Set(targets.map(t=>t.entry.id));
 return {total:targets.length,added:targets.filter(t=>!old.has(t.entry.id)).map(t=>({entryId:t.entry.id,name:t.entry.name})),changed:targets.filter(t=>{const r=old.get(t.entry.id);return !!r&&(r.basis!==t.basis||!fitsRoute(r,t,plan));}).map(t=>({entryId:t.entry.id,name:t.entry.name})),removed:[...old.keys()].filter(id=>!ids.has(id)).length};
}
export function validateNamedRouteLore(routes:NamedRoutes,named:NamedGeographyExport,plan:WorldPlan,targets:readonly RouteTarget[]){
 namedRoutesSchema.parse(routes);
 if(routes.realmId!==named.realmId||routes.items.length!==targets.length)throw Error("The named route catalogue changed; refresh before import.");
 const byId=new Map(targets.map(t=>[t.entry.id,t]));
 for(const r of routes.items){const t=byId.get(r.entryId);if(!t||r.basis!==t.basis||r.name!==t.entry.name.slice(0,120)||!fitsRoute(r,t,plan))throw Error("Named route lore or geometry changed; refresh before import.");}
 return routes;
}
export function assertNoDuplicateRouteBindings(routes:NamedRoutes|undefined,bindings:import("./atlas-lore-binding-schema").LorePlacementSet|undefined){
 if(!routes?.approved||!bindings)return;
 if(routes.items.some(r=>r.geometry&&bindings.items.some(b=>b.kind==="route"&&b.entryId===r.entryId&&(r.from??-Infinity)<=(b.to??Infinity)&&(b.from??-Infinity)<=(r.to??Infinity))))throw Error("A named route already has an overlapping optional lore line. Defer the route or remove the duplicate optional binding.");
}
