import type {WorldPlan} from "./world-plan";
import {bbox,pointInPolygon,type Pt} from "./geometry";
import {resolveGeographicRealms,publicCanonical,type GeographicEntry,type LocationEdge} from "./geographic-realm";
import {namedRegionKind} from "./atlas-named-geography";
import type {NamedGeographyExport} from "./atlas-named-geography-schema";
import {fitAuthoredPoint,fitAuthoredExtent,readAuthoredFrame,readAuthoredExtent} from "./atlas-authored-region-frames";
import {physicalGrid,plannedLandMask} from "./world-geography";
import {cellPoint,pointCell,slopePercent} from "./geography-planning";
import {visualCoastDistances} from "./atlas-environment-style";
import {MAX_NAMED_SITES,namedSitesSchema,type NamedSites,type NamedSite} from "./atlas-named-sites-schema";

export type SiteEntry=GeographicEntry&{start_year?:number|null;end_year?:number|null};
export type SiteTarget={basis:string;entry:SiteEntry;continentId:string|null;environment:NamedSite["environment"];rings:Pt[][];areas:Pt[][];anchor:Pt|null;anchorRadius:number;port:boolean;freshwater:boolean;issue:string|null};
const property=(e:GeographicEntry,key:string)=>String((Array.isArray(e.properties)?e.properties:[]).find(p=>p&&typeof p.key==="string"&&p.key.trim().toLowerCase()===key.toLowerCase())?.value??"");
const areaTypes=new Set(["region","kingdom","territory"]);
/** Stable change detector, not an authentication token. It includes the
 * source text and actual accepted parent geometry, so a rename, move,
 * new anchor or changed parent cannot silently retain a stale proposal. */
function fingerprint(value:unknown){
 const s=JSON.stringify(value);let a=0x811c9dc5,b=0x9e3779b9;
 for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,0x01000193);b=Math.imul(b^c,0x85ebca6b);}
 return (a>>>0).toString(16).padStart(8,"0")+(b>>>0).toString(16).padStart(8,"0");
}
const evidence=(e:SiteEntry,body:string)=>[e.id,e.name,e.type,e.realm_id,e.summary??"",e.start_year??null,e.end_year??null,(Array.isArray(e.properties)?e.properties:[]).filter(p=>p&&typeof p.key==="string"&&!/^(token|cover|artwork|image)/i.test(p.key)).map(p=>[p.key,p.value]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))||String(a[1]).localeCompare(String(b[1]))),body];

const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const distance=(a:Pt,b:Pt)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function localAnchor(e:GeographicEntry,body:string){
 const explicit=property(e,"Local anchor");
 // Only labelled anchor text is admissible; unrelated nearby coordinates
 // in a description cannot supply a settlement location.
 const lines=explicit?[explicit]:[...body.matchAll(/\bAnchor:\s*([^\n]{1,180})/gi)].map(m=>m[1]);
 const values=lines.flatMap(l=>[...l.matchAll(/\bX\s*([\d,]+(?:\.\d+)?)\s+Y\s*([\d,]+(?:\.\d+)?)/gi)].map(m=>[Number(m[1].replace(/,/g,"")),Number(m[2].replace(/,/g,""))] as Pt));
 const unique=new Map(values.map(p=>[p.join(","),p]));
 return {present:!!explicit||values.length>0,point:unique.size===1?[...unique.values()][0]:null};
}
function currentExtentText(body:string){
 const current=[...body.matchAll(/^Current map canon v1\.1 \(supersedes any earlier coordinate ranges\):\s*([^\n]+)/gim)];
 return current.length===1?current[0][1]:body;
}
/** Build the full world-scoped catalogue using permanent containment.
 * Every eligible record gets a row, including absent or conflicting parents.
 * A hydrological feature needs an actual matching river/lake, not a marker
 * chosen merely because the feature's name contains "river" or "lake". */
