import {useMemo,useRef,useState,type ReactNode} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {MapViewport,type ViewportApi} from "./MapViewport";
import {WorldMaskOverlay} from "./WorldMaskOverlay";
import {ChartedLand} from "./DrawWorld";
import {WORLD_MASK_GROUPS,WORLD_MASK_TYPES,worldMaskType,worldMasks,worldMaskLore,maskEllipse,maskHit,maskSurfaceAt,maskSurfaceAnchor,worldMaskSurface,type WorldMaskCoast,type WorldMask,type WorldMaskType,type WorldMaskGroup,type WorldMaskStyle} from "@/lib/ek/atlas-world-masks";
import {saveWorldMask,removeWorldMask} from "@/lib/ek/atlas-world-mask-store";
import {isBlankWorld} from "@/lib/ek/atlas-blank";
import {isDrawn} from "@/lib/ek/atlas-drawing-store";
import {activeVisual} from "@/lib/ek/atlas-visual-revisions";
import type {Feature,MapRow,Layer,LoreEntry} from "@/lib/ek/api";
import type {Pt} from "@/lib/ek/geometry";
import type {CameraCentre} from "@/lib/ek/atlas-camera";

type Props={coast:WorldMaskCoast|null;coastLoading:boolean;coastError?:boolean;waterUnder?:ReactNode;map:MapRow;imageUrl:string;features:Feature[];layers:Layer[];lore:LoreEntry[];initialGroup:WorldMaskGroup;initialCamera?:CameraCentre|null;onClose:()=>void;onLand:()=>void;onSculpt:()=>void;onRiver:()=>void;onLake:()=>void;onRender:()=>void};
const limit=(p:Pt):Pt=>[Math.max(0,Math.min(1,p[0])),Math.max(0,Math.min(1,p[1]))];
const inside=(p:Pt)=>p.every(v=>Number.isFinite(v)&&v>=0&&v<=1);

