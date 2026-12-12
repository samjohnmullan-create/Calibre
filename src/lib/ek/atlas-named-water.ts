import type {WorldPlan} from "./world-plan";
import type {NamedGeographyExport} from "./atlas-named-geography-schema";
import type {SiteEntry} from "./atlas-named-sites";
import {resolveGeographicRealms,publicCanonical,type LocationEdge} from "./geographic-realm";
import {bbox,pointInPolygon,type Pt} from "./geometry";
import {regionBoundaryWithin} from "./atlas-region-vectors";
import {readAuthoredFrame,readAuthoredExtent,fitAuthoredPoint,fitAuthoredExtent} from "./atlas-authored-region-frames";
import {polygonArea} from "./landmass";
import polygonClipping from "polygon-clipping";
import {MAX_NAMED_WATERS,namedWaterSchema,type NamedWater,type NamedWaterItem,type WaterKind} from "./atlas-named-water-schema";
export type {WaterKind} from "./atlas-named-water-schema";
export type WaterTarget={entry:SiteEntry;kind:WaterKind;multipart:boolean;continentId:string|null;rings:Pt[][];parents:Pt[][];anchor:Pt|null;extent:Pt[]|null;radius:number;aliases:string[];basis:string;issue:string|null};
export type WaterCandidate={index:number;name:string;score:number;reason:string;geometry:Pt[]};
export type WaterMatch={entryId:string;name:string;kind:WaterKind;basis:string;index:number|null;geometryKey:string|null;reason:string;candidates:WaterCandidate[]};
const prop=(e:SiteEntry,k:string)=>String((Array.isArray(e.properties)?e.properties:[]).find(p=>p&&typeof p.key==="string"&&p.key.trim().toLowerCase()===k.toLowerCase())?.value??"").trim();
const norm=(s:string)=>s.trim().toLowerCase().replace(/\s+/g," ");
const hash=(v:unknown)=>{const s=JSON.stringify(v);let a=0x811c9dc5,b=0x9e3779b9;for(let i=0;i<s.length;i++){a=Math.imul(a^s.charCodeAt(i),0x01000193);b=Math.imul(b^s.charCodeAt(i),0x85ebca6b);}return (a>>>0).toString(16).padStart(8,"0")+(b>>>0).toString(16).padStart(8,"0");};
export const waterGeometryKey=(kind:WaterKind,geometry:Pt[])=>hash([kind,geometry]);
export function waterFeatureKind(e:SiteEntry):WaterKind|null{
 if(e.type!=="landmark")return null;
 const kind=norm(prop(e,"Feature type"));
 return kind==="lake"||kind==="lakes"||kind==="lake group"||kind==="lake system"?"lake":kind==="river"||kind==="watercourse"?"river":null;
}
const unique=(a:string[])=>[...new Set(a.filter(Boolean))];
const pointDistance=(a:Pt,b:Pt)=>Math.hypot(a[0]-b[0],(a[1]-b[1])*.5);
function currentLocator(body:string){
 // Prefer the current, explicitly labelled locator over old prose. If
 // several current locators disagree, the author's review is required.
 const lines=[...body.matchAll(/^(?:Current local anchor|Current map canon v[\d.]+ \(supersedes any earlier coordinate ranges\)):\s*([^\n]+)$/gim)].map(m=>m[1].trim());
 const distinct=unique(lines);
 return {text:distinct[0]??body,issue:distinct.length>1?"Conflicting current local locators.":null};
}
export function namedWaterTargets(entries:readonly SiteEntry[],edges:readonly LocationEdge[],named:NamedGeographyExport,bodies:ReadonlyMap<string,string>){
 const byId=new Map(entries.filter(publicCanonical).map(e=>[e.id,e])),resolved=resolveGeographicRealms(entries,edges),areas=new Map(named.areas.map(a=>[a.entryId,a]));
 const targets:WaterTarget[]=[];
 for(const e of byId.values()){
  const kind=waterFeatureKind(e);if(!kind)continue;
  const r=resolved.get(e.id);if(e.realm_id!==named.realmId&&r?.realmId!==named.realmId)continue;
  const ancestors=[...(r?.ancestors??[])].filter(id=>id!==e.id).map(id=>byId.get(id)).filter((v):v is SiteEntry=>!!v).sort((a,b)=>a.id.localeCompare(b.id));
  const continents=ancestors.filter(a=>a.type==="continent"),continentId=continents.length===1?continents[0].id:null;
  const rings=named.continents.filter(c=>c.entryId===continentId).map(c=>c.geometry);
  const parentEntries=ancestors.filter(a=>["region","kingdom","territory"].includes(a.type));
  const parents=parentEntries.flatMap(a=>areas.has(a.id)?[areas.get(a.id)!.geometry]:[]);
  const body=bodies.get(e.id)??"",locator=currentLocator(body),frame=continentId?readAuthoredFrame(bodies.get(continentId)??""):null;
  const aliases=unique([e.name,prop(e,"Welsh name"),...prop(e,"Aliases").split(/[;\n]/).map(s=>s.trim())]).map(norm);
  const multipart=kind==="lake"&&(/\b(lakes|lake group|lake system)\b/i.test(prop(e,"Feature type"))||/\bThe [^.:\n]{0,80} Lakes\b/i.test(e.summary??"")||/\bLakes\s*$/i.test(e.name));
  let issue:string|null=null,anchor:Pt|null=null,extent:Pt[]|null=null,radius=0;
  if(!r||r.realmId!==named.realmId||!r.ancestors.has(named.worldEntryId)||!continentId)issue="No unique permanent same-world parent continent.";
  else if(!rings.length)issue="Parent continent has no reviewed outline.";
  else if(parentEntries.some(p=>!areas.has(p.id)))issue="A parent geographic area is missing its reviewed outline.";
  else if(locator.issue)issue=locator.issue;
  else if(frame&&rings.length===1){
   const b=bbox(rings[0]);radius=Math.max(.005,Math.hypot(b.x1-b.x0,(b.y1-b.y0)*.5)*.12);
   if(kind==="lake"){
    const range=readAuthoredExtent(locator.text,frame);
    if(range.issue)issue=range.issue;
    else if(range.range){const fit=fitAuthoredExtent(frame,range.range,rings[0]);if(!fit)issue="Authored lake extent cannot fit the approved continent.";else extent=fit.geometry;}
   }else{
    const matches=[...locator.text.matchAll(/\bSource\s+X\s*([\d,]+(?:\.\d+)?)\s+Y\s*([\d,]+(?:\.\d+)?)/gi)].map(m=>[Number(m[1].replace(/,/g,"")),Number(m[2].replace(/,/g,""))] as Pt);
    const positions=new Map(matches.map(p=>[p.join(","),p]));
    if(positions.size>1)issue="Conflicting river source coordinates.";
    else if(positions.size===1){const [p]=positions.values();anchor=fitAuthoredPoint(frame,p[0],p[1],rings[0]);if(!anchor)issue="Authored river source cannot fit the approved continent.";}
   }
  }else if(/\b(?:Source\s+X|X\s*\d[\d,]*\s*[-–—]\s*\d)/i.test(locator.text))issue="Authored water coordinates require one compatible local continent frame.";
  const basis=hash([e.id,e.name,e.summary,e.properties,e.start_year,e.end_year,locator.text,ancestors.map(a=>a.id),rings,parents,anchor,extent,multipart,issue]);
  targets.push({entry:e,kind,multipart,continentId,rings,parents,anchor,extent,radius,aliases,basis,issue});
 }
 if(targets.length>MAX_NAMED_WATERS)throw Error("The world exceeds "+MAX_NAMED_WATERS+" named water records. No eligible record was silently omitted.");
 return targets.sort((a,b)=>a.kind.localeCompare(b.kind)||a.entry.name.localeCompare(b.entry.name)||a.entry.id.localeCompare(b.entry.id));
}
function overlap(a:Pt[],b:Pt[]){
 try{
  const polys=polygonClipping.intersection([[...a,a[0]]],[[...b,b[0]]]);
  const amount=polys.reduce((s,p)=>s+polygonArea(p[0])-p.slice(1).reduce((n,h)=>n+polygonArea(h),0),0);
  return Math.max(0,Math.min(1,amount/Math.max(1e-12,polygonArea(a))));
 }catch{return 0;}
}
function samples(line:Pt[]){
 const out:Pt[]=[];
 for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i],n=Math.max(1,Math.min(128,Math.ceil(pointDistance(a,b)*512)));
  for(let k=0;k<n;k++)out.push([a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n]);
 }
 return out;
}
const inside=(p:Pt,rings:Pt[][])=>rings.some(r=>pointInPolygon(p,r));
/** Exact boundary-crossing intervals, so a line with inland vertices
 * cannot secretly cross a narrow strait between them. Only the final
 * outlet segment may leave its own mainland, once, near the shore. */
