import type {WorldPlan} from "./world-plan";
import type {NamedGeographyExport} from "./atlas-named-geography-schema";
import type {NamedWater} from "./atlas-named-water-schema";
import type {GeographicEntry,LocationEdge} from "./geographic-realm";
import {resolveGeographicRealms,publicCanonical} from "./geographic-realm";
import {namedAreaLayer,namedRegionKind} from "./atlas-named-geography";
import {waterFeatureKind,validateNamedWaterGeometry} from "./atlas-named-water";
import {pointInPolygon,bbox,type Pt} from "./geometry";
import {assessRivers} from "./hydrology";
import {plannedLandMask} from "./world-geography";
import polygonClipping from "polygon-clipping";

export type CheckStatus="compatible"|"review"|"unplaced";
export type GeographyCheck={entryId:string;name:string;status:CheckStatus;detail:string};
export type TerrainForm="mountain range"|"volcanic range"|"highlands"|"hills"|"plateau"|"icefield"|"coastal cliffs"|"valleys";
const terrainForms:readonly TerrainForm[]=["mountain range","volcanic range","highlands","hills","plateau","icefield","coastal cliffs","valleys"];
const prop=(e:GeographicEntry,key:string)=>String((Array.isArray(e.properties)?e.properties:[]).find(p=>p&&typeof p.key==="string"&&p.key.trim().toLowerCase()===key.toLowerCase())?.value??"").trim();
const norm=(s:string)=>s.trim().toLowerCase();
export function terrainForm(e:GeographicEntry):TerrainForm|null{
 if(!["region","kingdom","territory"].includes(e.type)||namedRegionKind(e)!=="land")return null;
 const explicit=norm(prop(e,"Terrain form"));
 if(explicit)return terrainForms.includes(explicit as TerrainForm)?explicit as TerrainForm:null;
 if(namedAreaLayer(e)!=="landform")return null;
 // Do not infer a mountain from incidental mentions in a summary.
 if(/\b(?:mountains?|mountain range|range|ridge|spine)\s*$/i.test(e.name))return "mountain range";
 if(/\b(?:highlands?|uplifts?)\s*$/i.test(e.name))return "highlands";
 if(/\bhills\s*$/i.test(e.name))return "hills";
 if(/\bplateau\s*$/i.test(e.name))return "plateau";
 if(/\b(?:icefields?|glaciers?)\s*$/i.test(e.name))return "icefield";
 if(/\bcliffs\s*$/i.test(e.name))return "coastal cliffs";
 if(/\bvalleys?\s*$/i.test(e.name))return "valleys";
 return null;
}
function worldEntries(entries:readonly GeographicEntry[],edges:readonly LocationEdge[],named:NamedGeographyExport){
 const resolved=resolveGeographicRealms(entries,edges);
 return entries.filter(e=>publicCanonical(e)&&resolved.get(e.id)?.realmId===named.realmId&&resolved.get(e.id)?.ancestors.has(named.worldEntryId));
}
export function terrainTargets(entries:readonly GeographicEntry[],edges:readonly LocationEdge[],named:NamedGeographyExport){
 const areas=new Map(named.areas.map(a=>[a.entryId,a]));
 return worldEntries(entries,edges,named).flatMap(entry=>{
  const form=terrainForm(entry);if(!form)return [];
  const raw=prop(entry,"Terrain minimum elevation (m)"),m=Number(raw);
  const minimum=raw&&Number.isFinite(m)&&m>=0&&m<=9000?m:null;
  return [{entry,form,minimum,geometry:areas.get(entry.id)?.geometry??null}];
 }).sort((a,b)=>a.entry.name.localeCompare(b.entry.name)||a.entry.id.localeCompare(b.entry.id));
}
type TerrainTarget=ReturnType<typeof terrainTargets>[number];
/** Named landform envelopes guide where the image model proposes relief,
 * not the shape of a ridge, and not a command to fill every red pixel.
 * Avoid turning every valley, cliff or geological region into mountains. */
