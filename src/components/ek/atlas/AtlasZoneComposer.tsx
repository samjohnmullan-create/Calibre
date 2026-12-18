import {useState} from "react";
import {ChevronDown,ChevronUp,X,Paintbrush,Settings2,Check,Trash2,Search,Link2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Popover,PopoverContent,PopoverTrigger} from "@/components/ui/popover";
import {Textarea} from "@/components/ui/textarea";
import type {Pt} from "@/lib/ek/geometry";
import type {ZoneBrushStroke} from "@/lib/ek/atlas-zone-brush";
import {BRUSH_GROUPS,BRUSH_PRESETS} from "@/lib/ek/atlas-brush-presets";
import {mapDetailLevel} from "@/lib/ek/atlas-map-scale";
import {ZONE_KINDS,zoneLabels,zoneRole,zoneLoreCompatible,type RenderZone} from "@/lib/ek/atlas-render-blueprint";
export type ZoneShape="rectangle"|"ellipse"|"polygon"|"freehand"|"brush";
export type ZoneDraft={kind:RenderZone["kind"];shape:ZoneShape;brief:string;density:number;feather:number;locked:boolean;promote:boolean;loreId:string;points:Pt[];brushWidth:number;strokes:ZoneBrushStroke[]};
export const newZoneDraft=():ZoneDraft=>({kind:"trees",shape:"brush",brief:"",density:60,feather:15,locked:false,promote:false,loreId:"",points:[],brushWidth:.035,strokes:[]});
export function availableZoneKinds(scale:string,span?:number|null){
 return ZONE_KINDS.filter(k=>(k!=="structures"||mapDetailLevel(scale,span)==="local")&&(scale!=="building"||!["mountains","farmland","settlement"].includes(k)));
}
export function AtlasZoneComposer({draft,scale,span,towns,loreChoices=[],valid,busy,error,onChange,onReset,onClose,onSave,onChooseTown}:{draft:ZoneDraft;scale:string;span?:number|null;towns:{id:string;name:string;placed?:boolean}[];loreChoices?:{id:string;name:string;type:string}[];valid:boolean;busy:boolean;error:string;onChange:(patch:Partial<ZoneDraft>)=>void;onReset:()=>void;onClose:()=>void;onSave:(render:boolean)=>void;onChooseTown?:(id:string)=>void}){
 const [minimized,setMinimized]=useState(false),[settings,setSettings]=useState(false),[loreOpen,setLoreOpen]=useState(false),[query,setQuery]=useState("");
 const kinds=availableZoneKinds(scale,span);
 const activePreset=BRUSH_PRESETS.find(p=>p.kind===draft.kind&&p.brief===draft.brief);
 const linked=loreChoices.find(e=>e.id===draft.loreId);
 const matches=loreChoices.filter(e=>zoneLoreCompatible(draft.kind,e.type)&&[e.name,e.type].some(v=>v.toLowerCase().includes(query.trim().toLowerCase()))).slice(0,60);
 const drawing=draft.points.length>0||draft.strokes.length>0||!!draft.loreId;
 function changeDrawing(patch:Partial<ZoneDraft>){if((draft.points.length||draft.strokes.length)&&!window.confirm("Clear the current unsaved drawing to change tools?"))return;onChange({...patch,points:[],strokes:[],...(patch.kind&&patch.kind!==draft.kind?{loreId:""}:{})});}
 return <section className="space-y-1.5 rounded-xl border bg-popover/95 p-2 shadow-panel backdrop-blur-sm" aria-label="Draw render zone">
  <div className="flex items-center gap-1.5"><Paintbrush className="size-4 shrink-0 text-primary"/><h3 className="min-w-0 flex-1 truncate text-xs font-semibold">{minimized?linked?.name??zoneLabels[draft.kind]:"Place & draw"}</h3>{minimized&&<Button size="sm" className="h-8" disabled={!valid||busy} onClick={()=>onSave(false)}><Check className="mr-1 size-3"/>Save</Button>}<Button size="icon" variant="ghost" className="size-8" aria-label={minimized?"Expand zone controls":"Collapse zone controls"} onClick={()=>setMinimized(v=>!v)}>{minimized?<ChevronUp className="size-4"/>:<ChevronDown className="size-4"/>}</Button><Button size="icon" variant="ghost" className="size-8" disabled={busy} aria-label="Close zone tools" onClick={onClose}><X className="size-4"/></Button></div>
  {!minimized&&<>
   <select aria-label="Brush preset" className="min-h-9 w-full rounded border bg-background px-2 text-xs" value={activePreset?.id??""} disabled={busy} onChange={e=>{
    const p=BRUSH_PRESETS.find(p=>p.id===e.target.value);if(!p||!kinds.includes(p.kind))return;
    changeDrawing({kind:p.kind,shape:"brush",brief:p.brief,density:p.density,feather:p.feather,locked:false,loreId:""});
   }}><option value="">Choose a terrain or fantasy brush…</option>{BRUSH_GROUPS.map(group=><optgroup key={group.name} label={group.name}>{group.presets.filter(p=>kinds.includes(p.kind)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>)}</select>
   <div className="grid grid-cols-2 gap-1.5"><select aria-label="Zone type" title="Zone type" value={draft.kind} className="min-w-0 min-h-9 rounded border bg-background px-2 text-xs" disabled={busy} onChange={e=>changeDrawing({kind:e.target.value as RenderZone["kind"],locked:e.target.value==="protected"})}>{availableZoneKinds(scale,span).map(k=><option key={k} value={k}>{zoneLabels[k]}</option>)}</select>
   {draft.kind==="settlement"?<select aria-label="Town from lore" className="min-w-0 min-h-9 rounded border bg-background px-2 text-xs" value={draft.loreId} disabled={busy} onChange={e=>onChooseTown?onChooseTown(e.target.value):onChange({loreId:e.target.value,points:[],strokes:[]})}><option value="">Choose a town</option>{towns.map(t=><option key={t.id} value={t.id}>{t.name}{t.placed===false?" · place first":""}</option>)}</select>:<select aria-label="Drawing tool" className="min-w-0 min-h-9 rounded border bg-background px-2 text-xs" value={draft.shape} disabled={busy} onChange={e=>changeDrawing({shape:e.target.value as ZoneShape})}><option value="brush">Paint brush</option><option value="rectangle">Rectangle</option><option value="ellipse">Ellipse</option><option value="polygon">Polygon</option><option value="freehand">Freehand outline</option></select>}</div>
   {draft.shape==="brush"&&draft.kind!=="settlement"&&<label className="flex min-h-8 items-center gap-2 text-xs"><span className="shrink-0">Size {Math.round(draft.brushWidth*1000)/10}%</span><input aria-label="Zone brush size" className="min-w-0 flex-1" type="range" min={.003} max={.2} step={.001} value={draft.brushWidth} disabled={busy} onChange={e=>onChange({brushWidth:Number(e.target.value)})}/></label>}
   {draft.kind!=="settlement"&&draft.kind!=="protected"&&<div className="flex gap-1">
      <Popover open={loreOpen} onOpenChange={setLoreOpen}><PopoverTrigger asChild><Button size="sm" variant={linked?"secondary":"outline"} className="min-h-9 min-w-0 flex-1 justify-start text-xs" disabled={busy}><Link2 className="size-3.5 shrink-0"/><span className="truncate">{linked?.name??"Use existing lore"}</span></Button></PopoverTrigger><PopoverContent className="w-72 max-w-[calc(100vw-1rem)] p-2 space-y-1" collisionPadding={8} side="top">
        <label className="flex items-center gap-1 rounded border px-2"><Search className="size-4 shrink-0"/><input aria-label="Search placement lore" placeholder="Search lore" className="min-h-10 w-full bg-transparent text-sm outline-none" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <div className="max-h-[28dvh] overflow-y-auto">{matches.map(e=><button type="button" key={e.id} onClick={()=>{onChange({loreId:e.id});setLoreOpen(false);setQuery("");}} className="block min-h-10 w-full rounded px-2 py-1 text-left text-sm hover:bg-accent"><span className="block truncate">{e.name}</span><span className="text-xs text-muted-foreground">{e.type}</span></button>)}{!matches.length&&<p className="p-2 text-xs text-muted-foreground">No matching physical lore for this zone type. Change the type or describe a new item.</p>}</div>
      </PopoverContent></Popover>
      {linked&&<Button size="sm" variant="ghost" className="min-h-9 shrink-0 text-xs" onClick={()=>onChange({loreId:""})} disabled={busy}>New item</Button>}
   </div>}
   {draft.kind!=="protected"&&<Textarea className="min-h-9 resize-none text-xs" aria-label="Zone-specific render instructions" rows={1} maxLength={600} value={draft.brief} disabled={busy} placeholder={linked?"Optional instructions for this lore…":"Describe what to add here…"} onChange={e=>onChange({brief:e.target.value})}/>}
   <div className="flex items-center gap-1"><Button size="icon" variant={settings?"secondary":"ghost"} className="size-9 shrink-0" aria-label="Instructions & settings" aria-pressed={settings} onClick={()=>setSettings(v=>!v)}><Settings2 className="size-4"/></Button><Button size="sm" className="min-h-9 flex-1" disabled={!valid||busy} onClick={()=>onSave(false)}>{busy?"Saving…":"Save"}</Button><Button size="sm" className="min-h-9 flex-1 px-2" variant="outline" disabled={!valid||busy||draft.locked||draft.kind==="protected"} onClick={()=>onSave(true)}>Save &amp; render</Button><Button size="icon" variant="ghost" className="size-9 shrink-0" aria-label="Clear drawing" disabled={busy||!drawing} onClick={onReset}><Trash2 className="size-4"/></Button></div>
   {settings&&<div className="space-y-2 border-t pt-2"><p className="text-xs text-muted-foreground">{zoneRole(draft.kind,scale,span)}. {draft.shape==="brush"?"Paint directly on the map; multiple strokes can be saved together.":"Draw the shape on the map."}</p>
    <label className="block text-xs">Density {draft.density}%<input className="w-full" type="range" min={0} max={100} value={draft.density} disabled={busy} onChange={e=>onChange({density:Number(e.target.value)})}/></label>
    <label className="block text-xs">Feather edges {draft.feather}%<input className="w-full" type="range" min={0} max={50} value={draft.feather} disabled={busy} onChange={e=>onChange({feather:Number(e.target.value)})}/></label>
    <label className="flex gap-2 text-xs"><input type="checkbox" checked={draft.locked||draft.kind==="protected"} disabled={busy||draft.kind==="protected"} onChange={e=>onChange({locked:e.target.checked})}/>Protect this artwork</label>
    <label className="flex gap-2 text-xs"><input type="checkbox" checked={draft.promote} disabled={busy||draft.locked} onChange={e=>onChange({promote:e.target.checked})}/>Offer instructions to parent</label></div>}
  </>}
  {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </section>;
}