function riverInsideCoast(geometry:Pt[],parents:Pt[][],land:Pt[][]){
 if(geometry.length<2||!inside(geometry[0],parents)||geometry.some(p=>p.some(v=>!Number.isFinite(v)||v<0||v>1)))return false;
 const others=land.filter(r=>!parents.some(s=>JSON.stringify(s)===JSON.stringify(r)));
 const cross=(a:number,b:number,c:number,d:number)=>a*d-b*c;
 for(let i=1;i<geometry.length;i++){
  const a=geometry[i-1],b=geometry[i],dx=b[0]-a[0],dy=b[1]-a[1],d2=dx*dx+dy*dy,ts=[0,1];
  if(Math.abs(dx)>.5)return false;
  if(d2<1e-24)continue;
  for(const ring of [...parents,...others]){
   const box=bbox(ring);
   if(Math.max(a[0],b[0])<box.x0||Math.min(a[0],b[0])>box.x1||Math.max(a[1],b[1])<box.y0||Math.min(a[1],b[1])>box.y1)continue;
   for(let j=0;j<ring.length;j++){
    const p=ring[j],q=ring[(j+1)%ring.length],ux=q[0]-p[0],uy=q[1]-p[1],vx=p[0]-a[0],vy=p[1]-a[1],den=cross(dx,dy,ux,uy);
    if(Math.abs(den)>1e-15){const t=cross(vx,vy,ux,uy)/den,v=cross(vx,vy,dx,dy)/den;if(t>0&&t<1&&v>=-1e-10&&v<=1+1e-10)ts.push(t);}
    else if(Math.abs(cross(vx,vy,dx,dy))<1e-14)for(const k of [p,q]){const t=((k[0]-a[0])*dx+(k[1]-a[1])*dy)/d2;if(t>0&&t<1)ts.push(t);}
   }
  }
  ts.sort((a,b)=>a-b);let left=false,outside=0;
  for(let k=1;k<ts.length;k++){
   const width=ts[k]-ts[k-1];if(width<=1e-10)continue;
   const t=(ts[k]+ts[k-1])/2,p:Pt=[a[0]+dx*t,a[1]+dy*t];
   if(inside(p,others))return false;
   if(inside(p,parents)){if(left)return false;}
   else{if(i!==geometry.length-1)return false;left=true;outside+=width*pointDistance(a,b);}
  }
  if(outside>.015)return false;
 }
 return !inside(geometry.at(-1)!,others);
}

