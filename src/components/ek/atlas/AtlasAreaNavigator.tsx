import {useState} from "react";
import {ChevronRight,Layers,MapPin,Search,Sparkles,X} from "lucide-react";
import {Button} from "@/components/ui/button";
import type {MapRow} from "@/lib/ek/api";
import {hierarchyLabel,childSyncStatus} from "@/lib/ek/atlas-render-hierarchy";
import {preferredAreaMap,type AtlasArea} from "@/lib/ek/atlas-area-navigation";
import {footprint} from "@/lib/ek/distance";
import {measureLength,measureArea} from "@/lib/ek/atlas-measure";
import {activeVisual} from "@/lib/ek/atlas-visual-revisions";

export function AtlasAreaList({areas,parent,onSelect,onCustom,onManager,onCurrent,onDivide}:{areas:AtlasArea[];parent:MapRow;onSelect:(a:AtlasArea)=>void;onCustom?:()=>void;onManager?:()=>void;onCurrent?:()=>void;onDivide?:()=>void}){
 const [query,setQuery]=useState("");
 const matches=areas.filter(a=>a.name.toLowerCase().includes(query.trim().toLowerCase()));
 return <div className="space-y-2">
  <label className="flex min-h-11 items-center gap-2 rounded-md border px-2"><Search className="size-4 shrink-0 text-muted-foreground"/><input aria-label="Find map area" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a continent, region, town…" className="w-full min-w-0 bg-transparent text-sm outline-none"/></label>
  <div className="max-h-[45dvh] overflow-y-auto space-y-1">{matches.map(a=><button key={a.id} type="button" className="flex w-full min-h-11 items-center gap-2 rounded-md border px-2 py-1.5 text-left hover:bg-accent" onClick={()=>onSelect(a)}><MapPin className="size-4 shrink-0 text-muted-foreground"/><span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{a.name}</span><span className="block text-xs text-muted-foreground">{hierarchyLabel(a.scale)} · {preferredAreaMap(a,parent)?"Rendered":a.target?.reason?"Needs review":"Not rendered"}</span></span><ChevronRight className="size-4 shrink-0"/></button>)}{!matches.length&&<p className="px-1 py-2 text-sm text-muted-foreground">{query?"No matching areas.":"No selectable areas here. Draw or link an outline first."}</p>}</div>
  {(onCustom||onManager||onCurrent||onDivide)&&<div className="flex flex-wrap gap-1 border-t pt-2">{onDivide&&<Button variant="default" size="sm" className="min-h-10" onClick={onDivide}>Divide this map</Button>}{onCustom&&<Button variant="outline" size="sm" className="min-h-10" onClick={onCustom}>Select custom area</Button>}{onCurrent&&<Button variant="outline" size="sm" className="min-h-10" onClick={onCurrent}>Render this map</Button>}{onManager&&<Button variant="ghost" size="sm" className="min-h-10" onClick={onManager}>Render manager</Button>}</div>}
 </div>;
}
export function AtlasAreaCard({area,parent,choices,spanKm,canRender,onSelect,onClose,onRender,onOpen,onBlend,onInspect,onObjects}:{area:AtlasArea;parent:MapRow;choices:AtlasArea[];spanKm?:number|null;canRender:boolean;onSelect:(a:AtlasArea)=>void;onClose:()=>void;onRender:(a:AtlasArea)=>void;onOpen:(m:MapRow,refresh?:boolean)=>void;onBlend?:(m:MapRow)=>void;onInspect?:()=>void;onObjects?:()=>void}){
 const child=preferredAreaMap(area,parent),[chosen,setChosen]=useState<string|null>(null);
 const map=area.maps.find(m=>m.id===chosen&&m.image_path)??child;
 const status=map?childSyncStatus(parent,map):null;
 const active=map&&activeVisual(map),frame=area.frame;
 const width=frame&&spanKm?(frame.x1-frame.x0)*spanKm:0,height=frame&&spanKm&&parent.width&&parent.height?(frame.y1-frame.y0)*spanKm*parent.height/parent.width:0;
 const outlines=area.features.filter(f=>f.kind==="area"&&f.geometry.length>=3);
 const outline=outlines.length===1&&spanKm&&parent.width&&parent.height?footprint(outlines[0].geometry,spanKm,parent.height/parent.width):null;
 const fmt=measureLength;
 return <section aria-label="Selected map area" className="space-y-2 rounded-xl border bg-popover/95 p-3 shadow-panel backdrop-blur-sm">
  <div className="flex items-start gap-2"><div className="flex-1 min-w-0"><p className="text-xs text-muted-foreground">{hierarchyLabel(area.scale)} · {map?"Rendered":"Not rendered"}</p><h3 className="text-base font-semibold break-words">{area.name}</h3></div><Button variant="ghost" size="icon" className="size-10 shrink-0" aria-label="Close selected area" onClick={onClose}><X className="size-4"/></Button></div>
  {choices.length>1&&<label className="block text-xs">Overlapping areas<select className="mt-1 block min-h-10 w-full rounded border bg-background px-2 text-sm" value={area.id} onChange={e=>{const a=choices.find(a=>a.id===e.target.value);if(a)onSelect(a);}}>{choices.map(a=><option key={a.id} value={a.id}>{a.name} · {hierarchyLabel(a.scale)}</option>)}</select></label>}
  {outline&&<p className="text-xs text-muted-foreground">{measureLength(outline.widthKm)} × {measureLength(outline.heightKm)} outline · {measureArea(outline.areaKm2)} {parent.scale==="world"?"projected":""}</p>}
  <p className="text-xs text-muted-foreground">{width>0&&height>0?fmt(width)+" × "+fmt(height)+" render frame": "Map scale not set"}{map?.width&&map.height?" · "+(active?.width??map.width)+" × "+(active?.height??map.height)+" px":""}</p>
  {area.maps.filter(m=>m.image_path).length>1&&<label className="block text-xs">Artwork version<select aria-label="Artwork version" className="mt-1 block min-h-10 w-full rounded border bg-background px-2 text-sm" value={map?.id??""} onChange={e=>setChosen(e.target.value)}>{area.maps.filter(m=>m.image_path).map(m=><option key={m.id} value={m.id}>{m.name} · {m.style_ref??"Default style"}</option>)}</select></label>}
  {!map&&area.target?.reason&&<p className="text-xs text-amber-600">{area.target.reason}</p>}
  {!map&&!area.target?.reason&&!area.target?.rect&&<p className="text-xs text-muted-foreground">No valid render frame. Select a smaller area.</p>}
  {map?<div className="grid grid-cols-2 gap-1.5"><Button className="min-h-11 col-span-2" onClick={()=>onOpen(map)}><ChevronRight className="size-4"/>Open map</Button>{canRender&&<Button variant="outline" className="min-h-11 px-1" onClick={()=>onOpen(map,true)}>Update render</Button>}{canRender&&onBlend&&status!=="Different style"&&status!=="Calibrate first"&&<Button variant="outline" className="min-h-11 px-1" onClick={()=>onBlend(map)}><Layers className="size-4"/>Blend into parent</Button>}</div>:<Button className="w-full min-h-11" disabled={!canRender||!area.target?.rect||!!area.target.reason} onClick={()=>onRender(area)}><Sparkles className="size-4"/>Render area</Button>}
  {map&&status==="Calibrate first"&&<p className="text-xs text-muted-foreground">Calibrate this child before blending.</p>}{map&&status==="Different style"&&<p className="text-xs text-muted-foreground">Different map style; open it independently.</p>}
  {(onInspect||onObjects)&&<div className="flex flex-wrap gap-1">{onInspect&&<Button size="sm" variant="ghost" className="min-h-9" onClick={onInspect}>Inspect lore &amp; geography</Button>}{onObjects&&<Button size="sm" variant="ghost" className="min-h-9" onClick={onObjects}>Other objects here</Button>}</div>}
 </section>;
}
