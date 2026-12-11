import type {Pt} from "./geometry";
import {isCanonical} from "./canon-status";
export const validSparkPoint=(p:unknown):p is Pt=>Array.isArray(p)&&p.length===2&&p.every(v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1);
/** Automatic geography context uses canonical public lore in the current
 * realm plus explicitly project-wide entries. Unknown realm never widens scope. */
export function scopedAtlasLore<T extends {realm_id?:string|null;is_secret?:boolean;properties:unknown}>(rows:readonly T[],realm:string|null):T[]{
 return rows.filter(e=>!e.is_secret&&isCanonical(e.properties)&&(!e.realm_id||e.realm_id===realm));
}
/** A model may suggest bends between author waypoints, not silently remove
 * or reorder the waypoints. Require a near match in order and restore exact
 * coordinates. Reject invalid/truncated output instead of clamping it. */
export function validatedSparkRoute(candidate:unknown,waypoints:readonly Pt[],tolerance=.015):Pt[]|null{
 if(!Array.isArray(candidate)||candidate.length<2||candidate.length>60||!candidate.every(validSparkPoint)||waypoints.length<2||waypoints.length>40||!waypoints.every(validSparkPoint)||candidate.length<waypoints.length)return null;
 const points=candidate.map(p=>[...p] as Pt),near=(a:Pt,b:Pt)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 if(near(points[0],waypoints[0])>tolerance||near(points.at(-1)!,waypoints.at(-1)!)>tolerance)return null;
 let prior=0;
 for(let i=1;i<waypoints.length-1;i++){
  let best=-1,distance=Infinity;
  const end=points.length-(waypoints.length-i);
  for(let j=prior+1;j<=end;j++){const d=near(points[j],waypoints[i]);if(d<distance){distance=d;best=j;}}
  if(best<0||distance>tolerance)return null;
  points[best]=[...waypoints[i]];prior=best;
 }
 points[0]=[...waypoints[0]];points[points.length-1]=[...waypoints.at(-1)!];return points;
}
export const MAP_REFERENCE_LIMIT=3_400_000;
export const MAP_REQUEST_LIMIT=4_000_000;
/** Estimate multipart bytes conservatively before transmission; no image is
 * generated or paid for if the input cannot fit the serverless request. */
export function mapRequestFits(form:FormData){
 let bytes=1024;form.forEach((value,key)=>{bytes+=512+new TextEncoder().encode(key).length+(typeof value==="string"?new TextEncoder().encode(value).length:value.size);});
 return bytes<=MAP_REQUEST_LIMIT;
}