/** Review identities only: a candidate retains the exact accepted
 * water shape, never an invented river, relocated lake or survey claim.
 * A strong authored locator or an exact existing name is required for
 * automatic proposals; a weak region-only match remains a choice. */
export function waterCandidates(t:WaterTarget,plan:WorldPlan):WaterCandidate[]{
 if(t.issue||!t.rings.length)return [];
 const shapes=t.kind==="lake"?plan.lakes:plan.rivers;
 return shapes.flatMap((shape,index):WaterCandidate[]=>{
  const geometry=shape.pts;
  if(t.kind==="lake"){
   if(!t.rings.some(r=>regionBoundaryWithin(geometry,r)))return [];
  }else{
   // Generated stream order is source -> mouth. A river may pass
   // through accepted lakes, but not across a strait or foreign mainland.
   if(!riverInsideCoast(geometry,t.rings,plan.landmasses??[]))return [];
  }
  const exact=t.aliases.includes(norm(shape.name));
  const riverSamples=t.kind==="river"?samples(geometry):[];
  const parentCoverage=t.parents.map(p=>t.kind==="lake"?overlap(geometry,p):riverSamples.filter(q=>pointInPolygon(q,p)).length/Math.max(1,riverSamples.length));
  const regionFit=parentCoverage.length?Math.min(...parentCoverage):0;
  const authoredFit=t.kind==="lake"&&t.extent?overlap(geometry,t.extent):t.kind==="river"&&t.anchor?Math.max(0,1-pointDistance(geometry[0],t.anchor)/t.radius):null;
  if(t.kind==="lake"&&t.parents.length&&regionFit<.25)return [];
  if(t.kind==="river"&&t.parents.length&&regionFit===0&&!(authoredFit!==null&&authoredFit>=.65))return [];
  // A name cannot overrule an explicit conflicting authored locator.
  if(authoredFit!==null&&authoredFit<.3)return [];
  if(!exact&&authoredFit===null&&regionFit<.25)return [];
  const score=exact ? .99 : authoredFit!==null ? .55+.35*authoredFit+.10*regionFit : .30+.25*regionFit;
  return [{index,name:shape.name,score,reason:exact?"Exact existing name and compatible geography.":authoredFit!==null?"Fits the current continent-local "+(t.kind==="lake"?"extent":"source")+"; geographic identity still requires review.":"Compatible parent area only; choose a feature explicitly.",geometry}];
 }).sort((a,b)=>b.score-a.score||a.index-b.index);
}
export function proposeNamedWater(plan:WorldPlan,targets:readonly WaterTarget[]):WaterMatch[]{
 const rows=targets.map(t=>{
  const candidates=waterCandidates(t,plan),best=candidates[0],next=candidates[1];
  const strong=!t.multipart&&!!best&&best.score>=.78&&(!next||best.score-next.score>=.12);
  return {entryId:t.entry.id,name:t.entry.name,kind:t.kind,basis:t.basis,index:strong?best.index:null,geometryKey:strong?waterGeometryKey(t.kind,best.geometry):null,reason:t.issue??(t.multipart?"Lake group requires explicit review of at least two compatible lake shapes.":strong?best.reason:candidates.length?"Ambiguous or weak geographic match; choose a candidate.":"No compatible accepted water shape; review hydrology."),candidates};
 });
 // Never give two lore identities to a single physical feature merely
 // because both are its nearest candidate. Leave both for review.
 const counts=new Map<string,number>();
 for(const r of rows)if(r.index!==null){const key=r.kind+":"+r.index;counts.set(key,(counts.get(key)??0)+1);}
 return rows.map(r=>r.index!==null&&(counts.get(r.kind+":"+r.index)??0)>1?{...r,index:null,geometryKey:null,reason:"Several named waters claim this physical feature. Review identity; no automatic assignment."}:r);
}

