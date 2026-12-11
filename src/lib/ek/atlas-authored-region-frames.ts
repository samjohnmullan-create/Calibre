import {bbox,type Pt} from "./geometry";
import {polygonArea} from "./landmass";
import {clipBiomeProposalToDryLand} from "./map-biome-clipping";
import {regionBoundaryWithin,regionPayloadBytes} from "./atlas-region-vectors";
import {eligibleNamedTarget,namedAreaLayer,namedParentRings,validateNamedLore,type NamedCatalog} from "./atlas-named-geography";
import {MAX_NAMED_AREAS,MAX_NAMED_AREA_VERTICES,namedGeographySchema,type NamedGeography,type NamedRegion} from "./atlas-named-geography-schema";
import type {ApprovedCoastlines} from "./approved-coastlines";
export type AuthoredFrame={width:number;height:number};
type Range=[number,number,number,number];
const num=(s:string)=>Number(s.replace(/,/g,""));
/** Never infer a coordinate frame from the largest region coordinate. */
export function readAuthoredFrame(body:string):AuthoredFrame|null{
 const frames=[...body.matchAll(/\bFrame:\s*[^.\n]{0,200}?([\d,]+(?:\.\d+)?)\s*km\s+west\s*[-–—]\s*east\s+by\s+([\d,]+(?:\.\d+)?)\s*km\s+north\s*[-–—]\s*south\b([^]*?)(?=\n\n|\bFrame:|$)/gi)].filter(m=>/\borigin\s+at\s+the\s+north[-– ]west\s+corner\b/i.test(m[3])&&/\bX\s+east\s*,\s*Y\s+south\b/i.test(m[3])).map(m=>({width:num(m[1]),height:num(m[2])}));
 if(new Set(frames.map(f=>JSON.stringify(f))).size!==1)return null;
 const f=frames[0];return Number.isFinite(f.width)&&Number.isFinite(f.height)&&f.width>0&&f.height>0?f:null;
}
/** Use current body coordinates, not obsolete summary coordinates. */
export function readAuthoredExtent(body:string,frame:AuthoredFrame):{range:Range|null;issue:string|null}{
 // The atlas reconciliation stores a labelled current locator. Other
 // mentions in prose may be neighbouring features or superseded ranges.
 const current=[...body.matchAll(/^Current local anchor:\s*([^\n]+)$/gim)];
 if(current.length>1&&new Set(current.map(m=>m[1].trim())).size!==1)return {range:null,issue:"Conflicting current local anchors."};
 const text=current.length?current[0][1]:body;
 if(current.length&&/\d\s*\+/.test(text))return {range:null,issue:"The current local anchor extends beyond the parent frame; use the image overlay for this feature."};
 const ranges=[...text.matchAll(/\bX\s*([\d,]+(?:\.\d+)?)\s*[-–—]\s*([\d,]+(?:\.\d+)?)\s+Y\s*([\d,]+(?:\.\d+)?)\s*[-–—]\s*([\d,]+(?:\.\d+)?)/gi)].map(m=>m.slice(1,5).map(num) as Range);
 if(!ranges.length)return {range:null,issue:null};
 if(new Set(ranges.map(r=>JSON.stringify(r))).size!==1)return {range:null,issue:"Conflicting authored coordinate ranges in the current region description."};
 const [x0,x1,y0,y1]=ranges[0];
 if(!(x0>=0&&x0<x1&&x1<=frame.width&&y0>=0&&y0<y1&&y1<=frame.height))return {range:null,issue:"Authored coordinates fall outside the explicit parent coordinate frame."};
 return {range:ranges[0],issue:null};
}
function crossSection(ring:Pt[],y:number){
 const crossings:number[]=[];
 for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];if((a[1]>y)!==(b[1]>y))crossings.push(a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]));}
 crossings.sort((a,b)=>a-b);
 const intervals:[number,number][]=[];
 for(let i=0;i+1<crossings.length;i+=2)if(crossings[i+1]-crossings[i]>1e-10)intervals.push([crossings[i],crossings[i+1]]);
 return intervals;
}
function relativeX(intervals:[number,number][],fraction:number):number|null{
 if(!intervals.length)return null;
 let remaining=intervals.reduce((n,[a,b])=>n+b-a,0)*fraction;
 for(const [a,b] of intervals){if(remaining<=b-a+1e-10)return Math.min(b,a+Math.max(0,remaining));remaining-=b-a;}
 return intervals[intervals.length-1][1];
}
/** A point uses exactly the same authored frame transform as the region
 * envelopes, so the two placement systems do not disagree at coastlines. */
export function fitAuthoredPoint(frame:AuthoredFrame,x:number,y:number,ring:Pt[]):Pt|null{
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>frame.width||y<0||y>frame.height)return null;
 const b=bbox(ring),h=b.y1-b.y0;if(h<=0)return null;
 const v=b.y0+h*Math.max(1e-7,Math.min(1-1e-7,y/frame.height));
 const u=relativeX(crossSection(ring,v),Math.max(1e-7,Math.min(1-1e-7,x/frame.width)));
 return u===null?null:[u,v];
}
/** All local extents share one latitude-relative land-width transform.
 * The coastline stays unchanged; this is a draft fit, not a survey. */
