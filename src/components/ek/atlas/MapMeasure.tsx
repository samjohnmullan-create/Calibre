import { useState } from "react";
import { Grid3X3, Ruler, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { measureLength, measureArea, measureMap, metricGridPlan, type MeasureMode } from "@/lib/ek/atlas-measure";
import type { Pt, Rect } from "@/lib/ek/geometry";
import { useViewport } from "./MapViewport";

type ToolsProps = {
  spanKm: number | null; W:number; H:number; active:MeasureMode|null; disabled:boolean;
  grid:boolean; fixedKm:number|null; stepKm:number|null; projected:boolean; approximate:boolean;
  onMode:(mode:MeasureMode)=>void; onGrid:(v:boolean)=>void; onFixed:(v:number|null)=>void; onSetup:()=>void;
};
export function MapMeasureTools({spanKm,W,H,active,disabled,grid,fixedKm,stepKm,projected,approximate,onMode,onGrid,onFixed,onSetup}:ToolsProps){
  const [open,setOpen]=useState(false),[size,setSize]=useState(""),[unit,setUnit]=useState("km");
  const mapSize=measureMap([0,0],[1,1],spanKm,W,H);
  const requested=Number(size)/(unit==="m"?1000:1);
  const valid=Number.isFinite(requested)&&requested>0;
  return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild>
    <Button variant="ghost" size="icon" aria-label="Ruler and measured grid" title="Ruler and measured grid" aria-pressed={!!active||grid} className={cn("h-11 w-11", (active||grid)&&"bg-primary/15 text-primary ring-1 ring-primary")}><Ruler className="size-5"/></Button>
  </PopoverTrigger><PopoverContent side="left" align="end" collisionPadding={8} className="w-72 max-w-[calc(100vw-1rem)] max-h-[70dvh] space-y-3 overflow-y-auto p-3">
    <h3 className="font-medium text-sm">Measure map</h3>
    {mapSize?<div className="text-xs text-muted-foreground">Map: {measureLength(mapSize.widthKm)} × {measureLength(mapSize.heightKm)} · {measureLength(mapSize.widthKm/W)} per image pixel
      {(projected||approximate)&&<p>{projected?"Flat-map projected distances, not spherical distances.":"Inherited scale; map alignment is approximate."}</p>}</div>
      :<div className="space-y-1"><p className="text-xs text-muted-foreground">Set the map's physical width to measure real distances. No estimated scale is used.</p><Button variant="outline" size="sm" className="min-h-10 w-full" disabled={disabled} onClick={()=>{setOpen(false);onSetup();}}>Map setup &amp; scale</Button></div>}
    <div className="grid grid-cols-2 gap-1.5">
      <Button size="sm" variant={active==="ruler"?"secondary":"outline"} disabled={!mapSize||disabled} className="min-h-11" onClick={()=>{onMode("ruler");setOpen(false);}}><Ruler className="size-4"/>Ruler</Button>
      <Button size="sm" variant={active==="box"?"secondary":"outline"} disabled={!mapSize||disabled} className="min-h-11" onClick={()=>{onMode("box");setOpen(false);}}><Square className="size-4"/>Measure box</Button>
    </div>
    <label className="flex min-h-11 items-center justify-between gap-2 border-t pt-2 text-sm"><span className="flex items-center gap-1"><Grid3X3 className="size-4"/>Measured grid</span><Switch aria-label="Show measured grid" checked={grid} disabled={!mapSize&&!grid} onCheckedChange={onGrid}/></label>
    <div className="space-y-1.5 text-xs">
      <p className="text-muted-foreground">{stepKm?measureLength(stepKm)+" × "+measureLength(stepKm)+" squares":"Physical scale required"}{fixedKm===null?" · Auto spacing": " · Fixed spacing"}</p>
      <Button size="sm" variant={fixedKm===null?"secondary":"outline"} disabled={!mapSize} className="min-h-10 w-full" onClick={()=>onFixed(null)}>Automatic spacing</Button>
      <form className="flex flex-wrap gap-1" onSubmit={e=>{e.preventDefault();if(valid&&mapSize){onFixed(requested);if(!grid)onGrid(true);}}}>
        <input aria-label="Grid square size" type="number" min="0" step="any" inputMode="decimal" value={size} onChange={e=>setSize(e.target.value)} placeholder="Square size" className="min-h-10 min-w-0 flex-1 rounded border bg-background px-2 text-sm"/>
        <select aria-label="Grid size unit" value={unit} onChange={e=>setUnit(e.target.value)} className="min-h-10 rounded border bg-background px-1.5"><option value="km">km</option><option value="m">m</option></select>
        <Button size="sm" type="submit" variant="outline" disabled={!valid||!mapSize} className="min-h-10">Set</Button>
      </form>
      <p className="text-muted-foreground">Grid squares are measured on the map, not the screen. Edge squares may be cut off.</p>
    </div>
  </PopoverContent></Popover>;
}
export function MeasureReadout({mode,points,hover,spanKm,W,H,projected,onClear,onClose}:{mode:MeasureMode;points:Pt[];hover:Pt|null;spanKm:number|null;W:number;H:number;projected:boolean;onClear:()=>void;onClose:()=>void}){
  const end=points[1]??hover, m=points[0]&&end?measureMap(points[0],end,spanKm,W,H):null;
  const hint=points.length===0?"Tap a start point":points.length===1?(mode==="box"?"Tap the opposite corner":"Tap the end point"):"Tap again to start a new measurement";
  return <section aria-label="Map measurement" className="absolute inset-x-2 top-2 z-30 mx-auto max-w-sm rounded-lg border bg-popover/95 p-2 shadow-panel">
    <div className="flex items-center gap-2"><div className="min-w-0 flex-1"><p className="font-medium text-sm">{mode==="ruler"?"Ruler":"Measure box"}{m&&mode==="ruler"?" · "+measureLength(m.distanceKm):""}</p>
      {m&&mode==="box"&&<p role="status" className="text-sm tabular-nums">{measureLength(m.widthKm)} × {measureLength(m.heightKm)} · {measureArea(m.areaKm2)}</p>}
      <p className="text-xs text-muted-foreground">{hint}{projected?" · projected map":""}</p>
    </div>{points.length>0&&<Button variant="ghost" size="sm" className="min-h-10" onClick={onClear}>Clear</Button>}<Button variant="ghost" size="icon" className="size-10" aria-label="Close measurement" onClick={onClose}><X className="size-4"/></Button></div>
  </section>;
}
const ink={fill:"white",stroke:"rgba(0,0,0,.9)",style:{paintOrder:"stroke" as const}};
export function MeasureOverlay({mode,points,hover,spanKm}:{mode:MeasureMode;points:Pt[];hover:Pt|null;spanKm:number|null}){
 const {W,H,k}=useViewport();
 const a=points[0],b=points[1]??hover,s=1/Math.max(k,.0001);
 if(!a)return null;
 const m=b?measureMap(a,b,spanKm,W,H):null;
 const x=a[0]*W,y=a[1]*H,x2=b?b[0]*W:x,y2=b?b[1]*H:y;
 const label=m?(mode==="ruler"?measureLength(m.distanceKm):measureLength(m.widthKm)+" × "+measureLength(m.heightKm)):null;
 return <g pointerEvents="none" aria-label={mode==="ruler"?"Measured line":"Measured rectangle"}>
   {m&&mode==="box"&&<rect x={Math.min(x,x2)} y={Math.min(y,y2)} width={Math.abs(x2-x)} height={Math.abs(y2-y)} fill="#fde68a" fillOpacity={.10} stroke="#fbbf24" strokeWidth={2} vectorEffect="non-scaling-stroke"/>}
   {m&&mode==="ruler"&&<><line x1={x} y1={y} x2={x2} y2={y2} stroke="black" strokeWidth={5} strokeOpacity={.55} vectorEffect="non-scaling-stroke"/><line x1={x} y1={y} x2={x2} y2={y2} stroke="#fde68a" strokeWidth={2.5} vectorEffect="non-scaling-stroke"/></>}
   <circle cx={x} cy={y} r={5*s} fill="#fbbf24" stroke="black" strokeWidth={1.5*s}/>{m&&<circle cx={x2} cy={y2} r={5*s} fill="#fbbf24" stroke="black" strokeWidth={1.5*s}/>}
   {label&&<text x={(x+x2)/2} y={(y+y2)/2-10*s} textAnchor="middle" fontWeight={700} fontSize={12*s} strokeWidth={4*s} {...ink}>{label}</text>}
 </g>;
}
export function MetricGridOverlay({spanKm,stepKm,visible}:{spanKm:number;stepKm:number;visible:Rect|null}){
 const {W,H,k}=useViewport(),g=metricGridPlan(spanKm,W,H,k,stepKm,visible);
 if(g?.status!=="ready")return null;
 const s=1/k,p=g.x.lines.map(x=>"M"+x+" 0V"+H).join("")+g.y.lines.map(y=>"M0 "+y+"H"+W).join("");
 return <g pointerEvents="none" aria-label={"Measured grid "+measureLength(stepKm)+" squares"}>
   <path d={p} fill="none" stroke="black" strokeOpacity={.45} strokeWidth={3} vectorEffect="non-scaling-stroke"/>
   <path d={p} fill="none" stroke="#fef3c7" strokeOpacity={.75} strokeWidth={1} vectorEffect="non-scaling-stroke"/>
   {g.x.cells.length*g.y.cells.length<=100&&g.x.cells.flatMap(([a,b],i)=>g.y.cells.map(([c,d],j)=>
    (b-a)*k>=90&&(d-c)*k>=40?<text key={i+":"+j} x={(a+b)/2} y={(c+d)/2} textAnchor="middle" dominantBaseline="middle" fontSize={11*s} strokeWidth={3*s} {...ink}>{measureLength((b-a)*g.kmPerImagePx)} × {measureLength((d-c)*g.kmPerImagePx)}</text>:null))}
 </g>;
}