const physicalShapes=(plan:Pick<WorldPlan,"rivers"|"lakes">,kind:WaterKind)=>kind==="lake"?plan.lakes:plan.rivers;
function itemFor(t:WaterTarget,shapes:NamedWaterItem["shapes"],method:NamedWaterItem["method"],reason:string):NamedWaterItem{
 return {entryId:t.entry.id,name:t.entry.name.slice(0,120),kind:t.kind,basis:t.basis,multipart:t.multipart,shapes,method,reason:reason.slice(0,320),from:t.entry.start_year??null,to:t.entry.end_year??null};
}
function matchesTarget(i:NamedWaterItem,t:WaterTarget,plan:WorldPlan){
 if(i.kind!==t.kind||i.multipart!==t.multipart||i.name!==t.entry.name.slice(0,120)||i.from!==(t.entry.start_year??null)||i.to!==(t.entry.end_year??null))return false;
 if(!i.shapes.length)return true;
 const candidates=waterCandidates(t,plan);
 return i.shapes.every(s=>candidates.some(c=>c.index===s.index&&waterGeometryKey(t.kind,c.geometry)===s.key));
}
export function validateNamedWaterGeometry(water:NamedWater,realmId:string,plan:Pick<WorldPlan,"rivers"|"lakes">){
 const parsed=namedWaterSchema.parse(water);
 if(parsed.realmId!==realmId)throw Error("Named waters belong to another world.");
 for(const i of parsed.items)for(const shape of i.shapes){
  const actual=physicalShapes(plan,i.kind)[shape.index];
  if(!actual||waterGeometryKey(i.kind,actual.pts)!==shape.key)throw Error("An approved physical water shape changed. Review named waters again.");
 }
 return parsed;
}
/** Preserve previously reviewed assignments by geometry key even if an
 * array was reordered. Newly discovered identities cannot steal a shape
 * from an unchanged, already reviewed identity. */
