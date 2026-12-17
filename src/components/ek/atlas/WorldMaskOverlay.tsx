import {useId} from "react";
import {useViewport} from "./MapViewport";
import {worldMaskType,worldMaskSurface,maskSurfaceAnchor,worldMaskDisplayGroups,type WorldMaskCoast,type WorldMask,type WorldMaskGroup} from "@/lib/ek/atlas-world-masks";
import {bbox} from "@/lib/ek/geometry";
export function WorldMaskOverlay({masks,coast,active,selected,all=true}:{masks:WorldMask[];coast:WorldMaskCoast|null;active?:WorldMaskGroup;selected?:string|null;all?:boolean}){
 const {W,H,k}=useViewport(),prefix=useId().replace(/:/g,""),step=8/Math.max(k,.001);
 const types=[...new Set(masks.map(m=>m.meta.type))];
 const ring=(pts:NonNullable<WorldMaskCoast["landmasses"]>[number])=>pts.map(p=>p[0]*W+","+p[1]*H).join(" ");
 return <g pointerEvents="none">
  <defs>
   <clipPath id={prefix+"clip"}><rect width={W} height={H}/></clipPath>
   {coast&&<><mask id={prefix+"land"} maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}><rect width={W} height={H} fill="black"/>{(coast.landmasses??[]).map((r,i)=><polygon key={i} points={ring(r)} fill="white"/>)}{coast.lakes.map((l,i)=><polygon key={i} points={ring(l.pts)} fill="black"/>)}{coast.rivers?.filter(r=>r.width).map((r,i)=><polyline key={i} points={ring(r.pts)} fill="none" stroke="black" strokeWidth={r.width!*H} strokeLinecap="round" strokeLinejoin="round"/>)}</mask><mask id={prefix+"ocean"} maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}><rect width={W} height={H} fill="white"/>{(coast.landmasses??[]).map((r,i)=><polygon key={i} points={ring(r)} fill="black"/>)}</mask></>}
   {types.map(id=>{const c=worldMaskType(id)![3];return <pattern key={id} id={prefix+id} patternUnits="userSpaceOnUse" width={step} height={step} patternTransform="rotate(45)"><rect width={step} height={step} fill={c}/><path d={"M0 0V"+step} stroke="white" strokeOpacity=".46" strokeWidth={1.5/Math.max(k,.001)}/></pattern>})}
  </defs>
  <g clipPath={"url(#"+prefix+"clip)"}>
   {worldMaskDisplayGroups(masks,active,all).map(({group,masks:categoryMasks})=><g key={group} data-mask-category={group} opacity={active?(group===active ? .78 : .48):.7}>{categoryMasks.map(m=>{
    const type=worldMaskType(m.meta.type)!,fill="url(#"+prefix+m.meta.type+")",path=m.geometry.map(p=>p[0]*W+","+p[1]*H).join(" ");
    const emphasis=m.id===selected;
    const surface=worldMaskSurface(m.meta.type);if(surface!=="both"&&!coast)return null;
    const c=maskSurfaceAnchor(m,W,H,coast),b=bbox(m.geometry),width=m.meta.width*Math.min(W,H);
    const visibleLabel=Math.max((b.x1-b.x0)*W,(b.y1-b.y0)*H,width)*k>=24||emphasis;
    return <g key={m.id} mask={surface==="both"?undefined:"url(#"+prefix+surface+")"}>
      {m.meta.mode==="area"?<polygon points={path} fill={fill} stroke={emphasis?"white":type[3]} strokeWidth={emphasis?2:1.1} vectorEffect="non-scaling-stroke"/>
       :<polyline points={path} fill="none" stroke={fill} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"/>}
      {visibleLabel&&c&&<text x={c[0]*W} y={c[1]*H} fontSize={11/Math.max(k,.001)} textAnchor="middle" dominantBaseline="central" fontWeight="bold" fill="white" stroke="#111827" strokeWidth={3/Math.max(k,.001)} style={{paintOrder:"stroke"}}>{m.name}</text>}
    </g>;
   })}</g>)}
  </g>
 </g>
}