export function namedReliefContext(targets:readonly TerrainTarget[],limit=30){
 if(!targets.length)return "";
 const ready=targets.filter(t=>t.geometry),lines=ready.slice(0,limit).map(t=>{
  const b=bbox(t.geometry!),range=[b.x0,b.y0,b.x1,b.y1].map(v=>v.toFixed(4)).join(",");
  const kind=t.form==="mountain range"||t.form==="volcanic range"?"coherent mountain belts":t.form==="highlands"?"raised terrain; use narrow ridges only where appropriate":t.form==="icefield"?"high mountain setting, ice itself is not a red terrain mark":t.form==="plateau"?"plateau context; do not fill it as a mountain blob":t.form==="hills"?"gentle hills, not a major mountain belt":t.form==="valleys"?"valleys and gaps, not a mountain belt":"coastal cliffs, not an inland mountain belt";
  return t.entry.name.slice(0,100)+" ("+kind+") ["+range+"]"+(t.minimum!==null?"; authored minimum "+t.minimum+" m":"");
 });
 return "\nNAMED RELIEF CONTEXT — boxes are approximate envelopes in the inner 2:1 world map, NOT the padded canvas. Preserve accepted coastlines. Position narrow mountain marks within the relevant named mountain or highland areas. These independent regions can overlap; they are not exclusive mountain polygons. Do not paint the entire area red. Hills, valleys, cliffs and plateaus must not all become giant mountain walls. "+lines.join("; ")+(targets.length>ready.length?" Some named landforms lack reviewed outlines; do not invent their locations.":"")+(ready.length>limit?" Additional landforms require a subsequent review.":"");
}
const delta=(a:Pt,b:Pt)=>Math.hypot(a[0]-b[0],(a[1]-b[1])*.5);
const cross=(a:number,b:number,c:number,d:number)=>a*d-b*c;
function segmentIntersection(a:Pt,b:Pt,p:Pt,q:Pt):number|null{
 const dx=b[0]-a[0],dy=b[1]-a[1],ux=q[0]-p[0],uy=q[1]-p[1],vx=p[0]-a[0],vy=p[1]-a[1],den=cross(dx,dy,ux,uy);
 if(Math.abs(den)<1e-15){
  if(Math.abs(cross(vx,vy,dx,dy))>1e-13)return null;
  const d2=dx*dx+dy*dy;
  if(d2<1e-24)return null;
  const t0=(vx*dx+vy*dy)/d2,t1=((q[0]-a[0])*dx+(q[1]-a[1])*dy)/d2;
  const lo=Math.max(0,Math.min(t0,t1)),hi=Math.min(1,Math.max(t0,t1));
  return lo<=hi?lo:null;
 }
 const t=cross(vx,vy,ux,uy)/den,u=cross(vx,vy,dx,dy)/den;
 return t>=-1e-10&&t<=1+1e-10&&u>=-1e-10&&u<=1+1e-10?Math.max(0,Math.min(1,t)):null;
}
function segmentDistance(p:Pt,a:Pt,b:Pt){
 const x=b[0]-a[0],y=(b[1]-a[1])*.5,px=p[0]-a[0],py=(p[1]-a[1])*.5;
 const t=Math.max(0,Math.min(1,(px*x+py*y)/(x*x+y*y||1)));
 return Math.hypot(px-t*x,py-t*y);
}
function lineDistance(p:Pt,line:Pt[]){
 let best=Infinity;for(let i=1;i<line.length;i++)best=Math.min(best,segmentDistance(p,line[i-1],line[i]));return best;
}
const polygonDistance=(p:Pt,ring:Pt[])=>pointInPolygon(p,ring)?0:lineDistance(p,[...ring,ring[0]]);
/** Exact segment intersections including narrow lake polygons. Returns
 * ordered path offsets in segment units, not fabricated distances. */