export function namedSiteTargets(entries:readonly SiteEntry[],edges:readonly LocationEdge[],named:NamedGeographyExport,bodies:ReadonlyMap<string,string>){
 const byId=new Map(entries.filter(publicCanonical).map(e=>[e.id,e])),resolved=resolveGeographicRealms(entries,edges),areasById=new Map(named.areas.map(a=>[a.entryId,a]));
 const output:SiteTarget[]=[];
 for(const e of byId.values()){
  if(e.type!=="settlement"&&e.type!=="landmark")continue;
  const r=resolved.get(e.id);
  if(e.realm_id!==named.realmId&&r?.realmId!==named.realmId)continue;
  const anc=[...(r?.ancestors??[])].filter(id=>id!==e.id).map(id=>byId.get(id)).filter((v):v is SiteEntry=>!!v).sort((a,b)=>a.id.localeCompare(b.id));
  const continents=anc.filter(a=>a.type==="continent"),continentId=continents.length===1?continents[0].id:null;
  const rings=named.continents.filter(c=>c.entryId===continentId).map(c=>c.geometry);
  const relatedAreas=anc.filter(a=>areaTypes.has(a.type)),environment:NamedSite["environment"]=relatedAreas.some(a=>namedRegionKind(a)==="subsurface")?"subsurface":"surface";
  const areas:Pt[][]=[];
  const body=bodies.get(e.id)??"",feature=property(e,"Feature type");
  const hint=[e.name,e.summary??"",property(e,"Location guidance"),property(e,"Settlement type"),property(e,"Water source")].join(" ");
  const riverPort=/\briver[- ](?:port|crossing|ferry)\b|\bfreshwater ferry\b/i.test(hint);
  const port=environment==="surface"&&!riverPort&&/\b(?:sea[- ]?port|harbour|harbor|coastal port|reef port|saltport|fishing village|coastal harbour|coastal cliff-crevice)\b/i.test(hint);
  const freshwater=environment==="surface"&&(riverPort||/\b(?:river crossing|lake ferry|riverbank|riverside|river bend)\b/i.test(hint));
  let issue:string|null=null,anchor:Pt|null=null,anchorRadius=0;
  const basis=fingerprint([evidence(e,body),anc.map(a=>[evidence(a,bodies.get(a.id)??""),areasById.get(a.id)?.geometry??null]),rings,r?.status]);
  const base={basis,entry:e,continentId,environment,rings,areas,anchor,anchorRadius,port,freshwater,issue};
  const finish=(reason:string)=>output.push({...base,issue:reason.slice(0,240)});
  if(!r||r.realmId!==named.realmId||r.status==="conflict"||r.status==="ambiguous"||continents.length!==1){finish("No unique same-world parent continent. Review permanent located_within links.");continue;}
  if(!rings.length){finish("Parent continent has no approved outline.");continue;}
  if(!anc.some(a=>a.id===named.worldEntryId)){finish("No permanent containment path to this world.");continue;}
  if(/\b(?:exact (?:gate |site |location )?coordinates? (?:and routes? )?(?:remain |are )?undisclosed|do not (?:map|pin)|not a (?:single )?map (?:pin|point))\b/i.test(body+" "+property(e,"Map scope"))){finish("Exact position intentionally undisclosed or not a single map site.");continue;}
  if(e.type==="landmark"&&/^(river|lake|lakes|lake group|lake system|natural feature|watercourse|mountain|mountain range)$/i.test(feature.trim())){finish("Link this named physical feature to reviewed terrain or hydrology, not an arbitrary site pin.");continue;}
  if(relatedAreas.some(a=>namedRegionKind(a)==="marine")){finish("Marine site needs a dedicated water placement review.");continue;}
  if(anc.some(a=>a.type==="settlement"||a.type==="landmark")){finish("Nested local site needs a reviewed parent settlement or local map.");continue;}
  const missing=relatedAreas.filter(a=>!areasById.has(a.id));
  if(missing.length){finish("Unplaced parent area: "+missing.map(a=>a.name).join(", ")+".");continue;}
  for(const a of relatedAreas)areas.push(areasById.get(a.id)!.geometry);
  const frame=readAuthoredFrame(bodies.get(continentId!)??"");
  // Forest/biome ancestors can have explicit local envelopes even when
  // they are not part of the named political/region polygon catalogue.
  const biomes=anc.filter(a=>a.type==="biome");
  let missingBiome:string|null=null;
  for(const b of biomes){
   if(!frame||rings.length!==1){missingBiome=b.name;break;}
   const extent=readAuthoredExtent(currentExtentText(bodies.get(b.id)??""),frame);
   const fitted=extent.range?fitAuthoredExtent(frame,extent.range,rings[0]):null;
   if(!fitted){missingBiome=b.name;break;}areas.push(fitted.geometry);
  }
  if(missingBiome){finish("No compatible reviewed or authored extent for parent biome "+missingBiome+".");continue;}
  const local=localAnchor(e,body);
  if(local.present){
   if(!local.point||!frame||rings.length!==1){finish("Authored location has an ambiguous or missing parent coordinate frame.");continue;}
   anchor=fitAuthoredPoint(frame,local.point[0],local.point[1],rings[0]);
   if(!anchor){finish("Authored point cannot fit the approved continent frame.");continue;}
   const bounds=bbox(rings[0]);anchorRadius=Math.max(.006,Math.hypot(bounds.x1-bounds.x0,bounds.y1-bounds.y0)*.13);
  }
  output.push({...base,anchor,anchorRadius,issue:null});
 }
 if(output.length>MAX_NAMED_SITES)throw Error("This world has "+output.length+" named sites. The current review capacity is "+MAX_NAMED_SITES+"; no records were silently omitted.");
 return output.sort((a,b)=>Number(!!b.anchor)-Number(!!a.anchor)||a.entry.name.localeCompare(b.entry.name)||a.entry.id.localeCompare(b.entry.id));
}
export function pointFitsNamedSite(t:SiteTarget,p:Pt,plan:Pick<WorldPlan,"landmasses"|"lakes">){
 return !t.issue&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&t.rings.some(r=>pointInPolygon(p,r))&&t.areas.every(r=>pointInPolygon(p,r))&&!!plan.landmasses?.some(r=>pointInPolygon(p,r))&&!plan.lakes.some(l=>pointInPolygon(p,l.pts));
}
const itemBase=(t:SiteTarget)=>({basis:t.basis,entryId:t.entry.id,name:t.entry.name.slice(0,120),type:t.entry.type as NamedSite["type"],continentId:t.continentId,environment:t.environment,from:t.entry.start_year??null,to:t.entry.end_year??null});
const unresolved=(t:SiteTarget,reason:string):NamedSite=>({...itemBase(t),point:null,method:"unresolved",reason:reason.slice(0,240)});
/** Review every site in one free pass, with bounded high-resolution masks
 * and a coarse physical climate/elevation grid. No coordinates are written
 * into lore and no new geographic identities or physical terrain are made. */
