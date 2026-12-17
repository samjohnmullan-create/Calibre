import {useEffect,useRef} from 'react';
import {clipDetailOutline} from '@/lib/ek/atlas-detail-context';
import type {DetailAnchor} from '@/lib/ek/atlas-detail-context';
import type {WorldPlan} from '@/lib/ek/world-plan';
import type {Pt} from '@/lib/ek/geometry';
import type {registeredPaint} from '@/lib/ek/atlas-world-paint';
import {parchmentGuide} from '@/lib/ek/atlas-parchment';

export type DetailOverlaySnapshot={
 plan:Pick<WorldPlan,'landmasses'|'lakes'|'rivers'>|null;
 anchors:{anchor:DetailAnchor;geometry:Pt[]}[];
 zones:{code:string;geometry:Pt[]}[];
 paint:ReturnType<typeof registeredPaint>|null;
};
/** This transparent overlay uses the inputs frozen at generation, not the
 * current editor state. Never paint the guide into the saved raster. */
export function DetailRenderOverlay({snapshot,opacity}:{snapshot:DetailOverlaySnapshot;opacity:number}){
 const ref=useRef<HTMLCanvasElement>(null),paint=snapshot.paint;
 useEffect(()=>{
  const g=ref.current?.getContext('2d');if(!g||!paint)return;
  const pixels=g.createImageData(paint.width,paint.height);pixels.data.set(paint.paper?parchmentGuide(paint):paint.satellite?.rgba??paint.rgba);g.putImageData(pixels,0,0);
 },[paint]);
 const lines=(points:Pt[],closed:boolean,color:string,key:string)=>clipDetailOutline(points,closed).map((line,i)=><polyline key={key+':'+i} points={line.map(([x,y])=>`${x*1000},${y*1000}`).join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>);
 return <div aria-label="Registered input mask overlay" className="pointer-events-none absolute inset-0" style={{opacity}}>
  {paint&&<canvas ref={ref} width={paint.width} height={paint.height} className="absolute inset-0 h-full w-full" aria-label="Registered terrain paint" style={{opacity:.48}}/>}
  <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-hidden" aria-label="Registered coast, water, anchors and zones">
   {snapshot.plan?.landmasses?.map((ring,i)=>lines(ring,true,'#22e5fa','land'+i))}
   {snapshot.plan?.lakes.map((lake,i)=>lines(lake.pts,true,'#22e5fa','lake'+i))}
   {snapshot.plan?.rivers.map((river,i)=>lines(river.pts,false,'#22e5fa','river'+i))}
   {snapshot.anchors.map(({anchor,geometry})=><g key={anchor.code}>{anchor.kind!=='marker'&&lines(geometry,anchor.kind==='area','#ff66af',anchor.code)}<circle cx={anchor.point[0]*1000} cy={anchor.point[1]*1000} r="7" fill="#ff66af" stroke="#222" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/><text x={anchor.point[0]*1000+12} y={anchor.point[1]*1000-8} fill="white" stroke="#222" strokeWidth="3" paintOrder="stroke" fontSize="24" fontWeight="bold">{anchor.code}</text></g>)}
   {snapshot.zones.map(z=><g key={z.code}>{lines(z.geometry,true,'#e879f9',z.code)}{z.geometry[0]&&<text x={z.geometry[0][0]*1000+8} y={z.geometry[0][1]*1000+26} fill="#f5d0fe" stroke="#222" strokeWidth="3" paintOrder="stroke" fontSize="24" fontWeight="bold">{z.code}</text>}</g>)}
  </svg>
 </div>;
}
