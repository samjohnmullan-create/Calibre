import {useState} from "react";
import {ChevronDown,ChevronUp,X} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import type {Pt} from "@/lib/ek/geometry";
import {mapDetailLevel} from "@/lib/ek/atlas-map-scale";
import {ZONE_KINDS,zoneLabels,zoneRole,type RenderZone} from "@/lib/ek/atlas-render-blueprint";
export type ZoneShape="rectangle"|"ellipse"|"polygon"|"freehand";
export type ZoneDraft={kind:RenderZone["kind"];shape:ZoneShape;brief:string;density:number;feather:number;locked:boolean;promote:boolean;loreId:string;points:Pt[]};
export const newZoneDraft=():ZoneDraft=>({kind:"trees",shape:"rectangle",brief:"",density:60,feather:15,locked:false,promote:false,loreId:"",points:[]});
export function availableZoneKinds(scale:string,span?:number|null){
 // At orbital and regional levels structures are represented by settlements
 // and built-up coverage. Do not offer oversized individual buildings.
 return ZONE_KINDS.filter(k=>(k!=="structures"||mapDetailLevel(scale,span)==="local")&&(scale!=="building"||!["mountains","farmland","settlement"].includes(k)));
}
export function AtlasZoneComposer({draft,scale,span,towns,valid,busy,error,onChange,onReset,onClose,onSave}:{draft:ZoneDraft;scale:string;span?:number|null;towns:{id:string;name:string}[];valid:boolean;busy:boolean;error:string;onChange:(patch:Partial<ZoneDraft>)=>void;onReset:()=>void;onClose:()=>void;onSave:(render:boolean)=>void}){
 const [collapsed,setCollapsed]=useState(false);
 return <section className="space-y-2 rounded-xl border bg-popover/95 p-3 shadow-panel backdrop-blur-sm" aria-label="Draw render zone">
  <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Draw instruction zone</h3><div className="flex gap-1"><Button size="icon" variant="ghost" className="size-9" aria-label={collapsed?"Expand zone controls":"Collapse zone controls"} onClick={()=>setCollapsed(v=>!v)}>{collapsed?<ChevronUp className="size-4"/>:<ChevronDown className="size-4"/>}</Button><Button size="icon" variant="ghost" className="size-9" disabled={busy} aria-label="Close zone tools" onClick={onClose}><X className="size-4"/></Button></div></div>
  {collapsed?<p className="text-xs text-muted-foreground">{zoneLabels[draft.kind]} · {draft.kind==="settlement"?"Tap a town pin":draft.shape==="polygon"?"Tap outline points":"Draw on the map"}</p>:<>
  <label className="block text-xs">Zone type<select value={draft.kind} className="mt-1 block min-h-10 w-full rounded border bg-background px-2 text-sm" disabled={busy} onChange={e=>onChange({kind:e.target.value as RenderZone["kind"],loreId:"",points:[],locked:e.target.value==="protected"})}>{availableZoneKinds(scale,span).map(k=><option key={k} value={k}>{zoneLabels[k]}</option>)}</select></label>
  <p className="text-xs text-muted-foreground">{zoneRole(draft.kind,scale,span)}.</p>
  {draft.kind==="settlement"?<label className="block text-xs">Town from lore<select className="mt-1 block min-h-10 w-full rounded border bg-background px-2 text-sm" value={draft.loreId} disabled={busy} onChange={e=>onChange({loreId:e.target.value,points:[]})}><option value="">Select a placed town or tap its pin</option>{towns.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>:<><div className="flex flex-wrap gap-1">{(["rectangle","ellipse","polygon","freehand"] as const).map(shape=><Button key={shape} size="sm" variant={draft.shape===shape?"secondary":"outline"} className="min-h-9 px-2" disabled={busy} onClick={()=>onChange({shape,points:[]})}>{shape==="ellipse"?"Ellipse":shape[0].toUpperCase()+shape.slice(1)}</Button>)}</div><p className="text-xs text-muted-foreground">{draft.shape==="polygon"?"Tap points around the area, then save.":draft.shape==="freehand"?"Trace an outline on the main map.":"Drag on the main map, or tap two opposite corners."}</p></>}
  <Textarea aria-label="Zone-specific render instructions" rows={2} maxLength={600} value={draft.brief} disabled={busy} placeholder="Describe what should be rendered here…" onChange={e=>onChange({brief:e.target.value})}/>
  <details><summary className="text-xs font-medium cursor-pointer">Density, feather &amp; protection</summary><div className="space-y-2 pt-2">
    <label className="block text-xs">Density {draft.density}%<input className="w-full" type="range" min={0} max={100} value={draft.density} disabled={busy} onChange={e=>onChange({density:Number(e.target.value)})}/></label>
    <label className="block text-xs">Feather {draft.feather}%<input className="w-full" type="range" min={0} max={50} value={draft.feather} disabled={busy} onChange={e=>onChange({feather:Number(e.target.value)})}/></label>
    <label className="flex gap-2 text-xs"><input type="checkbox" checked={draft.locked||draft.kind==="protected"} disabled={busy||draft.kind==="protected"} onChange={e=>onChange({locked:e.target.checked})}/>Protect this artwork</label>
    <label className="flex gap-2 text-xs"><input type="checkbox" checked={draft.promote} disabled={busy||draft.locked} onChange={e=>onChange({promote:e.target.checked})}/>Offer instructions to parent</label>
  </div></details>
  </>}
  {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
  <div className="flex flex-wrap gap-1"><Button className="min-h-10 flex-1" disabled={!valid||busy} onClick={()=>onSave(false)}>{busy?"Saving…":"Save zone"}</Button><Button className="min-h-10 flex-1" variant="outline" disabled={!valid||busy||draft.locked||draft.kind==="protected"} onClick={()=>onSave(true)}>Save &amp; render</Button><Button variant="ghost" className="min-h-10" disabled={busy} onClick={onReset}>Clear</Button></div>
 </section>;
}
