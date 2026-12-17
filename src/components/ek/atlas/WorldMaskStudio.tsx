import {useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {MapViewport,type ViewportApi} from "./MapViewport";
import {SandyCoastPreview} from "./SandyCoastPreview";
import {paintDistance,paintGrid} from "@/lib/ek/atlas-paint-scale";
import {MaskFootprint} from "./MaskFootprint";
import {PaintGridLines} from "./PaintGridLines";
import {WorldMaskOverlay} from "./WorldMaskOverlay";
import {ChartedLand} from "./DrawWorld";
import {WORLD_MASK_GROUPS,WORLD_MASK_TYPES,MAX_WORLD_MASK_BATCH,orderWorldMasks,worldMaskType,worldMasks,worldMaskLore,maskEllipse,maskHit,maskSurfaceAt,maskSurfaceAnchor,worldMaskSurface,type WorldMaskCoast,type WorldMask,type WorldMaskType,type WorldMaskGroup,type WorldMaskStyle} from "@/lib/ek/atlas-world-masks";
import {saveWorldMask,saveWorldMasks,removeWorldMask} from "@/lib/ek/atlas-world-mask-store";
import {isBlankWorld} from "@/lib/ek/atlas-blank";
import {isDrawn} from "@/lib/ek/atlas-drawing-store";
import {activeVisual} from "@/lib/ek/atlas-visual-revisions";
import {outlineError} from "@/lib/ek/atlas-outline-edit";
import type {Feature,MapRow,Layer,LoreEntry} from "@/lib/ek/api";
import type {Pt} from "@/lib/ek/geometry";
import type {CameraCentre} from "@/lib/ek/atlas-camera";

type Props={spanKm?:number|null;coast:WorldMaskCoast|null;coastLoading:boolean;coastError?:boolean;waterUnder?:ReactNode;map:MapRow;imageUrl:string;originalUrl?:string|null;features:Feature[];layers:Layer[];lore:LoreEntry[];initialGroup:WorldMaskGroup;initialCamera?:CameraCentre|null;onClose:()=>void;onLand:()=>void;onSculpt:()=>void;onRiver:()=>void;onLake:()=>void;onRender:()=>void};
const limit=(p:Pt):Pt=>[Math.max(0,Math.min(1,p[0])),Math.max(0,Math.min(1,p[1]))];
const inside=(p:Pt)=>p.every(v=>Number.isFinite(v)&&v>=0&&v<=1);

export function WorldMaskStudio({spanKm,coast,coastLoading,coastError,waterUnder,map,imageUrl,originalUrl,features,layers,lore,initialGroup,initialCamera,onClose,onLand,onSculpt,onRiver,onLake,onRender}:Props){
 const qc=useQueryClient(),api=useRef<ViewportApi>(null),W=map.width??1,H=map.height??1;
 const [showGrid,setShowGrid]=useState(true),[zoom,setZoom]=useState(0);
 const span=Number(spanKm??map.span_km),calibrated=Number.isFinite(span)&&span>0;
 const grid=showGrid?paintGrid(calibrated?span:100,W*zoom):null;
 const diameter=span*Math.min(W,H)/W;
 const [group,setGroup]=useState(initialGroup),[type,setType]=useState<WorldMaskType>(()=>WORLD_MASK_TYPES.find(t=>t[1]===initialGroup)![0]);
 const [tool,setTool]=useState<"brush"|"area"|"pan"|"select">("brush"),[width,setWidth]=useState(.04),[strength,setStrength]=useState(100),[feather,setFeather]=useState(40);
 const [loreId,setLoreId]=useState<string|null>(null),[name,setName]=useState(""),[all,setAll]=useState(true),[selected,setSelected]=useState<string|null>(null);
 const [points,setPoints]=useState<Pt[]>([]),[pending,setPending]=useState<WorldMask[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const live=useRef<WorldMask|null>(null),serial=useRef(0),saving=useRef(false);
 const allowed=useMemo(()=>worldMaskLore(map,lore,group),[map,lore,group]);
 const seen=useMemo(()=>worldMasks(features,layers,W,H).filter(m=>!m.loreId||lore.some(e=>e.id===m.loreId)).map(m=>({...m,name:lore.find(e=>e.id===m.loreId)?.name??m.name})),[features,layers,W,H,lore]);
 const combined=useMemo(()=>orderWorldMasks([...seen.filter(m=>!pending.some(d=>d.id===m.id)),...pending]),[seen,pending]);
 const active=combined.filter(m=>worldMaskType(m.meta.type)?.[1]===group);
 const picked=active.find(m=>m.id===selected),selectedPending=pending.some(m=>m.id===selected);
 const label=allowed.find(e=>e.id===loreId)?.name||name.trim()||worldMaskType(type)![2];
 const meta=(mode:WorldMaskStyle["mode"]):WorldMaskStyle=>({version:1,type,mode,width,strength,feather});
 const make=(geometry:Pt[],mode:WorldMaskStyle["mode"]):WorldMask=>({id:crypto.randomUUID(),geometry,meta:meta(mode),name:label,loreId,sort:Number.MAX_SAFE_INTEGER-100000+(++serial.current),layerId:null});
 const unfinished=points.length>0,dirty=pending.length>0||unfinished,full=pending.length>=MAX_WORLD_MASK_BATCH;
 const surface=worldMaskSurface(type),blocked=coastLoading||coastError||surface!=="both"&&!coast;
 const [shoreNote,setShoreNote]=useState("");
 const previewSand=type==="coastal-sand"&&tool==="pan"&&!!coast;
 const surfaceLabel=surface==="land"?"Land only":surface==="ocean"?"Ocean only":"Land & sea";
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[dirty]);
 function stage(mask:WorldMask){
  if(full){setError("Save this batch to continue painting.");return false;}
  if(mask.meta.mode==="area"){const invalid=outlineError(mask.geometry,true);if(invalid){setError(invalid);return false;}}
  if(!maskSurfaceAnchor(mask,W,H,coast)){setError(worldMaskSurface(mask.meta.type)==="ocean"?"Paint within the registered ocean.":"Paint where the selected terrain overlaps registered land.");return false;}
  setPending(p=>[...p,mask]);setSelected(null);setError("");return true;
 }
 function readyToSwitch(){
  if(saving.current||live.current)return false;
  if(unfinished){setError("Finish or cancel the current polygon first.");return false;}
  return true;
 }
 function changeGroup(g:WorldMaskGroup){
  if(!readyToSwitch())return;
  setGroup(g);setType(WORLD_MASK_TYPES.find(t=>t[1]===g)![0]);setTool("brush");setName("");setLoreId(null);setSelected(null);setError("");
 }
 function chooseType(t:WorldMaskType){
  if(!readyToSwitch())return;
  setType(t);setTool("brush");setName("");setLoreId(null);setSelected(null);setError("");
 }
 function select(m:WorldMask){
  if(!readyToSwitch())return;
  setSelected(m.id);setTool("select");setType(m.meta.type);setWidth(m.meta.width);setFeather(m.meta.feather);setStrength(m.meta.strength);setLoreId(m.loreId);setName(m.loreId?"":m.name);setError("");
 }
 function addPoint(p:Pt){
  if(saving.current||!inside(p))return;
  if(tool==="select"){const m=[...active].reverse().find(v=>maskSurfaceAt(v.meta.type,p,coast,W,H)&&maskHit(v,p,W,H));if(m)select(m);return;}
  if(blocked||full)return;
  if(tool==="area"){setPoints(ps=>ps.length<256?[...ps,p]:ps);return;}
  if(tool==="brush")stage(make(maskEllipse(p,width,W,H),"area"));
 }
 function brushStart(p:Pt){
  if(blocked||full||tool!=="brush"||saving.current||unfinished||!inside(p))return false;
  setSelected(null);live.current=make([p],"brush");setPoints([p]);setError("");return true;
 }
 function brushMove(p:Pt){
  const stroke=live.current;if(!stroke)return;
  const pos=limit(p),last=stroke.geometry.at(-1)!;
  if(Math.hypot((last[0]-pos[0])*W,(last[1]-pos[1])*H)<Math.min(W,H)*.001)return;
  // Long continuous strokes stay bounded without abruptly stopping the brush.
  const old=stroke.geometry.length>=512?stroke.geometry.filter((_,i,a)=>i%2===0||i===a.length-1):stroke.geometry;
  live.current={...stroke,geometry:[...old,pos]};setPoints(live.current.geometry);
 }
 function brushEnd(p:Pt){
  if(!live.current)return;
  brushMove(p);const stroke=live.current;live.current=null;setPoints([]);
  stage(stroke.geometry.length>=2?stroke:{...stroke,geometry:maskEllipse(stroke.geometry[0],stroke.meta.width,W,H),meta:{...stroke.meta,mode:"area"}});
 }
 function cancelStroke(){if(live.current){live.current=null;setPoints([]);}}
 function finishArea(){if(tool==="area"&&points.length>=3&&stage(make(points,"area")))setPoints([]);}
 function undo(){if(saving.current||live.current)return;if(unfinished){setPoints(p=>p.slice(0,-1));return;}setPending(p=>p.slice(0,-1));setSelected(null);setError("");}
 async function saveBatch(action?:()=>void){
  if(saving.current)return;
  if(unfinished||live.current){setError("Finish or cancel the current shape before saving.");return;}
  if(!pending.length){action?.();return;}
  if(coastLoading||coastError){setError("Wait for the registered geography before saving.");return;}
  saving.current=true;setBusy(true);setError("");
  try{await saveWorldMasks(qc,map,pending);setPending([]);setSelected(null);action?.();}
  catch(e){setError(e instanceof Error?e.message:"Could not save terrain strokes. Retry.");}
  finally{saving.current=false;setBusy(false);}
 }
 async function update(){
  if(!picked||picked.legacy||saving.current||unfinished)return;
  const updated={...picked,meta:meta(picked.meta.mode),name:label,loreId};
  if(!maskSurfaceAnchor(updated,W,H,coast)){setError("The updated mask must overlap its allowed surface.");return;}
  if(selectedPending){setPending(p=>p.map(m=>m.id===updated.id?updated:m));setSelected(null);setError("");return;}
  saving.current=true;setBusy(true);setError("");
  try{await saveWorldMask(qc,map,updated);setSelected(null);}
  catch(e){setError(e instanceof Error?e.message:"Could not update the mask.");}finally{saving.current=false;setBusy(false);}
 }
 async function remove(){
  if(!picked||picked.legacy||saving.current||unfinished)return;
  if(selectedPending){setPending(p=>p.filter(m=>m.id!==picked.id));setSelected(null);return;}
  if(!window.confirm("Remove this saved terrain mask? Linked lore will be kept."))return;
  saving.current=true;setBusy(true);setError("");
  try{await removeWorldMask(qc,map,picked.id);setSelected(null);}catch(e){setError(e instanceof Error?e.message:"Could not remove the mask.");}finally{saving.current=false;setBusy(false);}
 }
 const temporary:WorldMask|null=points.length?{...(live.current??{id:"draft-line",meta:meta(tool==="area"&&points.length>=3?"area":"brush"),name:label,loreId,sort:Number.MAX_SAFE_INTEGER,layerId:null}),geometry:points.length===1?maskEllipse(points[0],width,W,H):points,meta:meta(points.length===1||tool==="area"&&points.length>=3?"area":"brush"),sort:Number.MAX_SAFE_INTEGER}:null;
 // Only the current mask is measured. A polygon has no footprint until its third corner.
 const last=pending.at(-1);
 const measured=temporary
  ? tool==="area"&&points.length<3?null:temporary
  : picked??(last?.meta.type===type&&(tool==="brush"||tool==="area")?last:null);
 const instruction=coastLoading?"Reading registered geography…":coastError?"Could not read registered geography. Reopen to retry.":blocked?"Register the coastline with Land & Ocean.":full?"Save changes to keep painting.":previewSand?shoreNote||"Preparing shoreline…":tool==="brush"&&type==="coastal-sand"?"Paint across the coast, then tap Preview shore":tool==="brush"?"Paint freely · pinch to zoom":tool==="area"?"Tap corners, then Finish area":tool==="select"?"Tap a mask to inspect or edit":"Drag or pinch to navigate";
 const switchTool=(t:typeof tool)=>{if(!readyToSwitch())return;setTool(t);setSelected(null);setError("");};
 return <Dialog open onOpenChange={v=>{if(!v)void saveBatch(onClose);}}>
  <DialogContent className="flex h-[99dvh] max-h-[100dvh] w-screen max-w-none min-h-0 flex-col gap-0 overflow-hidden p-0" style={{width:"100vw",maxWidth:"100vw"}}>
   <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2 pr-12"><DialogTitle className="min-w-0 flex-1 truncate text-base">World terrain · {map.name}</DialogTitle><DialogDescription className="sr-only">Paint continuous terrain masks and link existing world lore.</DialogDescription>
    <Button variant={showGrid?"secondary":"outline"} size="sm" aria-pressed={showGrid} aria-label="Scale grid" className="min-h-9 shrink-0" onClick={()=>setShowGrid(v=>!v)}>Grid</Button>
    <Button variant="outline" size="sm" disabled={busy} onClick={()=>void saveBatch(onRender)}>Render</Button></header>
   <nav aria-label="World terrain categories" className="flex shrink-0 gap-1 overflow-x-auto border-b p-1.5">{WORLD_MASK_GROUPS.map(g=><Button key={g.id} size="sm" variant={group===g.id?"secondary":"ghost"} className="min-h-10 shrink-0" aria-pressed={group===g.id} onClick={()=>changeGroup(g.id)} disabled={busy||unfinished}>{g.label}</Button>)}</nav>
   <div className="shrink-0 space-y-1.5 border-b p-2">
    <div role="group" aria-label="Terrain paint palette" className="flex gap-1.5 overflow-x-auto pb-1">{WORLD_MASK_TYPES.filter(t=>t[1]===group).map(t=><button key={t[0]} type="button" aria-pressed={type===t[0]} disabled={busy||unfinished} onClick={()=>chooseType(t[0])} className={"flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium "+(type===t[0]?"border-primary bg-accent ring-1 ring-primary":"bg-background")}><span className="size-4 shrink-0 rounded border" style={{background:t[3]}}/>{t[2]}</button>)}</div>
    <div className="flex items-center gap-1 overflow-x-auto text-xs">
     {(["brush","area","pan","select"] as const).map(t=><Button type="button" key={t} size="sm" variant={tool===t?"secondary":"ghost"} aria-pressed={tool===t} disabled={busy||unfinished||blocked&&(t==="brush"||t==="area")} onClick={()=>switchTool(t)}>{t==="brush"?"Paint":t==="area"?"Polygon":t==="pan"?(type==="coastal-sand"?"Preview shore":"Pan"):"Select"}</Button>)}
     <Button size="sm" variant={all?"secondary":"outline"} aria-pressed={all} onClick={()=>setAll(v=>!v)} className="shrink-0">{all?"All layers":"This layer"}</Button>
     <Button size="sm" variant="ghost" className="shrink-0" onClick={()=>api.current?.fit()}>Fit</Button>
    </div>
    <div className="flex items-center gap-2 text-xs">
     <label className="flex min-w-0 flex-1 items-center gap-2"><span>Size</span><input aria-label="Brush size" aria-valuetext={calibrated?paintDistance(width*diameter):undefined} className="min-w-12 w-0 flex-1" type="range" min={2} max={250} value={Math.round(width*1000)} disabled={busy||unfinished} onChange={e=>setWidth(Number(e.target.value)/1000)}/><span className="shrink-0 text-right tabular-nums">{calibrated?paintDistance(width*diameter):(width*100).toFixed(1)+"%"}</span></label>
     <span className="shrink-0 text-muted-foreground">{surfaceLabel}</span>
    </div>
    <div className="flex gap-1 overflow-x-auto text-xs">
     {group==="land"&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void saveBatch(onLand)}>Edit / trace land</Button>}
     {group==="elevation"&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void saveBatch(onSculpt)}>Sculpt actual relief</Button>}
     {group==="water"&&<><Button size="sm" variant="outline" disabled={busy} onClick={()=>void saveBatch(onRiver)}>Paint river</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>void saveBatch(onLake)}>Paint lake</Button></>}
     <Button size="sm" variant="ghost" disabled={busy||!dirty} onClick={undo}>Undo</Button>
     {tool==="area"&&unfinished&&<><Button size="sm" disabled={busy||points.length<3} onClick={finishArea}>Finish area</Button><Button size="sm" variant="outline" onClick={()=>setPoints([])}>Cancel area</Button></>}
    </div>
   </div>
   <div className="relative min-h-0 flex-1">
    <MapViewport ref={api} onViewChange={v=>setZoom(v.k)} imageUrl={imageUrl} W={W} H={H} initialCamera={initialCamera} singleTapMode cursor={tool==="pan"?"grab":"crosshair"} onTap={addPoint} onObjectStart={brushStart} onObjectMove={brushMove} onObjectEnd={brushEnd} onObjectCancel={cancelStroke}
     under={<>{isBlankWorld(map)&&<ChartedLand originalUrl={originalUrl} features={features.filter(isDrawn)} rendered={activeVisual(map)?.terrain}/>}{waterUnder}{previewSand&&coast&&<SandyCoastPreview coast={coast} masks={combined} width={W} height={H} spanKm={spanKm??map.span_km} satellite={map.style_ref==="builtin:satellite"} onResult={setShoreNote}/>}</>}
     overlay={previewSand?null:<><WorldMaskOverlay coast={coast} masks={[...combined,...(temporary?[temporary]:[])]} active={group} selected={selected} all={all}/>
      <PaintGridLines width={W} height={H} grid={grid}/></>}/>
    <p className="pointer-events-none absolute inset-x-2 top-2 mx-auto w-fit rounded bg-background/90 p-2 text-center text-xs shadow">{instruction}</p>
    {!previewSand&&<div className="pointer-events-none absolute bottom-2 left-2 max-w-[calc(100%-1rem)] rounded-md bg-black/75 text-[11px] leading-4 tabular-nums text-white">
     {grid&&<div className="px-2 py-1">{calibrated?"Square "+grid.label+" · equator":"Square "+grid.sideKm+"% of map width · Set Map width for km"}</div>}
     {calibrated&&measured&&<div className="px-2 pb-1 first:pt-1 empty:hidden">
      <MaskFootprint key={measured.id} mask={measured} coast={coast} width={W} height={H} spanKm={span} drawing={!!temporary}
       label={temporary?"Drawing":picked?"Selected":"Last"}/>
     </div>}
    </div>}
   </div>
   <footer className="shrink-0 border-t bg-background p-2 space-y-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
    {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
    <details className="rounded border px-2 text-xs"><summary className="cursor-pointer py-2">Brush settings &amp; linked lore</summary>
     {([["Strength",strength,1,100,setStrength],["Feather",feather,0,100,setFeather]] as const).map(([label,value,min,max,set])=><label key={label} className="flex items-center gap-2 py-1"><span className="w-16">{label}</span><input aria-label={label} disabled={busy||unfinished} className="min-w-0 flex-1" type="range" min={min} max={max} value={value} onChange={e=>set(Number(e.target.value))}/><span className="w-8 text-right">{value}%</span></label>)}
     <div className="flex gap-2 pb-2"><select aria-label="Link existing world lore" className="min-h-10 min-w-0 flex-1 rounded border bg-background px-2 text-sm" value={loreId??""} disabled={busy||unfinished} onChange={e=>setLoreId(e.target.value||null)}><option value="">Link existing lore ({allowed.length})</option>{allowed.map(e=><option key={e.id} value={e.id}>{e.name}{combined.some(m=>m.loreId===e.id)?" · placed":""}</option>)}</select>{!loreId&&<input aria-label="Mask label" placeholder="Optional mask name" className="min-h-10 min-w-0 flex-1 rounded border bg-background px-2 text-sm" value={name} maxLength={120} disabled={busy||unfinished} onChange={e=>setName(e.target.value)}/>}</div>
    </details>
    <div className="flex flex-wrap gap-2 items-center">
     <span role="status" className="text-xs text-muted-foreground">{pending.length?pending.length+" unsaved "+(pending.length===1?"stroke":"strokes"):"All strokes saved"}</span>
     <Button className="min-h-10 flex-1" disabled={busy||unfinished||!pending.length} onClick={()=>void saveBatch()}>{busy?"Saving…":"Save changes"}</Button>
     <Button variant="outline" className="min-h-10" disabled={busy} onClick={()=>void saveBatch(onClose)}>Done</Button>
     {pending.length>0&&<Button variant="ghost" size="sm" disabled={busy||unfinished} onClick={()=>{if(window.confirm("Discard only the unsaved strokes?")){setPending([]);setSelected(null);setError("");}}}>Discard</Button>}
    </div>
    {picked&&!picked.legacy&&<div className="flex gap-2"><Button variant="outline" disabled={busy} onClick={()=>void update()}>Update selected</Button><Button variant="destructive" disabled={busy} onClick={()=>void remove()}>Remove selected</Button></div>}
    <details className="rounded border px-2 text-xs"><summary className="cursor-pointer py-2">Masks in this layer ({active.length})</summary><div className="max-h-24 overflow-auto">{[...active].reverse().map(m=><button key={m.id} disabled={busy||unfinished} className={"block w-full rounded p-2 text-left "+(selected===m.id?"bg-accent":"")} onClick={()=>{select(m);const b=maskSurfaceAnchor(m,W,H,coast);if(b)api.current?.focus(b,2.2);}}>{m.name}{pending.some(d=>d.id===m.id)?" · unsaved":m.legacy?" · existing stamp footprint":""}</button>)}{!active.length&&<p className="p-2 text-muted-foreground">No masks in this layer yet.</p>}</div></details>
   </footer>
  </DialogContent>
 </Dialog>
}