export function fitAuthoredExtent(frame:AuthoredFrame,range:Range,ring:Pt[]){
 const b=bbox(ring),h=b.y1-b.y0,w=b.x1-b.x0;
 if(w<=0||h<=0)return null;
 const [x0,x1,y0,y1]=range,left:Pt[]=[],right:Pt[]=[];
 for(let k=0;k<=24;k++){
  const f=(y0+(y1-y0)*k/24)/frame.height,y=Math.max(b.y0+h*1e-7,Math.min(b.y1-h*1e-7,b.y0+h*f));
  const spans=crossSection(ring,y),a=relativeX(spans,x0/frame.width),z=relativeX(spans,x1/frame.width);
  if(a!==null&&z!==null&&z-a>1e-10){left.push([a,y]);right.push([z,y]);}
 }
 if(left.length>=2){
  const warp=[...left,...right.reverse()],warped=clipBiomeProposalToDryLand(warp,[ring]);
  if(warped&&polygonArea(warped)>=Math.max(1e-6,polygonArea(warp)*.15)&&regionBoundaryWithin(warped,ring))return {geometry:warped,method:"land-width fit" as const,fit:Math.min(1,polygonArea(warped)/polygonArea(warp))};
 }
 const a=b.x0+w*x0/frame.width,c=b.x0+w*x1/frame.width,n=b.y0+h*y0/frame.height,s=b.y0+h*y1/frame.height;
 const direct:Pt[]=[[a,n],[c,n],[c,s],[a,s]];
 const clipped=clipBiomeProposalToDryLand(direct,[ring]);
 if(clipped&&polygonArea(clipped)>=Math.max(1e-6,polygonArea(direct)*.35)&&regionBoundaryWithin(clipped,ring))return {geometry:clipped,method:"direct frame fit" as const,fit:Math.min(1,polygonArea(clipped)/polygonArea(direct))};
 return null;
}
export function proposeAuthoredRegions(g:NamedGeography,catalog:NamedCatalog,coast:ApprovedCoastlines,bodies:ReadonlyMap<string,string>,maxBytes:number){
 validateNamedLore(g,catalog,coast);
 if(!g.continentsApproved||g.approved)throw Error("Approve continent identities and open the named region review first.");
 const areas=[...g.areas],issues=new Map(g.issues.map(i=>[i.entryId,i.reason])),frames=new Map<string,AuthoredFrame|null>();
 let recovered=0,recognized=0;
 for(const target of catalog.regions){
  const id=target.entry.id,parent=target.parentEntryId;
  if(areas.some(a=>a.entryId===id)||target.kind==="marine"||!parent||!eligibleNamedTarget(g,target,coast))continue;
  const layer=namedAreaLayer(target.entry);
  // A compatible authored envelope can seed independent terrain, water,
  // coastal and subsurface review layers. Political borders and transport
  // corridors still require their own review, not an inferred rectangle.
  if(!["region","unclassified","landform","coast","hydrology","subsurface","frontier"].includes(layer))continue;
  if(!frames.has(parent))frames.set(parent,readAuthoredFrame(bodies.get(parent)??""));
  const frame=frames.get(parent),rings=namedParentRings(g,parent,coast);
  if(!frame||rings.length!==1)continue;
  const {range,issue}=readAuthoredExtent(bodies.get(id)??"",frame);
  if(issue){issues.set(id,issue);continue;}if(!range)continue;
  recognized++;
  const placed=fitAuthoredExtent(frame,range,rings[0]);
  if(!placed){issues.set(id,"Authored coordinate extent does not fit a coherent outline on the current silhouette. Review its geography separately.");continue;}
  const [x0,x1,y0,y1]=range;
  const area:NamedRegion={entryId:id,parentEntryId:parent,kind:target.kind,layer,name:target.entry.name.slice(0,120),geometry:placed.geometry,note:("Authored body-text extent X"+x0+"–"+x1+" Y"+y0+"–"+y1+" in "+frame.width+" × "+frame.height+" km frame. "+placed.method+" to the accepted coastline; largest valid connected piece ("+Math.round(placed.fit*100)+"% of fitted area). Approximate boundary for review, not an exact survey.").slice(0,320)};
  const next=[...areas,area];
  if(next.length>MAX_NAMED_AREAS||next.reduce((n,a)=>n+a.geometry.length,0)>MAX_NAMED_AREA_VERTICES||regionPayloadBytes(next)>maxBytes){issues.set(id,"Named geography geometry budget reached; review smaller outlines.");continue;}
  areas.push(area);issues.delete(id);recovered++;
 }
 const next=namedGeographySchema.parse({...g,areas,issues:[...issues].map(([entryId,reason])=>({entryId,reason})).slice(0,MAX_NAMED_AREAS),approved:false});
 validateNamedLore(next,catalog,coast);
 return {next,recovered,recognized};
}
