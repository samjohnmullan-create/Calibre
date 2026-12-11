import type {WorldPlan} from "./world-plan";
import type {NamedGeographyExport} from "./atlas-named-geography-schema";
import type {SiteEntry} from "./atlas-named-sites";
import {resolveGeographicRealms,publicCanonical,type LocationEdge} from "./geographic-realm";
import {bbox,pointInPolygon,type Pt} from "./geometry";
import {regionBoundaryWithin} from "./atlas-region-vectors";
import {readAuthoredFrame,readAuthoredExtent,fitAuthoredPoint,fitAuthoredExtent} from "./atlas-authored-region-frames";
import {polygonArea} from "./landmass";
import polygonClipping from "polygon-clipping";
export type WaterKind="lake"|"river";
export type WaterTarget={entry:SiteEntry;kind:WaterKind;continentId:string|null;rings:Pt[][];parents:Pt[][];anchor:Pt|null;extent:Pt[]|null;radius:number;aliases:string[];basis:string;issue:string|null};
export type WaterCandidate={index:number;name:string;score:number;reason:string;geometry:Pt[]};
export type WaterMatch={entryId:string;name:string;kind:WaterKind;basis:string;index:number|null;geometryKey:string|null;reason:string;candidates:WaterCandidate[]};
const prop=(e:SiteEntry,k:string)=>String((Array.isArray(e.properties)?e.properties:[]).find(p=>p&&typeof p.key==="string"&&p.key.trim().toLowerCase()===k.toLowerCase())?.value??"").trim();
const norm=(s:string)=>s.trim().toLowerCase().replace(/\s+/g," ");
const hash=(v:unknown)=>{const s=JSON.stringify(v);let a=0x811c9dc5,b=0x9e3779b9;for(let i=0;i<s.length;i++){a=Math.imul(a^s.charCodeAt(i),0x01000193);b=Math.imul(b^s.charCodeAt(i),0x85ebca6b);}return (a>>>0).toString(16).padStart(8,"0")+(b>>>0).toString(16).padStart(8,"0");};
export const waterGeometryKey=(kind:WaterKind,geometry:Pt[])=>hash([kind,geometry]);
export function waterFeatureKind(e:SiteEntry):WaterKind|null{
 if(e.type!=="landmark")return null;
 const kind=norm(prop(e,"Feature type"));
 return kind==="lake"||kind==="lakes"||kind==="lake group"?"lake":kind==="river"||kind==="watercourse"?"river":null;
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
  let issue:string|null=null,anchor:Pt|null=null,extent:Pt[]|null=null,radius=0;
  if(!r||r.realmId!==named.realmId||!r.ancestors.has(named.worldEntryId)||!continentId)issue="No unique permanent same-world parent continent.";
  else if(!rings.length)issue="Parent continent has no reviewed outline.";
  else if(kind==="lake"&&(/\b(lakes|lake group|lake system)\b/i.test(prop(e,"Feature type"))||/\bThe [^.:\n]{0,80} Lakes\b/i.test(e.summary??"")))issue="Named lake group needs a reviewed multipart water assignment; one lake is not the entire group.";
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
  const basis=hash([e.id,e.name,e.summary,e.properties,e.start_year,e.end_year,locator.text,ancestors.map(a=>a.id),rings,parents,anchor,extent,issue]);
  targets.push({entry:e,kind,continentId,rings,parents,anchor,extent,radius,aliases,basis,issue});
 }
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
   if(geometry.length<2||!inside(geometry[0],t.rings)||!geometry.slice(0,-1).every(p=>inside(p,t.rings)))return [];
   // A downstream mouth may enter coastal water once, but never a
   // different continent. Generated stream order is source -> mouth.
   const otherLand=(plan.landmasses??[]).filter(r=>!t.rings.some(s=>JSON.stringify(s)===JSON.stringify(r)));
   if(samples(geometry).some(p=>inside(p,otherLand)))return [];
  }
  const exact=t.aliases.includes(norm(shape.name));
  const regionFit=t.parents.length?(t.kind==="lake"?Math.min(...t.parents.map(p=>overlap(geometry,p))):Math.min(...t.parents.map(p=>{const ps=samples(geometry);return ps.filter(q=>pointInPolygon(q,p)).length/Math.max(1,ps.length);})):0;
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
  const strong=!!best&&best.score>=.78&&(!next||best.score-next.score>=.12);
  return {entryId:t.entry.id,name:t.entry.name,kind:t.kind,basis:t.basis,index:strong?best.index:null,geometryKey:strong?waterGeometryKey(t.kind,best.geometry):null,reason:t.issue??(strong?best.reason:candidates.length?"Ambiguous or weak geographic match; choose a candidate.":"No compatible accepted water shape; review hydrology."),candidates};
 });
 // Never give two lore identities to a single physical feature merely
 // because both are its nearest candidate. Leave both for review.
 const counts=new Map<string,number>();
 for(const r of rows)if(r.index!==null){const key=r.kind+":"+r.index;counts.set(key,(counts.get(key)??0)+1);}
 return rows.map(r=>r.index!==null&&(counts.get(r.kind+":"+r.index)??0)>1?{...r,index:null,geometryKey:null,reason:"Several named waters claim this physical feature. Review identity; no automatic assignment."}:r);
}
