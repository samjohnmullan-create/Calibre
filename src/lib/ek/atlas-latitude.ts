import {childLatitudes,type Latitudes} from "./climate";
import type {Affine} from "./geometry";
export type LatitudeMap={id:string;project_id:string;parent_map_id:string|null;image_path:string|null;scale:string;transform:unknown;name:string};
export type InheritedLatitude={latitudes:Latitudes;source:string;assumed:boolean;levels:number};
function transform(m:LatitudeMap):Affine|null{return Array.isArray(m.transform)&&m.transform.length===6&&m.transform.every(v=>typeof v==="number"&&Number.isFinite(v))?m.transform as Affine:null;}
/** Read nearest accepted ancestor climate, then project through every north-up transform.
 * A missing, rotated or out-of-bounds transform is not a known latitude. */
export async function ancestorLatitude(map:LatitudeMap,maps:readonly LatitudeMap[],read:(m:LatitudeMap)=>Promise<Latitudes|null>):Promise<InheritedLatitude|null>{
 const byId=new Map(maps.filter(m=>m.project_id===map.project_id).map(m=>[m.id,m])),seen=new Set([map.id]),chain:Affine[]=[];
 let current=map;
 while(current.parent_map_id&&chain.length<20){const t=transform(current),parent=byId.get(current.parent_map_id);if(!t||!parent||seen.has(parent.id)||Math.abs(t[3])>.000001||t[4]<=0||t[5]<-.000001||t[5]+t[4]>1.000001)return null;
  chain.push(t);seen.add(parent.id);current=parent;
  const saved=await read(parent),assumed=!saved&&parent.scale==="world"&&!parent.parent_map_id;
  if(saved||assumed){let lat=saved??{version:1 as const,north:90,south:-90};for(const a of chain.slice().reverse()){const next=childLatitudes(lat,a);if(!next)return null;lat=next;}return {latitudes:lat,source:parent.name,assumed,levels:chain.length};}
 }
 return null;
}
