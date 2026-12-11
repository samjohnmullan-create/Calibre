import type {Pt} from "./geometry";
import {greatCircleAngle} from "./globe-survey";
type Line={geometry:Pt[];style?:unknown};
type Marker={entryId:string;point:Pt};
type ExplicitStyle={named_route_version?:unknown;route_stop_ids?:unknown;route_stop_indices?:unknown;route?:unknown};
const styleOf=(line:Line)=>(line.style&&typeof line.style==="object"?line.style:{}) as ExplicitStyle;
export const hasNamedRouteMetadata=(line:Line)=>{const s=styleOf(line);return s.named_route_version!==undefined||s.route_stop_ids!==undefined||s.route_stop_indices!==undefined;};
/** Validate imported explicit stop identities and indices against current
 * mapped markers and road-owned links. Do not trust old metadata after a
 * marker/line has been moved, or fall back to proximity-only guesses. */
export function explicitNamedRouteStops(line:Line,connectedIds:readonly string[],markers:readonly Marker[]){
 const s=styleOf(line),ids=s.route_stop_ids,indices=s.route_stop_indices;
 if(s.named_route_version!==1||!Array.isArray(ids)||!Array.isArray(indices)||ids.length<2||ids.length>24||ids.length!==indices.length||ids.some(x=>typeof x!=="string")||new Set(ids).size!==ids.length||indices.some((n,i)=>!Number.isInteger(n)||n<0||n>=line.geometry.length||i>0&&n<=indices[i-1])||indices[0]!==0||indices.at(-1)!==line.geometry.length-1)return null;
 const linked=new Set(connectedIds);if(linked.size!==ids.length||ids.some(id=>!linked.has(id)))return null;
 const water=s.route==="shipping";
 const stops=ids.map((id,i)=>({entryId:id as string,index:indices[i] as number}));
 for(const stop of stops){
  const matching=markers.filter(m=>m.entryId===stop.entryId),p=line.geometry[stop.index];
  if(matching.length!==1||!p||Math.hypot(p[0]-matching[0].point[0],p[1]-matching[0].point[1])>(water ? .012 : 1e-6))return null;
 }
 return stops;
}
export function sphericalNamedRouteKm(points:Pt[],spanKm:number|null,aspect:number){
 if(!spanKm||!Number.isFinite(spanKm)||spanKm<=0||Math.abs(aspect-.5)>.01||points.length<2)return null;
 return points.slice(1).reduce((n,p,i)=>n+greatCircleAngle(points[i],p)*spanKm/(2*Math.PI),0);
}
