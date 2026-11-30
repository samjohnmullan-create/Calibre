import {useState} from "react";
import {useSignedUrl} from "@/lib/ek/api";
import {identityValue} from "@/lib/ek/character-identity";
import {MARKING_VIEWS,normalizedPlacement,type MarkingView,type MarkingPlacement,type AnatomicalMarking} from "@/lib/ek/anatomical-markings";
import type {ArtworkSource} from "@/lib/ek/artwork-reference";
import {Button} from "@/components/ui/button";

export function AnatomicalBodyMap({properties,sources,marks,placement,onPlacement,editingId}:{properties:unknown;sources:ArtworkSource[];marks:AnatomicalMarking[];placement?:MarkingPlacement;onPlacement?:(p:MarkingPlacement|undefined)=>void;editingId?:string}){
 const [view,setView]=useState<MarkingView>(placement?.view??"Front");
 const pin=(v:MarkingView)=>identityValue(properties,v==="Front"?"_identity_body":v==="Rear"?"_identity_back":v==="Left profile"||v==="Right profile"?"_identity_profile":"");
 const [selected,setSelected]=useState(placement?.path??"");
 const preferred=pin(view);
 const path=selected&&sources.some(s=>s.path===selected)?selected:preferred&&sources.some(s=>s.path===preferred)?preferred:"";
 const {data:url,isPending,isError}=useSignedUrl(path||null);
 const same=placement?.path===path&&placement?.view===view?placement:undefined;
 const visible=marks.filter(m=>m.id!==editingId&&m.placement?.path===path&&m.placement?.view===view);
 function changeView(v:MarkingView){setView(v);setSelected("");}
 function setPoint(x:number,y:number){if(path&&onPlacement)onPlacement(normalizedPlacement(view,path,x,y,1,1));}
 return <div className="rounded border p-3 space-y-3">
 <p className="text-sm font-medium">Visual body map</p>
 <p className="text-xs text-muted-foreground">Choose the matching view and image. Pins are relative to that exact image, not a universal body template. Confirm anatomical region and side separately.</p>
 <div className="flex flex-wrap gap-1">{MARKING_VIEWS.map(v=><Button type="button" key={v} size="sm" variant={view===v?"default":"outline"} onClick={()=>changeView(v)}>{v}</Button>)}</div>
 <label className="block text-xs">Reference image<select className="mt-1 w-full rounded border bg-background p-2 text-sm" value={path} onChange={e=>setSelected(e.target.value)}><option value="">Choose image</option>{sources.map(s=><option key={s.path} value={s.path}>{s.label}{s.path===preferred?" (identity view)":""}</option>)}</select></label>
 {path&&url?<div className="mx-auto max-w-sm">
 {view==="Front"||view==="Rear"?<div className="flex justify-between text-[10px] text-muted-foreground"><span>Character's {view==="Front"?"right":"left"}</span><span>Character's {view==="Front"?"left":"right"}</span></div>:<p className="text-xs text-muted-foreground">Check the image matches the chosen profile direction.</p>}
 <button type="button" disabled={!onPlacement} aria-label={onPlacement?"Tap image to position marking":"Saved anatomical placement map"} className="relative block w-full overflow-hidden rounded border disabled:opacity-100" style={{cursor:onPlacement?"crosshair":"default"}} onClick={e=>{const rect=e.currentTarget.getBoundingClientRect();if(e.detail===0)return;const p=normalizedPlacement(view,path,e.clientX-rect.left,e.clientY-rect.top,rect.width,rect.height);if(p)onPlacement?.(p);}}>
 <img src={url} alt={view+" body reference"} className="block w-full h-auto" draggable={false}/>
 {visible.map(m=><span key={m.id} title={m.type+" · "+m.region} className="pointer-events-none absolute grid h-5 w-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-amber-600 text-[10px] font-bold text-white shadow" style={{left:(m.placement!.x*100)+"%",top:(m.placement!.y*100)+"%"}}>{marks.indexOf(m)+1}</span>)}
 {same&&<span className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-primary/80 shadow" style={{left:(same.x*100)+"%",top:(same.y*100)+"%"}}/>}
 </button>
 {onPlacement&&<div className="mt-2 grid gap-2 sm:grid-cols-2">{(["x","y"] as const).map(axis=><label key={axis} className="text-xs">{axis==="x"?"Horizontal":"Vertical"} · {Math.round((same?.[axis]??0.5)*100)}%<input className="block w-full" type="range" min={0} max={100} step={1} value={Math.round((same?.[axis]??0.5)*100)} onChange={e=>setPoint(axis==="x"?Number(e.target.value)/100:same?.x??0.5,axis==="y"?Number(e.target.value)/100:same?.y??0.5)}/></label>)}</div>}
 </div>:<p className="text-xs text-muted-foreground">{path?(isError?"Reference unavailable. Choose another image.":isPending?"Loading reference…":"Reference unavailable."):"Select an existing gallery or approved identity image. No generic anatomy is assumed."}</p>}
 {visible.length>0&&<div className="space-y-1">{visible.map(m=><p key={m.id} className="text-xs">{marks.indexOf(m)+1}. {m.type} · {m.side} {m.region}{m.locked?" · locked":""}</p>)}</div>}
 {onPlacement&&placement&&<div className="flex items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Saved draft position: {placement.view} · {Math.round(placement.x*100)}%, {Math.round(placement.y*100)}%</p><Button type="button" size="sm" variant="ghost" onClick={()=>onPlacement(undefined)}>Clear pin</Button></div>}
 </div>;
}
