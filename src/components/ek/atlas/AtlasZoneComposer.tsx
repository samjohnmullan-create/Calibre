import {useState} from "react";
import {ChevronDown,ChevronUp,X,Paintbrush,Settings2,Check,Trash2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import type {Pt} from "@/lib/ek/geometry";
import type {ZoneBrushStroke} from "@/lib/ek/atlas-zone-brush";
import {mapDetailLevel} from "@/lib/ek/atlas-map-scale";
import {ZONE_KINDS,zoneLabels,zoneRole,type RenderZone} from "@/lib/ek/atlas-render-blueprint";
export type ZoneShape="rectangle"|"ellipse"|"polygon"|"freehand"|"brush";
export type ZoneDraft={kind:RenderZone["kind"];shape:ZoneShape;brief:string;density:number;feather:number;locked:boolean;promote:boolean;loreId:string;points:Pt[];brushWidth:number;strokes:ZoneBrushStroke[]};
export const newZoneDraft=():ZoneDraft=>({kind:"trees",shape:"brush",brief:"",density:60,feather:15,locked:false,promote:false,loreId:"",points:[],brushWidth:.035,strokes:[]});
export function availableZoneKinds(scale:string,span?:number|null){
 return ZONE_KINDS.filter(k=>(k!=="structures"||mapDetailLevel(scale,span)==="local")&&(scale!=="building"||!["mountains","farmland","settlement"].includes(k)));
}
export function AtlasZoneComposer({draft,scale,span,towns,valid,busy,error,onChange,onReset,onClose,onSave}:{draft:ZoneDraft;scale:string;span?:number|null;towns:{id:string;name:string}[];valid:boolean;busy:boolean;error:string;onChange:(patch:Partial<ZoneDraft>)=>void;onReset:()=>void;onClose:()=>void;onSave:(render:boolean)=>void}){
 const [minimized,setMinimized]=useState(false),[settings,setSettings]=useState(false);
 const drawing=draft.points.length>0||draft.strokes.length>0||!!draft.loreId;
 function changeDrawing(patch:Partial<ZoneDraft>){if(drawing&&!window.confirm("Clear the current unsaved drawing to change tools?"))return;onChange({...patch,points:[],strokes:[],loreId:""});}
 return <section className="space-y-1.5 rounded-xl border bg-popover/95 p-2 shadow-panel backdrop-blur-sm" aria-label="Draw render zone">
  <div className="flex items-center gap-1.5"><Paintbrush className="size-4 shrink-0 text-primary"/><h3 className="min-w-0 flex-1 truncate text-xs font-semibold">{minimized?zoneLabels[draft.kind]:"Draw zones"}</h3>{minimized&&<Button size="sm" className="h-8" disabled={!valid||busy} onClick={()=>onSave(false)}><Check className="mr-1 size-3"/>Save</Button>}<Button size="icon" variant="ghost" className="size-8" aria-label={minimized?"Expand zone controls":"Collapse zone controls"} onClick={()=>setMinimized(v=>!v)}>{minimized?<ChevronUp className="size-4"/>:<ChevronDown className="size-4"/>}</Button><Button size="icon" variant="ghost" className="size-8" disabled={busy} aria-label="Close zone tools" onClick={onClose}><X className="size-4"/></Button></div>
  {!minimized&&<>
   <div className="grid grid-cols-2 gap-1.5"><select aria-label="Zone type" title="Zone type" value={draft.kind} className="min-w-0 min-h-9 rounded border bg-background px-2 text-xs" disabled={busy} onChange={e=>changeDrawing({kind:e.target.value as RenderZone["kind"],locked:e.target.value==="protected"})}>{availableZoneKinds(scale,span).map(k=><option key={k} value={k}>{zoneLabels[k]}</option>)}</select>
   {draft.kind==="settlement"?<select aria-label="Town from lore" className="min-w-0 min-h-9 rounded border bg-background px-2 text-xs" value={draft.loreId} disabled={busy} onChange={e=>onChange({loreId:e.target.value,points:[],strokes:[]})}><option value="">Tap a town pin</option>{towns.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>:<select aria-label="Drawing tool" className="min-w-0 min-h-9 rounded border bg-background px-2 text-xs" value={draft.shape} disabled={busy} onChange={e=>changeDrawing({shape:e.target.value as ZoneShape})}><option value="brush">Paint brush</option><option value="rectangle">Rectangle</option><option value="ellipse">Ellipse</option><option value="polygon">Polygon</option><option value="freehand">Freehand outline</option></select>}</div>
   {draft.shape==="brush"&&draft.kind!=="settlement"&&<label className="flex min-h-8 items-center gap-2 text-xs"><span className="shrink-0">Size {Math.round(draft.brushWidth*1000)/10}%</span><input aria-label="Zone brush size" className="min-w-0 flex-1" type="range" min={.003} max={.2} step={.001} value={draft.brushWidth} disabled={busy} onChange={e=>onChange({brushWidth:Number(e.target.value)})}/></label>}
   <div className="flex items-center gap-1"><Button size="icon" variant={settings?"secondary":"ghost"} className="size-9 shrink-0" aria-label="Instructions & settings" aria-pressed={settings} onClick={()=>setSettings(v=>!v)}><Settings2 className="size-4"/></Button><Button size="sm" className="min-h-9 flex-1" disabled={!valid||busy} onClick={()=>onSave(false)}>{busy?"Saving…":"Save"}</Button><Button size="sm" className="min-h-9 flex-1 px-2" variant="outline" disabled={!valid||busy||draft.locked||draft.kind==="protected"} onClick={()=>onSave(true)}>Save &amp; render</Button><Button size="icon" variant="ghost" className="size-9 shrink-0" aria-label="Clear drawing" disabled={busy||!drawing} onClick={onReset}><Trash2 className="size-4"/></Button></div>
   {settings&&<div className="space-y-2 border-t pt-2"><p className="text-xs text-muted-foreground">{zoneRole(draft.kind,scale,span)}. {draft.shape==="brush"?"Paint directly on the map; multiple strokes can be saved together.":"Draw the shape on the map."}</p><Textarea aria-label="Zone-specific render instructions" rows={2} maxLength={600} value={draft.brief} disabled={busy} placeholder="Describe what should be rendered here…" onChange={e=>onChange({brief:e.target.value})}/>
    <label className="block text-xs">Density {draft.density}%<input className="w-full" type="range" min={0} max={100} value={draft.density} disabled={busy} onChange={e=>onChange({density:Number(e.target.value)})}/></label>
    <label className="block text-xs">Feather {draft.feather}%<input className="w-full" type="range" min={0} max={50} value={draft.feather} disabled={busy} onChange={e=>onChange({feather:Number(e.target.value)})}/></label>
    <label className="flex gap-2 text-xs"><input type="checkbox" checked={draft.locked||draft.kind==="protected"} disabled={busy||draft.kind==="protected"} onChange={e=>onChange({locked:e.target.checked})}/>Protect this artwork</label>
    <label className="flex gap-2 text-xs"><input type="checkbox" checked={draft.promote} disabled={busy||draft.locked} onChange={e=>onChange({promote:e.target.checked})}/>Offer instructions to parent</label></div>}
  </>}
  {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </section>;
}