export function refreshNamedWater(plan:WorldPlan,realmId:string,targets:readonly WaterTarget[],previous?:NamedWater){
 const old=new Map(previous?.items.map(i=>[i.entryId,i])??[]),kept=new Map<string,NamedWaterItem>(),claimed=new Set<string>();
 const candidates=proposeNamedWater(plan,targets),byId=new Map(candidates.map(i=>[i.entryId,i]));
 const claim=(i:NamedWaterItem)=>{kept.set(i.entryId,i);for(const s of i.shapes)claimed.add(i.kind+":"+s.index);};
 for(const t of targets){
  const i=old.get(t.entry.id);if(!i||i.kind!==t.kind||i.multipart!==t.multipart)continue;
  if(i.method==="deferred"&&i.basis===t.basis){claim(itemFor(t,[],"deferred",i.reason));continue;}
  if(!i.shapes.length)continue;
  const cs=byId.get(t.entry.id)!.candidates,remapped=i.shapes.map(s=>{const possible=cs.filter(c=>waterGeometryKey(t.kind,c.geometry)===s.key);return possible.length===1?{index:possible[0].index,key:s.key}:null;});
  if(remapped.every((s):s is NonNullable<typeof s>=>!!s)&&!remapped.some(s=>claimed.has(t.kind+":"+s.index))){
   claim(itemFor(t,remapped,i.method,i.basis===t.basis?i.reason:"Retained compatible reviewed water shapes after a lore change. Review their identity again."));
  }else if(i.method==="manual"||previous?.approved)claim(itemFor(t,[],"unresolved","The previously reviewed identity no longer fits the current lore or physical geography. Choose a new assignment explicitly."));
 }
 for(const t of targets){
  if(kept.has(t.entry.id))continue;
  const r=byId.get(t.entry.id)!;
  if(r.index!==null&&r.geometryKey&&!claimed.has(t.kind+":"+r.index)){
   claim(itemFor(t,[{index:r.index,key:r.geometryKey}],"proposed",r.reason));
  }else claim(itemFor(t,[],"unresolved",r.index!==null?"This physical shape already belongs to another reviewed identity.":r.reason));
 }
 return namedWaterSchema.parse({realmId,approved:false,items:targets.map(t=>kept.get(t.entry.id)!)});
}
export function namedWaterChanges(water:NamedWater|undefined,targets:readonly WaterTarget[],plan:WorldPlan){
 const saved=new Map(water?.items.map(i=>[i.entryId,i])??[]),live=new Set(targets.map(t=>t.entry.id));
 return {total:targets.length,added:targets.filter(t=>!saved.has(t.entry.id)).map(t=>({entryId:t.entry.id,name:t.entry.name})),changed:targets.filter(t=>{const i=saved.get(t.entry.id);return !!i&&(i.basis!==t.basis||!matchesTarget(i,t,plan));}).map(t=>({entryId:t.entry.id,name:t.entry.name})),removed:[...saved.keys()].filter(id=>!live.has(id)).length};
}
export function validateNamedWaterLore(water:NamedWater,realmId:string,plan:WorldPlan,targets:readonly WaterTarget[]){
 validateNamedWaterGeometry(water,realmId,plan);
 const byId=new Map(targets.map(t=>[t.entry.id,t]));
 if(water.items.length!==byId.size)throw Error("The named water catalogue changed. Refresh the review.");
 for(const i of water.items){
  const t=byId.get(i.entryId);
  if(!t||i.basis!==t.basis||!matchesTarget(i,t,plan))throw Error("Named water lore or geography changed. Refresh the review.");
 }
 return water;
}
export function reviseNamedWater(water:NamedWater,targets:readonly WaterTarget[],plan:WorldPlan,entryId:string,indices:number[]){
 if(water.approved)throw Error("Reopen named water review before editing.");
 const t=targets.find(t=>t.entry.id===entryId),i=water.items.find(i=>i.entryId===entryId);
 if(!t||!i)throw Error("This named water is unavailable.");
 if(!indices.length)return namedWaterSchema.parse({...water,items:water.items.map(i=>i.entryId===entryId?itemFor(t,[],"deferred","Deferred by the author; no physical water identity will be imported."):i)});
 if(t.multipart?indices.length<2:indices.length!==1)throw Error(t.multipart?"Choose at least two compatible lake shapes for a lake group.":"Choose one compatible physical water shape.");
 const cs=waterCandidates(t,plan);
 const shapes=indices.map(index=>{const c=cs.find(c=>c.index===index);if(!c)throw Error("This feature is outside the compatible geographic candidates.");return {index,key:waterGeometryKey(t.kind,c.geometry)};});
 if(water.items.some(i=>i.entryId!==entryId&&i.kind===t.kind&&i.shapes.some(s=>indices.includes(s.index))))throw Error("A selected physical water shape already has another identity. Defer that assignment first.");
 return namedWaterSchema.parse({...water,items:water.items.map(i=>i.entryId===entryId?itemFor(t,shapes,"manual",t.multipart?"Author-reviewed multipart lake group; exact accepted water shapes retained.":"Author-reviewed named water identity; exact accepted geometry retained."):i)});
}
/** Names are applied only to a copy of the imported plan, after approval.
 * Physical geometry, elevations, drainage and coordinates remain identical. */
