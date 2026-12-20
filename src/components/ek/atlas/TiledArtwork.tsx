import {useLayoutEffect,useRef,useState,type RefObject} from "react";
import {visibleTileBounds} from "@/lib/ek/atlas-visible-tiles";
import type {View} from "./MapViewport";

export function TiledArtwork({src,w,h,view,stage,animating}:{
 src:string;w:number;h:number;view:View;stage:RefObject<HTMLDivElement|null>;animating?:boolean;
}){
 const [size,setSize]=useState([0,0]);
 const [ready,setReady]=useState(false),[fallback,setFallback]=useState(false);
 const image=useRef<HTMLImageElement>(null),canvas=useRef<HTMLCanvasElement>(null);
 const [loaded,setLoaded]=useState<string>();
 useLayoutEffect(()=>{
  const node=stage.current;if(!node)return;
  const measure=()=>setSize([node.clientWidth,node.clientHeight]);
  measure();const observer=new ResizeObserver(measure);observer.observe(node);
  return ()=>observer.disconnect();
 },[stage]);
 const bounds=!animating&&ready&&!fallback?visibleTileBounds(w,h,view,size[0],size[1]):null;
 const {left,top,width,height}=bounds??{left:0,top:0,width:0,height:0};
 useLayoutEffect(()=>{
  const target=canvas.current,source=image.current;
  if(!target||!source||!width||!height)return;
  try{
   const ctx=target.getContext("2d");
   if(!ctx)throw Error();
   ctx.clearRect(0,0,width,height);
   ctx.drawImage(source,left,top,width,height,0,0,width,height);
  }catch{setFallback(true);}
 },[left,top,width,height]);
 return <>
  <img ref={image} src={loaded??src} alt="" draggable={false} width={w} height={h}
   onLoad={e=>{setLoaded(e.currentTarget.src);setReady(e.currentTarget.naturalWidth===w&&e.currentTarget.naturalHeight===h);}}
   className="pointer-events-none relative block h-full w-full max-w-none select-none" style={{visibility:bounds?"hidden":"visible"}}/>
  {bounds&&<canvas ref={canvas} aria-hidden width={width} height={height} className="pointer-events-none absolute max-w-none" style={{left,top,width,height}}/>}
 </>;
}
