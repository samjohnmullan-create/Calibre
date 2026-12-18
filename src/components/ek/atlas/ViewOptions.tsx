import { useIsMobile } from "@/hooks/use-mobile";
import { useSyncExternalStore } from "react";
import { Grid3x3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { fmtDist } from "@/lib/ek/distance";
import { colLabel, type MapGrid } from "@/lib/ek/map-grid";
import { UNCHARTED_COLOUR, type MapViewPrefs } from "@/lib/ek/map-view";
import { cn } from "@/lib/utils";

const QUERY = "(prefers-reduced-motion: reduce)";
/** True when the device asks for less motion; the live sky then stays off. */
export function usePrefersReducedMotion() {
  return useSyncExternalStore(
    (notify) => { const m = window.matchMedia(QUERY); m.addEventListener("change", notify); return () => m.removeEventListener("change", notify); },
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}

function Row({ id, label, hint, checked, disabled, onChange }: { id: string; label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label htmlFor={id} className={cn("grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded px-1 text-sm", disabled && "opacity-50")}>
      <span className="min-w-0">{label}{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}

/** Grid and live-sky switches for the map viewer. These are personal viewing options, not map data. */
export function ViewOptions({ view, onChange, grid, cellKm, parentName, reducedMotion, indoors, embedded=false }: {
  view: MapViewPrefs; onChange: (patch: Partial<MapViewPrefs>) => void; grid: MapGrid; cellKm: number | null; parentName: string | null; reducedMotion: boolean; indoors: boolean; embedded?:boolean;
}) {
  const skyOff = reducedMotion || indoors;
  // The map toolbar runs along the top on phones, so the panel opens beneath it instead of beside it.
  const mobile = useIsMobile();
  const content=<div className="space-y-1">
        <Row id="view-relief" label="Elevation shading" checked={view.relief} onChange={(relief) => onChange({ relief })}
          hint="Show saved heights on the map, in Draw and in Stamps. Tap land or hover to read its elevation on the map." />
        <p className="eyebrow mt-3 border-t pt-3">Reference grid</p>
        <Row id="view-grid" label="Show grid" checked={view.grid} onChange={(grid) => onChange({ grid })}
          hint={`Columns A–${colLabel(grid.cols - 1)}, rows 1–${grid.rows}${cellKm ? ` · each square about ${fmtDist(cellKm)} across` : ""}`} />
        {parentName && <Row id="view-parent-grid" label={`Show ${parentName}'s squares`} hint="Dashed guides from the wider map" checked={view.parentGrid} disabled={!view.grid} onChange={(parentGrid) => onChange({ parentGrid })} />}
        <p className="eyebrow mt-3 border-t pt-3">Live sky</p>
        <Row id="view-sky" label="Animate the sky" checked={view.sky && !skyOff} disabled={skyOff} onChange={(sky) => onChange({ sky })} />
        <Row id="view-clouds" label="Clouds" hint="Moving weather systems, with cloud formation over saved mountain ranges" checked={view.clouds} disabled={!view.sky || skyOff} onChange={(clouds) => onChange({ clouds })} />
        <Row id="view-birds" label="Birds" hint="Flocks appear when you zoom in" checked={view.birds} disabled={!view.sky || skyOff} onChange={(birds) => onChange({ birds })} />
        <Row id="view-weather" label="Regional weather" hint="Temperature-driven snowfall, fog and lore weather; no rain streaks" checked={view.weather} disabled={!view.sky || skyOff} onChange={(weather) => onChange({ weather })} />
        <p className="mt-2 text-xs text-muted-foreground">
          {reducedMotion ? "Your device asks for reduced motion, so the sky stays still." : indoors ? "This map is too close-up for sky effects." : "A display simulation based on accepted terrain where available; nothing is saved to the map, and it pauses while you draw."}
        </p>
  </div>;
  if(embedded)return content;
  return <Popover><PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label="Grid and sky" className={cn("h-11 w-11",view.grid&&"bg-primary/15 ring-1 ring-primary")}><Grid3x3/></Button></PopoverTrigger><PopoverContent side={mobile?"bottom":"right"} align="start" collisionPadding={8} className="max-h-[min(70dvh,var(--radix-popover-content-available-height))] w-72 max-w-[calc(100vw-1rem)] overflow-y-auto p-3">{content}</PopoverContent></Popover>;
}


// Keep artwork-only display controls beside the overlay list. Neither switch
// edits registered hydrology, child placement, or the generation reference.
export function ArtworkDisplayOptions({water,shading,uncharted,showUncharted,onChange}:{
  water?:boolean;shading?:boolean;uncharted:boolean;showUncharted:boolean;onChange:(patch:Partial<MapViewPrefs>)=>void;
}){
  return <div className="space-y-1 border-b pb-2 mb-2">
    {shading!==undefined&&<Row id="view-artwork-shading" label="Terrain & boundary shading" hint="Tint the finished artwork with elevation and area fills. Off keeps the artwork clear." checked={shading} onChange={artworkShading=>onChange({artworkShading})} />}
    {water!==undefined&&<Row id="view-painted-water" label="Painted water guide" checked={water} onChange={paintedWater=>onChange({paintedWater})} />}
    {showUncharted&&<Row id="view-uncharted" label="Uncharted background" checked={uncharted} onChange={uncharted=>onChange({uncharted})} />}
  </div>;
}
export function UnchartedBackground({width}:{width:number}){
  return <div aria-label="Uncharted background" className="pointer-events-none absolute inset-0 select-none" style={{background:UNCHARTED_COLOUR, color:"#a49b89"}}>
    {[18,50,82].map(x=>[23,67].map(y=><span key={x+"-"+y} className="absolute -translate-x-1/2 -translate-y-1/2 font-medium tracking-wider uppercase" style={{left:x+"%",top:y+"%",fontSize:Math.max(12,width*.009)}}>Uncharted</span>))}
  </div>;
}