export function proposeNamedSites(plan:WorldPlan,named:NamedGeographyExport,targets:readonly SiteTarget[],previous?:NamedSites){
 const w=512,h=256,n=w*h,dry=plannedLandMask(plan,w,h),land=plannedLandMask({...plan,lakes:[]},w,h);
 const coast=visualCoastDistances(land,w,h,0),water=plannedLandMask({landmasses:plan.lakes.map(l=>l.pts),lakes:[]},w,h);
 const pixel=(p:Pt)=>Math.min(h-1,Math.floor(p[1]*h))*w+Math.min(w-1,Math.floor(p[0]*w));
 for(const river of plan.rivers)for(let i=1;i<river.pts.length;i++){
  const a=river.pts[i-1],b=river.pts[i],steps=Math.max(1,Math.ceil(Math.max(Math.abs(a[0]-b[0])*w,Math.abs(a[1]-b[1])*h)*2));
  for(let k=0;k<=steps;k++)water[pixel([a[0]+(b[0]-a[0])*k/steps,a[1]+(b[1]-a[1])*k/steps])]=1;
 }
 const freshwater=visualCoastDistances(water,w,h,1),g=physicalGrid(plan,2,true,192),slope=new Float32Array(g.land.length);
 for(let i=0;i<g.land.length;i++)if(g.land[i])slope[i]=slopePercent(g,i);
 const maskCache=new Map<Pt[]|Pt[][],Uint8Array>();
 const mask=(rings:Pt[][],key:Pt[]|Pt[][])=>{let m=maskCache.get(key);if(!m){m=plannedLandMask({landmasses:rings,lakes:[]},w,h);maskCache.set(key,m);}return m;};
 const score=new Float32Array(n);
 for(let i=0;i<n;i++)if(dry[i]){
  const p:Pt=[(i%w+.5)/w,(Math.floor(i/w)+.5)/h],j=pointCell(g,p);
  const comfort=g.land[j]?clamp(1-Math.abs(g.temperature[j]-17)/35):.5,moist=g.land[j]?clamp(1-Math.abs(g.rain[j]-850)/1600):.5;
  const relief=g.land[j]?clamp(1-g.heightM[j]/4000):.5,flat=g.land[j]?clamp(1-slope[j]/14):.5;
  const fresh=freshwater[i]>=0?clamp(1-freshwater[i]/12):0;
  score[i]=.27*flat+.20*comfort+.15*moist+.13*relief+.25*fresh;
 }
 const occupied={surface:new Set<number>(),subsurface:new Set<number>()},out:NamedSite[]=[],oldById=new Map(previous?.items.map(i=>[i.entryId,i])??[]);
 // Preserve all unchanged, valid placements (including approved ones),
 // not just manual points. A newly added place must never shuffle its neighbours.
 const kept=new Map<string,NamedSite>();
 for(const t of targets){
  const old=oldById.get(t.entry.id);
  if(!old)continue;
  if(old.basis===t.basis&&(!old.point||pointFitsNamedSite(t,old.point,plan))){
   kept.set(t.entry.id,{...old,...itemBase(t)});if(old.point)occupied[t.environment].add(pixel(old.point));
  }else if(old.method==="manual"){
   // Do not move an author's explicit pin because of a lore edit.
   if(old.point&&old.continentId===t.continentId&&old.environment===t.environment&&pointFitsNamedSite(t,old.point,plan)){
    kept.set(t.entry.id,{...itemBase(t),point:old.point,method:"manual",reason:"Lore changed; retained the still-compatible manual point for review."});occupied[t.environment].add(pixel(old.point));
   }else kept.set(t.entry.id,unresolved(t,"Previous manual point no longer fits changed lore. Review rather than automatically moving it."));
  }else if(old.point&&old.continentId===t.continentId&&old.environment===t.environment&&pointFitsNamedSite(t,old.point,plan)){
   const i=pixel(old.point);
   if((!t.anchor||distance(old.point,t.anchor)<=t.anchorRadius)&&(!t.port||coast[i]>=1&&coast[i]<=3)&&(!t.freshwater||freshwater[i]>=0&&freshwater[i]<=5)){
    kept.set(t.entry.id,{...old,...itemBase(t),reason:"Lore changed; retained the geographically compatible position for review."});occupied[t.environment].add(i);
   }
  }
 }
 const continentMasks=new Map<string,Uint8Array>();
 for(const t of targets){
  if(kept.has(t.entry.id)){out.push(kept.get(t.entry.id)!);continue;}
  if(t.issue||!t.continentId){out.push(unresolved(t,t.issue??"Missing parent continent."));continue;}
  let cm=continentMasks.get(t.continentId);if(!cm){cm=mask(t.rings,t.rings);continentMasks.set(t.continentId,cm);}
  const restrictions=t.areas.map(a=>mask([a],a)),used=occupied[t.environment];
  let best=-1,bestScore=-Infinity;
  for(let i=0;i<n;i++){
   if(!dry[i]||!cm[i]||used.has(i)||restrictions.some(m=>!m[i]))continue;
   if(t.port&&(coast[i]<1||coast[i]>3)||t.freshwater&&(freshwater[i]<0||freshwater[i]>5))continue;
   const p:Pt=[(i%w+.5)/w,(Math.floor(i/w)+.5)/h];
   const offset=t.anchor?distance(p,t.anchor):0;if(t.anchor&&offset>t.anchorRadius)continue;
   let crowded=0;
   const x=i%w,y=Math.floor(i/w);
   for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)if((dx||dy)&&y+dy>=0&&y+dy<h&&used.has((y+dy)*w+(x+dx+w)%w))crowded+=.035;
   // Preserve the authored neighbourhood first, then prefer physically
   // plausible sites. Unknown positions are suggestions, never survey data.
   const rank=(t.environment==="subsurface"?.5:score[i])-(t.anchor?2.4*offset/t.anchorRadius:0)-crowded;
   if(rank>bestScore&&pointFitsNamedSite(t,p,plan)){best=i;bestScore=rank;}
  }
  if(best<0){out.push(unresolved(t,t.anchor?"No compatible dry candidate near the authored anchor within all reviewed parents.":t.port?"No suitable sea-coast site within the reviewed parent areas.":t.freshwater?"No mapped fresh-water candidate within the reviewed parent areas.":"No compatible dry site within all reviewed parent areas; refine the region or place manually."));continue;}
  used.add(best);const p:Pt=[(best%w+.5)/w,(Math.floor(best/w)+.5)/h];
  const note=t.environment==="subsurface"?"Approximate underground projection; tunnel access and depth unverified.":t.port?"Coastal candidate near accepted ocean shoreline; harbour depth unverified.":freshwater[best]>=0&&freshwater[best]<=5?"Near mapped river or lake; water access unverified.":"Fresh-water access unverified.";
  out.push({...itemBase(t),point:p,method:t.anchor?"authored":"terrain",reason:(t.anchor?"Fitted continent-local anchor; reviewed parent areas retained. ":"Terrain candidate inside reviewed parent areas. ")+note});
 }
 return namedSitesSchema.parse({realmId:named.realmId,items:out,approved:false});
}
export function validateNamedSiteGeometry(sites:NamedSites,named:Pick<NamedGeographyExport,"realmId"|"continents">,plan:Pick<WorldPlan,"landmasses"|"lakes">){
 if(sites.realmId!==named.realmId)throw Error("Named sites belong to another world.");
 for(const s of sites.items)if(s.point){
  if(!named.continents.some(c=>c.entryId===s.continentId&&pointInPolygon(s.point!,c.geometry))||!plan.landmasses?.some(r=>pointInPolygon(s.point!,r))||plan.lakes.some(l=>pointInPolygon(s.point!,l.pts)))throw Error("A named site lies outside its accepted continent or on water.");
 }
 return sites;
}
/** Read live lore again on approval and import, so old proposals cannot
 * survive changed containment, canon, privacy or chronology unnoticed. */