export function WorldMaskStudio({coast,coastLoading,coastError,waterUnder,map,imageUrl,features,layers,lore,initialGroup,initialCamera,onClose,onLand,onSculpt,onRiver,onLake,onRender}:Props){
 const qc=useQueryClient(),api=useRef<ViewportApi>(null),W=map.width??1,H=map.height??1;
 const [group,setGroup]=useState(initialGroup),[type,setType]=useState<WorldMaskType>(()=>WORLD_MASK_TYPES.find(t=>t[1]===initialGroup)![0]);
 const [tool,setTool]=useState<"brush"|"area"|"pan"|"select">("brush"),[width,setWidth]=useState(.04),[strength,setStrength]=useState(100),[feather,setFeather]=useState(40);
 const [loreId,setLoreId]=useState<string|null>(null),[name,setName]=useState(""),[all,setAll]=useState(false),[selected,setSelected]=useState<string|null>(null);
 const [points,setPoints]=useState<Pt[]>([]),[draft,setDraft]=useState<WorldMask|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const live=useRef<Pt[]|null>(null);
 const allowed=useMemo(()=>worldMaskLore(map,lore,group),[map,lore,group]);
 const seen=useMemo(()=>worldMasks(features,layers,W,H).filter(m=>!m.loreId||lore.some(e=>e.id===m.loreId)).map(m=>({...m,name:lore.find(e=>e.id===m.loreId)?.name??m.name})),[features,layers,W,H,lore]);
 const active=seen.filter(m=>worldMaskType(m.meta.type)?.[1]===group);
 const picked=active.find(m=>m.id===selected);
 const label=allowed.find(e=>e.id===loreId)?.name||name.trim()||worldMaskType(type)![2];
 const meta=(mode:WorldMaskStyle["mode"]):WorldMaskStyle=>({version:1,type,mode,width,strength,feather});
 const make=(geometry:Pt[],mode:WorldMaskStyle["mode"]):WorldMask=>({id:crypto.randomUUID(),geometry,meta:meta(mode),name:label,loreId,sort:Number.MAX_SAFE_INTEGER,layerId:null});
 const dirty=!!draft||!!points.length;
 const surface=worldMaskSurface(type),blocked=coastLoading||surface!=="both"&&!coast;
 const surfaceLabel=surface==="land"?"Land only · coastline and waterways protected":surface==="ocean"?"Ocean only · continents and inland lakes protected":"Land & sea";
 const leave=(action:()=>void)=>{if(!busy&&(!dirty||window.confirm("Discard the unsaved terrain mask?")))action();};
 function changeGroup(g:WorldMaskGroup){
  leave(()=>{setGroup(g);setType(WORLD_MASK_TYPES.find(t=>t[1]===g)![0]);setName("");setLoreId(null);setSelected(null);setDraft(null);setPoints([]);setError("");});
 }
 function select(m:WorldMask){
  if(dirty||busy)return;
  setSelected(m.id);setType(m.meta.type);setWidth(m.meta.width);setFeather(m.meta.feather);setStrength(m.meta.strength);setLoreId(m.loreId);setName(m.loreId?"":m.name);setError("");
 }
 function addPoint(p:Pt){
  if(busy||!inside(p)||draft)return;
  if(tool==="select"){const m=[...active].reverse().find(v=>maskSurfaceAt(v.meta.type,p,coast,W,H)&&maskHit(v,p,W,H));if(m)select(m);return;}
  if(blocked)return;
  if(tool==="area"){setPoints(ps=>ps.length<256?[...ps,p]:ps);return;}
  if(tool==="brush"){setSelected(null);setDraft(make(maskEllipse(p,width,W,H),"area"));}
 }
 function brushStart(p:Pt){
  if(blocked||tool!=="brush"||busy||draft||points.length||!inside(p))return false;
  setSelected(null);live.current=[p];setPoints([p]);return true;
 }
 function brushMove(p:Pt){
  if(!live.current)return;
  const pos=limit(p),last=live.current[live.current.length-1];
  if(live.current.length>=512||Math.hypot((last[0]-pos[0])*W,(last[1]-pos[1])*H)<Math.min(W,H)*.001)return;
  live.current=[...live.current,pos];setPoints(live.current);
 }
 function brushEnd(p:Pt){
  if(!live.current)return;
  brushMove(p);const stroke=live.current;live.current=null;setPoints([]);
  setDraft(stroke.length>=2?make(stroke,"brush"):make(maskEllipse(stroke[0],width,W,H),"area"));
 }
 const temporary=points.length>=2?{id:"draft-line",geometry:points,meta:meta(tool==="area"&&points.length>=3?"area":"brush"),name:label,loreId,sort:0,layerId:null}:null;
 const edited=!!picked&&!picked.legacy&&!dirty;
 async function save(){
  if(busy||blocked)return;
  const source=draft??(tool==="area"&&points.length>=3?make(points,"area"):edited?picked:null);
  if(!source)return;
  if(!maskSurfaceAnchor({...source,meta:meta(source.meta.mode)},W,H,coast)){setError(surface==="ocean"?"Paint within the registered ocean.":"Paint a mask that overlaps registered land.");return;}
  setBusy(true);setError("");
  try{await saveWorldMask(qc,map,{...source,meta:meta(source.meta.mode),name:label,loreId});setDraft(null);setPoints([]);setSelected(null);}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 async function remove(){
  if(!picked||picked.legacy||busy||dirty||!window.confirm("Remove this terrain mask? Linked lore will be kept."))return;
  setBusy(true);setError("");
  try{await removeWorldMask(qc,map,picked.id);setSelected(null);}catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 const instruction=coastLoading?"Reading registered coastline and waterways…":coastError?"Could not read registered geography. Reopen World terrain to retry.":blocked?"Register the coastline using Land & Ocean → Edit / trace land.":tool==="brush"?"Drag to paint one mask, then save. Pinch to zoom.":tool==="area"?"Tap the corners of the area, then save its boundary.":tool==="select"?"Tap a mask or select it from the saved list.":"Pan or pinch to position the map.";
 return <Dialog open onOpenChange={v=>{if(!v)leave(onClose);}}>
  <DialogContent className="flex h-[99dvh] max-h-[100dvh] w-screen max-w-none min-h-0 flex-col gap-0 overflow-hidden p-0" style={{width:"100vw",maxWidth:"100vw"}}>
   <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2 pr-12"><DialogTitle className="min-w-0 flex-1 truncate text-base">World terrain · {map.name}</DialogTitle><DialogDescription className="sr-only">Edit semantic masks and link existing world lore.</DialogDescription><Button variant="outline" size="sm" disabled={busy} onClick={()=>leave(onRender)}>Render</Button></header>
   <nav aria-label="World terrain categories" className="flex shrink-0 gap-1 overflow-x-auto border-b p-1.5">{WORLD_MASK_GROUPS.map(g=><Button key={g.id} size="sm" variant={group===g.id?"secondary":"ghost"} className="min-h-10 shrink-0" aria-pressed={group===g.id} onClick={()=>changeGroup(g.id)} disabled={busy}>{g.label}</Button>)}</nav>
   <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b p-2 text-xs">
    {group==="land"&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>leave(onLand)}>Edit / trace land</Button>}
    {group==="elevation"&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>leave(onSculpt)}>Sculpt relief</Button>}
    {group==="water"&&<><Button size="sm" variant="outline" disabled={busy} onClick={()=>leave(onRiver)}>Paint river</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>leave(onLake)}>Paint lake</Button></>}
    <label className="flex min-w-32 flex-1 items-center gap-2"><span className="size-5 rounded border" style={{background:worldMaskType(type)?.[3]}}/><select aria-label="Terrain mask type" value={type} className="min-h-10 min-w-0 flex-1 rounded border bg-background px-2 text-sm" disabled={busy} onChange={e=>{setType(e.target.value as WorldMaskType);setName("");setLoreId(null);}}>{WORLD_MASK_TYPES.filter(t=>t[1]===group).map(t=><option key={t[0]} value={t[0]}>{t[2]}</option>)}</select></label>
    <Button variant="outline" size="sm" aria-pressed={all} onClick={()=>setAll(!all)}>{all?"This layer":"All masks"}</Button>
    <p className="w-full text-muted-foreground">{surfaceLabel}</p>
    <div className="flex w-full gap-1 overflow-x-auto">{(["brush","area","pan","select"] as const).map(t=><Button type="button" key={t} size="sm" variant={tool===t?"secondary":"ghost"} aria-pressed={tool===t} disabled={busy||dirty&&t!==tool||blocked&&(t==="brush"||t==="area")} onClick={()=>{setTool(t);setSelected(null);}}>{t==="brush"?"Paint":t==="area"?"Polygon":t==="pan"?"Pan":"Select"}</Button>)}<Button size="sm" variant="ghost" onClick={()=>api.current?.fit()}>Fit</Button></div>
   </div>
   <div className="relative min-h-0 flex-1">
    <MapViewport ref={api} imageUrl={imageUrl} W={W} H={H} initialCamera={initialCamera} singleTapMode cursor={tool==="pan"?"grab":"crosshair"} onTap={addPoint} onObjectStart={brushStart} onObjectMove={brushMove} onObjectEnd={brushEnd} onObjectCancel={()=>{if(live.current){live.current=null;setPoints([]);}}}
     under={<>{isBlankWorld(map)&&<ChartedLand features={features.filter(isDrawn)} rendered={activeVisual(map)?.terrain}/>}{waterUnder}</>}
     overlay={<WorldMaskOverlay coast={coast} masks={[...seen.filter(m=>m.id!==draft?.id),...(temporary?[temporary]:[]),...(draft?[{...draft,name:label,meta:meta(draft.meta.mode)}]:[])]} active={group} selected={selected??draft?.id??null} all={all}/>}/>
    <p className="pointer-events-none absolute inset-x-2 top-2 mx-auto w-fit rounded bg-background/90 p-2 text-center text-xs shadow">{instruction}</p>
   </div>
   <footer className="shrink-0 border-t bg-background p-2 space-y-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
    {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
    <div className="flex gap-2"><select aria-label="Link existing world lore" className="min-h-10 min-w-0 flex-1 rounded border bg-background px-2 text-sm" value={loreId??""} disabled={busy} onChange={e=>setLoreId(e.target.value||null)}><option value="">Link existing lore ({allowed.length})</option>{allowed.map(e=><option key={e.id} value={e.id}>{e.name}{seen.some(m=>m.loreId===e.id)?" · placed":""}</option>)}</select>{!loreId&&<input aria-label="Mask label" placeholder="Optional mask name" className="min-h-10 min-w-0 flex-1 rounded border bg-background px-2 text-sm" value={name} maxLength={120} onChange={e=>setName(e.target.value)}/>}</div>
    <details className="rounded border px-2 text-xs"><summary className="cursor-pointer py-2">Brush size, strength &amp; feather</summary>{([["Size",Math.round(width*1000),2,250,(n:number)=>setWidth(n/1000)],["Strength",strength,1,100,setStrength],["Feather",feather,0,100,setFeather]] as const).map(([label,value,min,max,set])=><label key={label} className="flex items-center gap-2 py-1"><span className="w-16">{label}</span><input aria-label={label} className="min-w-0 flex-1" type="range" min={min} max={max} value={value} onChange={e=>set(Number(e.target.value))}/><span className="w-8 text-right">{label==="Size"?(value/10).toFixed(1)+"%":value+"%"}</span></label>)}</details>
    <div className="flex flex-wrap gap-2"><Button className="min-h-10 flex-1" disabled={busy||blocked||!draft&&!(tool==="area"&&points.length>=3)&&!edited} onClick={()=>void save()}>{busy?"Saving…":edited?"Update mask":"Save mask"}</Button>{dirty&&<Button variant="outline" disabled={busy} onClick={()=>{setDraft(null);setPoints([]);live.current=null;}}>Clear</Button>}{picked&&!picked.legacy&&!dirty&&<Button variant="destructive" disabled={busy} onClick={()=>void remove()}>Remove</Button>}<Button variant="outline" disabled={busy} onClick={()=>leave(onClose)}>Done</Button></div>
    <details className="rounded border px-2 text-xs"><summary className="cursor-pointer py-2">Saved masks ({active.length})</summary><div className="max-h-28 overflow-auto">{active.map(m=><button key={m.id} disabled={busy||dirty} className={"block w-full rounded p-2 text-left "+(selected===m.id?"bg-accent":"")} onClick={()=>{select(m);const b=maskSurfaceAnchor(m,W,H,coast);if(b)api.current?.focus(b,2.2);}}>{m.name}{m.legacy?" · existing stamp footprint":""}</button>)}{!active.length&&<p className="p-2 text-muted-foreground">No saved masks in this layer.</p>}</div></details>
   </footer>
  </DialogContent>
 </Dialog>
}
