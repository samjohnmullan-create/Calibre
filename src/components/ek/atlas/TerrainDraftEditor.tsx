import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Pt } from "@/lib/ek/geometry";
import type { ElevationModel } from "@/lib/ek/elevation";
import { removeTerrainFeature, terrainFeature, terrainSelections, updateTerrainFeature, type TerrainAction, type TerrainKind, type TerrainSelection } from "@/lib/ek/terrain-edit";

const keyOf=(s:TerrainSelection)=>s.kind+":"+s.index;
const kindLabel={peak:"Peak",ridge:"Mountain range",plateau:"Plateau"};
const same=(a:TerrainSelection|null,b:TerrainSelection)=>!!a&&a.kind===b.kind&&a.index===b.index;
type Props={draft:ElevationModel; selection:TerrainSelection|null; onSelection:(s:TerrainSelection|null)=>void; action:TerrainAction|null; points:Pt[]; onAction:(a:TerrainAction|null)=>void; onFinish:()=>void; onUndoPoint:()=>void; onCommit:(next:ElevationModel,s?:TerrainSelection|null)=>void; onUndo:()=>void; onRedo:()=>void; canUndo:boolean;canRedo:boolean;busy:boolean;warnings:string[]; reviewed:boolean; onReviewed:(v:boolean)=>void;relief:boolean;onRelief:(v:boolean)=>void;error:string;onError:(e:string)=>void};
function NumberEdit({label,value,min,max,step=1,onCommit,disabled}:{label:string;value:number;min:number;max:number;step?:number;onCommit:(v:number)=>void;disabled:boolean}){
  return <label className="block min-w-0">{label}<Input key={value} type="number" min={min} max={max} step={step} defaultValue={value} disabled={disabled} className="mt-1 h-10" onBlur={e=>{
    const raw=e.currentTarget.value.trim(),v=Number(raw);
    if(raw&&Number.isFinite(v)&&v>=min&&v<=max){if(v!==value)onCommit(v);}else e.currentTarget.value=String(value);
  }}/></label>;
}
export function TerrainDraftControls(p:Props){
  const {draft,selection,action,points,busy}=p;
  const selections=terrainSelections(draft);
  const current=selection?terrainFeature(draft,selection):null;
  const selectedKey=selection?keyOf(selection):"none";
  const [vertex,setVertex]=useState("whole");
  function edit(patch:Parameters<typeof updateTerrainFeature>[2]){
    if(!selection||busy)return;
    try{p.onCommit(updateTerrainFeature(draft,selection,patch));}catch(e){p.onError((e as Error).message);}
  }
  const disabled=busy||!!action;
  const drawing=action?.type==="add"&&action.kind!=="peak";
  return <div className="space-y-3 rounded-lg border bg-background/50 p-3 text-xs">
    <div><h3 className="text-sm font-semibold">Terrain editor</h3><p className="mt-1 text-muted-foreground">Edit a draft, not the artwork. Tap the map to place features; pan and zoom as usual.</p></div>
    <div className="grid grid-cols-3 gap-1">
      {(["peak","ridge","plateau"] as TerrainKind[]).map(kind=><Button key={kind} size="sm" className="h-auto min-h-10 whitespace-normal px-1 text-xs" variant={action?.type==="add"&&action.kind===kind?"secondary":"outline"} disabled={busy} onClick={()=>p.onAction({type:"add",kind})}>+ {kind==="ridge"?"Range":kindLabel[kind]}</Button>)}
    </div>
    {action&&<div className="space-y-2 rounded border border-primary/50 p-2"><p role="status">{action.type==="move"?"Tap the new position on the map.":action.kind==="peak"?"Tap the map to place a peak.":`Tap the map to trace the ${kindLabel[action.kind].toLowerCase()} (${points.length} points).`}</p><div className="flex flex-wrap gap-1">{drawing&&<><Button size="sm" variant="outline" disabled={!points.length||busy} onClick={p.onUndoPoint}>Undo point</Button><Button size="sm" disabled={busy||points.length<(action.kind==="ridge"?2:3)} onClick={p.onFinish}>Finish shape</Button></>}<Button size="sm" variant="ghost" disabled={busy} onClick={()=>p.onAction(null)}>Cancel placement</Button></div></div>}
    <NumberEdit label="Lowland elevation (m)" min={0} max={2000} value={draft.lowlandM} disabled={disabled} onCommit={v=>p.onCommit({...draft,lowlandM:v})}/>
    {draft.detail&&<div className="space-y-2 rounded border p-2"><label className="block">Procedural mountain relief<Select value={draft.detail.mode} disabled={disabled} onValueChange={v=>{if(v==="smooth"){const {detail,...rest}=draft;p.onCommit(rest);}else if(v==="natural"||v==="rugged")p.onCommit({...draft,detail:{...draft.detail!,mode:v}});}}><SelectTrigger aria-label="Procedural mountain relief" className="mt-1 h-10"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="natural">Natural</SelectItem><SelectItem value="rugged">Rugged</SelectItem><SelectItem value="smooth">Remove procedural detail</SelectItem></SelectContent></Select></label><p className="text-muted-foreground">Changing relief can affect drainage and climate. Water protection follows the original plan; review later water edits. Undo restores the previous recipe.</p></div>}
    <Select value={selections.some(s=>keyOf(s)===selectedKey)?selectedKey:"none"} disabled={disabled} onValueChange={v=>{p.onSelection(selections.find(s=>keyOf(s)===v)??null);setVertex("whole");}}>
      <SelectTrigger aria-label="Terrain feature" className="h-11"><SelectValue placeholder="Select feature"/></SelectTrigger><SelectContent><SelectItem value="none">Select feature</SelectItem>{selections.map(s=><SelectItem key={keyOf(s)} value={keyOf(s)}>{terrainFeature(draft,s)?.name} · {terrainFeature(draft,s)?.height} m</SelectItem>)}</SelectContent>
    </Select>
    {current&&selection&&<div className="space-y-2 rounded border p-2">
      {selection.kind==="peak"&&<label className="block">Name<Input key={selectedKey+":"+current.name} defaultValue={draft.peaks[selection.index].name} maxLength={60} disabled={disabled} className="mt-1 h-10" onBlur={e=>{if(e.currentTarget.value!==draft.peaks[selection.index].name)edit({name:e.currentTarget.value});}}/></label>}
      <NumberEdit key={selectedKey+":height"} label="Altitude (m)" min={0} max={selection.kind==="plateau"?6000:9000} value={current.height} disabled={disabled} onCommit={v=>edit({height:v})}/>
      {current.width!==undefined&&<NumberEdit key={selectedKey+":width"} label={selection.kind==="peak"?"Influence radius (% of map height)":"Range half-width (% of map height)"} min={.5} max={selection.kind==="peak"?50:30} step={.5} value={Math.round(current.width*1000)/10} disabled={disabled} onCommit={v=>edit({width:v/100})}/>}
      {current.points.length>1&&<Select value={vertex==="whole"||Number(vertex)<current.points.length?vertex:"whole"} disabled={disabled} onValueChange={setVertex}><SelectTrigger aria-label="Move shape or point" className="h-10"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="whole">Move whole shape (first point)</SelectItem>{current.points.map((_,i)=><SelectItem key={i} value={String(i)}>Move point {i+1}</SelectItem>)}</SelectContent></Select>}
      <div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" disabled={disabled} onClick={()=>p.onAction({type:"move",selection,...(vertex!=="whole"&&current.points.length>1&&Number(vertex)<current.points.length?{vertex:Number(vertex)}:{})})}>Move on map</Button><Button size="sm" variant="outline" disabled={disabled} onClick={()=>p.onCommit(removeTerrainFeature(draft,selection),null)}>Remove feature</Button></div>
    </div>}
    <div className="flex flex-wrap items-center gap-1"><Button variant="outline" size="sm" disabled={disabled||!p.canUndo} onClick={p.onUndo}>Undo terrain</Button><Button variant="outline" size="sm" disabled={disabled||!p.canRedo} onClick={p.onRedo}>Redo terrain</Button><Button size="sm" variant={p.relief?"secondary":"outline"} aria-pressed={p.relief} disabled={busy} onClick={()=>p.onRelief(!p.relief)}>Preview relief</Button></div>
    {p.error&&<p role="alert" className="text-destructive">{p.error}</p>}
    {!!p.warnings.length&&<div className="space-y-2 rounded border p-2"><p className="font-medium">Terrain review</p>{p.warnings.map(w=><p key={w} className="text-muted-foreground">{w}</p>)}<label className="flex items-start gap-2"><input type="checkbox" checked={p.reviewed} disabled={busy} onChange={e=>p.onReviewed(e.target.checked)}/>I inspected the proposed positions.</label></div>}
  </div>;
}