export function validateNamedSiteLore(sites:NamedSites,named:NamedGeographyExport,plan:WorldPlan,targets:readonly SiteTarget[]){
 validateNamedSiteGeometry(sites,named,plan);
 const expected=new Map(targets.map(t=>[t.entry.id,t]));
 if(expected.size!==sites.items.length)throw Error("The named site catalogue changed. Rebuild the site review.");
 for(const s of sites.items){
  const t=expected.get(s.entryId);if(!t||s.basis!==t.basis||s.name!==t.entry.name.slice(0,120)||s.type!==t.entry.type||s.continentId!==t.continentId||s.environment!==t.environment||s.from!==(t.entry.start_year??null)||s.to!==(t.entry.end_year??null))throw Error("A site's identity, location, visibility or chronology changed. Rebuild the site review.");
  if(s.point&&!pointFitsNamedSite(t,s.point,plan))throw Error(s.name+" no longer fits all reviewed geographic parents. Rebuild or adjust its location.");
 }
 return sites;
}
/** Diff the live catalogue even when the saved draft is already approved.
 * Deleted, hidden and foreign sites are reported by count, not by revealing
 * names or content that is no longer visible to this reader. */
export function namedSiteChanges(sites:NamedSites|undefined,targets:readonly SiteTarget[],plan:Pick<WorldPlan,"landmasses"|"lakes">){
 const old=new Map(sites?.items.map(s=>[s.entryId,s])??[]),live=new Set(targets.map(t=>t.entry.id));
 const added=targets.filter(t=>!old.has(t.entry.id)).map(t=>({entryId:t.entry.id,name:t.entry.name}));
 const changed=targets.filter(t=>{const s=old.get(t.entry.id);return !!s&&(s.basis!==t.basis||!!s.point&&!pointFitsNamedSite(t,s.point,plan));}).map(t=>({entryId:t.entry.id,name:t.entry.name}));
 return {total:targets.length,added,changed,removed:[...old.keys()].filter(id=>!live.has(id)).length};
}
export function reviseNamedSite(sites:NamedSites,targets:readonly SiteTarget[],plan:WorldPlan,entryId:string,p:Pt|null){
 if(sites.approved)throw Error("Reopen the site review before changing positions.");
 const target=targets.find(t=>t.entry.id===entryId),old=sites.items.find(s=>s.entryId===entryId);
 if(!target||!old)throw Error("The site is unavailable.");
 if(p&&!pointFitsNamedSite(target,p,plan))throw Error(target.issue??"Choose a dry location inside all of the site's reviewed geographic parents.");
 return namedSitesSchema.parse({...sites,items:sites.items.map(s=>s.entryId===entryId?p?{...itemBase(target),point:p,method:"manual",reason:"Author-reviewed manual position inside the accepted parent areas."}:unresolved(target,"Deferred by the author; no pin will be imported."):s)});
}

/** Existing optional manually linked markers may represent another era,
 * but two overlapping placements of the same named site must not be
 * silently imported as duplicate pins. */
export function assertNoDuplicateSiteBindings(sites:NamedSites|undefined,bindings:import("./atlas-lore-binding-schema").LorePlacementSet|undefined){
 if(!sites?.approved||!bindings)return;
 for(const site of sites.items){
  if(!site.point)continue;
  if(bindings.items.some(b=>b.entryId===site.entryId&&["settlement","resource"].includes(b.kind)&&(site.from??-Infinity)<=(b.to??Infinity)&&(b.from??-Infinity)<=(site.to??Infinity)))throw Error(site.name+" already has an overlapping optional lore marker. Defer the named site or remove the duplicate optional binding before import.");
 }
}