function lineHitsArea(line:Pt[],ring:Pt[]){
 let first=Infinity,last=-Infinity;
 for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i],hits:number[]=[];
  if(pointInPolygon(a,ring))hits.push(0);if(pointInPolygon(b,ring))hits.push(1);
  for(let k=0;k<ring.length;k++){const t=segmentIntersection(a,b,ring[k],ring[(k+1)%ring.length]);if(t!==null)hits.push(t);}
  for(const t of hits){first=Math.min(first,i-1+t);last=Math.max(last,i-1+t);}
 }
 return Number.isFinite(first)?{first,last}:null;
}
function polygonOverlap(a:Pt[],b:Pt[]){
 try{return polygonClipping.intersection([[...a,a[0]]],[[...b,b[0]]]).length>0;}catch{return false;}
}
export function inspectNamedRelief(plan:WorldPlan,targets:readonly TerrainTarget[]):GeographyCheck[]{
 return targets.map(t=>{
  const id=t.entry.id,name=t.entry.name;
  if(!t.geometry)return {entryId:id,name,status:"unplaced",detail:"No reviewed outline for this "+t.form+"."};
  const g=t.geometry,peaks=plan.elevation.peaks.filter(p=>pointInPolygon([p.x,p.y],g)),ridges=plan.elevation.ridges.filter(r=>lineHitsArea(r.pts,g)),plateaus=plan.elevation.plateaus.filter(p=>polygonOverlap(p.pts,g));
  const high=Math.max(0,...peaks.map(p=>p.m),...ridges.map(p=>p.m),...plateaus.map(p=>p.m));
  const evidence=[peaks.length+" summit anchor(s)",ridges.length+" ridge(s)",plateaus.length+" plateau(s)"].join(", ");
  // Cliff faces, valley floors, snow and geological composition cannot be
  // confirmed merely from a global relief model.
  if(t.form==="coastal cliffs"||t.form==="valleys")return {entryId:id,name,status:"review",detail:evidence+". "+(t.form==="coastal cliffs"?"Cliff faces and coastal relief need local-scale review.":"Valley shape and access need local-scale review.")};
  if(t.form==="icefield")return {entryId:id,name,status:"review",detail:evidence+". "+(t.minimum!==null&&high<t.minimum?"No intersecting elevation anchor reaches the authored "+t.minimum+" m.":"Ice coverage and seasonal snow are not established by relief anchors alone.")};
  const sufficient=t.form==="mountain range"||t.form==="volcanic range"?ridges.length>0&&high>=plan.elevation.lowlandM+600:t.form==="plateau"?plateaus.length>0:high>=plan.elevation.lowlandM+(t.form==="hills"?100:350);
  if(t.minimum!==null&&high<t.minimum)return {entryId:id,name,status:"review",detail:evidence+". Intersecting anchors do not reach the authored "+t.minimum+" m minimum."};
  return {entryId:id,name,status:sufficient?"compatible":"review",detail:evidence+(high?"; highest intersecting anchor "+Math.round(high)+" m":"")+". "+(sufficient?"Relief evidence is compatible at world-map scale; range identity remains the reviewed named area.":"Insufficient matching relief anchors for this "+t.form+"; review the terrain layer.")}
 });
}
const refs=(e:GeographicEntry,key:string)=>prop(e,key).split(/[;\n]/).map(s=>s.trim()).filter(Boolean);
const tolerance=.003;
/** Resolve a deliberate ID/Atlas ID/exact-name reference within the
 * public canonical world only. Never turn a generic 'connects' link
 * into a directed drainage relationship. */