export function TerrainDraftOverlay({draft,selection,action,points,aspect}:{draft:ElevationModel;selection:TerrainSelection|null;action:TerrainAction|null;points:Pt[];aspect:number}){
  const line=(p:Pt[])=>p.map(([x,y])=>`${x*1000},${y*1000}`).join(" ");
  const color=(s:TerrainSelection)=>same(selection,s)?"#f8fafc":"#f5b54a";
  return <svg aria-label="Proposed elevation on current artwork" viewBox="0 0 1000 1000" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
    {draft.plateaus.map((p,index)=><polygon key={index} points={line(p.pts)} fill="#e38b3233" stroke={color({kind:"plateau",index})} strokeWidth={2} vectorEffect="non-scaling-stroke"/>)}
    {draft.ridges.map((p,index)=><polyline key={index} points={line(p.pts)} fill="none" stroke={color({kind:"ridge",index})} strokeWidth={3} vectorEffect="non-scaling-stroke"/>)}
    {draft.peaks.map((p,index)=><g key={index}>{same(selection,{kind:"peak",index})&&<ellipse cx={p.x*1000} cy={p.y*1000} rx={p.r*1000/aspect} ry={p.r*1000} fill="none" stroke="#fff" strokeDasharray="4 3" strokeWidth={1} vectorEffect="non-scaling-stroke"/>}<circle cx={p.x*1000} cy={p.y*1000} r={same(selection,{kind:"peak",index})?6:4} fill={color({kind:"peak",index})} stroke="#392615" strokeWidth={1.5} vectorEffect="non-scaling-stroke"/></g>)}
    {selection&&terrainFeature(draft,selection)?.points.map(([x,y],i)=><circle key={i} cx={x*1000} cy={y*1000} r={4} fill="#fff" stroke="#222" strokeWidth={1} vectorEffect="non-scaling-stroke"/>)}
    {action?.type==="add"&&points.length>0&&<g><polyline points={line(points)} fill="none" stroke="#67e8f9" strokeWidth={2.5} strokeDasharray="5 3" vectorEffect="non-scaling-stroke"/>{points.map(([x,y],i)=><circle key={i} cx={x*1000} cy={y*1000} r={4} fill="#67e8f9" stroke="#222" strokeWidth={1} vectorEffect="non-scaling-stroke"/>)}</g>}
  </svg>;
}