export function applyReviewedWaterNames(plan:WorldPlan,water:NamedWater){
 if(!water.approved)throw Error("Approve named water identities before naming physical features.");
 validateNamedWaterGeometry(water,water.realmId,plan);
 const names=new Map(water.items.flatMap(i=>i.shapes.map(s=>[i.kind+":"+s.index,i.name.slice(0,60)] as const)));
 return {...plan,lakes:plan.lakes.map((l,index)=>({...l,name:names.get("lake:"+index)??l.name})),rivers:plan.rivers.map((r,index)=>({...r,name:names.get("river:"+index)??r.name}))};
}
export function assertNoDuplicateWaterBindings(water:NamedWater|undefined,sites:import("./atlas-named-sites-schema").NamedSites|undefined,bindings:import("./atlas-lore-binding-schema").LorePlacementSet|undefined){
 if(!water?.approved)return;
 for(const i of water.items.filter(i=>i.shapes.length)){
  if(sites?.approved&&sites.items.some(s=>s.entryId===i.entryId&&s.point)||bindings?.items.some(b=>b.entryId===i.entryId&&(b.from??-Infinity)<=(i.to??Infinity)&&(i.from??-Infinity)<=(b.to??Infinity)))throw Error("A reviewed water already has an optional lore placement. Remove the duplicate marker or defer its named water assignment.");
 }
}
/** Feed the image model explicit fitted lake envelopes, not just an
 * arbitrary truncated list of geography summaries. These are requested
 * locations, not accepted new lakes. */
export function namedLakeTerrainContext(targets:readonly WaterTarget[],limit=20){
 const lakes=targets.filter(t=>t.kind==="lake"),eligible=lakes.filter(t=>!t.issue&&!!t.rings.length);
 if(!lakes.length)return "";
 const lines=eligible.slice(0,limit).map(t=>{
  const ring=t.extent??t.parents[0]??t.rings[0],b=bbox(ring);
  return t.entry.name.slice(0,100)+(t.multipart?" (group of separate enclosed lakes)":"")+": "+(t.extent?"authored lake envelope":t.parents.length?"parent area, not lake extent":"parent continent, not lake extent")+" ["+[b.x0,b.y0,b.x1,b.y1].map(n=>n.toFixed(4)).join(",")+"]"+(t.entry.summary?" — "+t.entry.summary.slice(0,120):"");
 });
 return "\nNAMED LAKE PLACEMENT — coordinates are normalized [west,north,east,south] in the inner 2:1 map, NOT padded 3:2 canvas. Honour these current lore targets where feasible. Draw separate enclosed blue lake marks in their compatible inland areas; no labels, no new land, no merging a lake group into a single lake, no invented water outside permanent land. Preserve accepted retained terrain. These envelopes guide proposals and are not survey boundaries. "+lines.join("; ")+(eligible.length>limit?" Additional named lake records exceed this image pass's placement context; leave them for subsequent review.":"")+(lakes.length>eligible.length?" Some lake locators are unresolved; do not guess their identity.":"");
}
