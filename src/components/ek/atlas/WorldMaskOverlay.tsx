import {useId} from "react";
import {useViewport} from "./MapViewport";
import {worldMaskType,type WorldMask,type WorldMaskGroup} from "@/lib/ek/atlas-world-masks";
import {bbox,centroid} from "@/lib/ek/geometry";
export function WorldMaskOverlay({masks,active,selected,all=false}:{masks:WorldMask[];active?:WorldMaskGroup;selected?:string|null;all?:boolean}){
 const {W,H,k}=useViewport(),prefix=useId().replace(/:/g,""),step=8/Math.max(k,.001);
 const types=[...new Set(masks.map(m=>m.meta.type))];
 return <g pointerEvents="none">
  <defs>
   <clipPath id={prefix+"clip"}><rect width={W} height={H}/></clipPath>
   {types.map(id=>{const c=worldMaskType(id)![3];return <pattern key={id} id={prefix+id} patternUnits="userSpaceOnUse" width={step} height={step} patternTransform="rotate(45)"><rect width={step} height={step} fill={c}/><path d={"M0 0V"+step} stroke="white" strokeOpacity=".46" strokeWidth={1.5/Math.max(k,.001)}/></pattern>})}
  </defs>
  <g clipPath={"url(#"+prefix+"clip)"}>
   {masks.filter(m=>all||!active||worldMaskType(m.meta.type)?.[1]===active).map(m=>{
    const type=worldMaskType(m.meta.type)!,fill="url(#"+prefix+m.meta.type+")",path=m.geometry.map(p=>p[0]*W+","+p[1]*H).join(" ");
    const emphasis=m.id===selected,dim=active&&type[1]!==active;
    const c=m.meta.mode==="area"?centroid(m.geometry):m.geometry[Math.floor(m.geometry.length/2)],b=bbox(m.geometry),width=m.meta.width*Math.min(W,H);
    const visibleLabel=Math.max((b.x1-b.x0)*W,(b.y1-b.y0)*H,width)*k>=24||emphasis;
    return <g key={m.id} opacity={dim ? .38 : .92}>
      {m.meta.mode==="area"?<polygon points={path} fill={fill} stroke={emphasis?"white":type[3]} strokeWidth={emphasis?2:1.1} vectorEffect="non-scaling-stroke"/>
       :<polyline points={path} fill="none" stroke={fill} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"/>}
      {visibleLabel&&<text x={c[0]*W} y={c[1]*H} fontSize={11/Math.max(k,.001)} textAnchor="middle" dominantBaseline="central" fontWeight="bold" fill="white" stroke="#111827" strokeWidth={3/Math.max(k,.001)} style={{paintOrder:"stroke"}}>{m.name}</text>}
    </g>;
   })}
  </g>
 </g>
}