function resolveReference(value:string,entries:readonly GeographicEntry[]){
 const k=norm(value),byId=entries.filter(e=>norm(e.id)===k);
 if(byId.length===1)return byId[0];
 const ids=entries.filter(e=>prop(e,"Atlas ID")&&norm(prop(e,"Atlas ID"))===k);
 if(ids.length)return ids.length===1?ids[0]:null;
 const names=entries.filter(e=>norm(e.name)===k);return names.length===1?names[0]:null;
}
export function inspectNamedDrainage(plan:WorldPlan,named:NamedGeographyExport,water:NamedWater|undefined,entries:readonly GeographicEntry[],edges:readonly LocationEdge[]):GeographyCheck[]{
 const scoped=worldEntries(entries,edges,named),allRivers=scoped.filter(e=>waterFeatureKind(e)==="river");
 const byId=new Map(water?.items.map(i=>[i.entryId,i])??[]),areas=new Map(named.areas.map(a=>[a.entryId,a.geometry]));
 let valid=false;
 if(water?.approved){try{validateNamedWaterGeometry(water,named.realmId,plan);valid=true;}catch{/* Stale assignment cannot be used as physical evidence. */}}
 const mask=plannedLandMask({landmasses:plan.landmasses,lakes:[]},512,256);
 const assessment=assessRivers({version:1,sourceImagePath:"atlas-reviewed",rivers:plan.rivers,lakes:plan.lakes},plan.elevation,{mask,width:512,height:256},2,true);
 const waters=(e:GeographicEntry)=>{const i=byId.get(e.id);if(!valid||!i?.shapes.length||i.kind!==waterFeatureKind(e))return [];return i.shapes.flatMap(s=>{const f=(i.kind==="river"?plan.rivers:plan.lakes)[s.index];return f?[f.pts]:[];});};
 // Explicit river-to-river outlet cycles are a lore conflict, independent
 // of terrain. The existence of a cycle never justifies a generated repair.
 const directed=new Map<string,string[]>();
 for(const e of allRivers)directed.set(e.id,refs(e,"Hydrology outlet").flatMap(v=>{const t=resolveReference(v,scoped);return t&&waterFeatureKind(t)==="river"?[t.id]:[];}));
 const cycle=(id:string)=>{const seen=new Set<string>(),active=new Set<string>();function visit(k:string):boolean{if(active.has(k))return true;if(seen.has(k))return false;seen.add(k);active.add(k);for(const v of directed.get(k)??[])if(visit(v))return true;active.delete(k);return false;}return visit(id);};
 return allRivers.map(e=>{
  const base={entryId:e.id,name:e.name};
  if(!valid)return {...base,status:"unplaced" as const,detail:"Approve current named water identities before checking this river's physical connections."};
  const item=byId.get(e.id),line=waters(e)[0];if(!line||!item)return {...base,status:"unplaced" as const,detail:"No approved physical river identity."};
  const notes:string[]=[],issues:string[]=[],source=line[0],mouth=line.at(-1)!;
  const a=assessment[item.shapes[0].index];
  // Use the existing physical audit for uphill flow and directed loops;
  // do not treat its coarse nearest-neighbour outlet as a canon link.
  for(const warning of a?.warnings??[])issues.push(warning);
  if(cycle(e.id))issues.push("Authored downstream river links contain a cycle.");
  const sourceRefs=refs(e,"Hydrology source"),mouthRefs=refs(e,"Hydrology mouth area"),viaRefs=refs(e,"Hydrology via"),outletRefs=refs(e,"Hydrology outlet");
  const expectationCount=sourceRefs.length+mouthRefs.length+viaRefs.length+outletRefs.length;
  const resolve=(v:string)=>{const t=resolveReference(v,scoped);if(!t)issues.push("A declared water reference is missing or ambiguous ("+v.slice(0,80)+").");return t;};
  const areaCheck=(values:string[],point:Pt,label:string)=>{
   for(const v of values){const t=resolve(v);if(!t)continue;const ring=areas.get(t.id);
    if(!ring){issues.push(label+" area "+t.name+" lacks a reviewed outline.");continue;}
    if(polygonDistance(point,ring)<=tolerance)notes.push(label+": "+t.name+" is compatible.");else issues.push(label+" is not near the declared "+t.name+".");
   }
  };
  areaCheck(sourceRefs,source,"Source");areaCheck(mouthRefs,mouth,"Mouth");
  let lastVia=-1,endsInVia=false;
  for(const v of viaRefs){
   const t=resolve(v);if(!t)continue;
   if(waterFeatureKind(t)!=="lake"){issues.push("Via reference "+t.name+" is not a named lake.");continue;}
   const shapes=waters(t);
   if(!shapes.length){issues.push("Via lake "+t.name+" has no approved physical identity.");continue;}
   const hits=shapes.flatMap(r=>{const h=lineHitsArea(line,r);return h?[h]:[];}).sort((x,y)=>x.first-y.first);
   const hit=hits.find(h=>h.last>=lastVia-1e-9);
   if(!hit)issues.push("The river line does not reach "+t.name+" in the declared order.");
   else{lastVia=Math.max(lastVia,hit.first);endsInVia=shapes.some(r=>polygonDistance(mouth,r)<=tolerance);notes.push("Reaches "+t.name+(shapes.length>1?" (at least one group member)":"")+".");}
  }
  if(outletRefs.length!==1)issues.push(outletRefs.length?"Multiple declared outlets require a separate distributary review.":"No explicit downstream outlet recorded.");
  else{
   const t=resolve(outletRefs[0]);if(t){
    const kind=waterFeatureKind(t),shapes=waters(t);
    if(kind==="lake"||kind==="river"){
     if(!shapes.length)issues.push("Downstream "+t.name+" has no approved physical identity.");
     else{
      const near=kind==="lake"?shapes.some(r=>polygonDistance(mouth,r)<=tolerance):shapes.some(r=>lineDistance(mouth,r)<=tolerance);
      if(near)notes.push("Mouth reaches "+t.name+" within world-map tolerance.");
      else issues.push(endsInVia?"The line ends at a via lake; the onward connection to "+t.name+" is not shown.":"Mouth does not reach the declared downstream "+t.name+".");
     }
    }else if(namedRegionKind(t)==="marine"&&["region","kingdom","territory"].includes(t.type)){
     const ring=areas.get(t.id),land=plan.landmasses??[],shore=land.some(r=>lineDistance(mouth,[...r,r[0]])<=tolerance),onLand=land.some(r=>pointInPolygon(mouth,r));
     const inlandLake=plan.lakes.some(l=>pointInPolygon(mouth,l.pts));
     if(!ring)issues.push("Named sea "+t.name+" has no reviewed marine outline.");
     else if(!inlandLake&&(!onLand||shore)&&polygonDistance(mouth,ring)<=tolerance&&shore)notes.push("Mouth reaches the "+t.name+" coastal outline.");
     else issues.push(endsInVia?"The line ends at a via lake; onward flow to "+t.name+" is not shown.":"Connection to the declared "+t.name+" coastline is unconfirmed; ocean cores may omit near-shore water.");
    }else issues.push("Declared downstream reference "+t.name+" is not a supported water or marine area.");
   }
  }
  if(!expectationCount)issues.push("Add explicit Hydrology source, via and outlet references to check authored drainage.");
  return {...base,status:issues.length?"review" as const:"compatible" as const,detail:[...notes,...issues].join(" ").slice(0,1600)||"No additional physical connection evidence."};
 });
}
export function physicalConsistencyReport(plan:WorldPlan,named:NamedGeographyExport,water:NamedWater|undefined,entries:readonly GeographicEntry[],edges:readonly LocationEdge[]){
 const relief=inspectNamedRelief(plan,terrainTargets(entries,edges,named)),drainage=inspectNamedDrainage(plan,named,water,entries,edges);
 return {relief,drainage,total:relief.length+drainage.length,compatible:[...relief,...drainage].filter(r=>r.status==="compatible").length,review:[...relief,...drainage].filter(r=>r.status==="review").length,unplaced:[...relief,...drainage].filter(r=>r.status==="unplaced").length};
}
