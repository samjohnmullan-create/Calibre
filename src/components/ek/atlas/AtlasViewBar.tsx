import { useEffect,useRef,useState } from "react";
import { ChevronDown,Map,Mountain,Thermometer,Leaf,Waves,Crown,Coins,Sparkles,ScrollText,SlidersHorizontal,Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover,PopoverContent,PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { EXTRA_ATLAS_VIEWS,PRIMARY_ATLAS_VIEWS,TERRAIN_VIEWS,isTerrainView,type AtlasView } from "@/lib/ek/atlas-view";

const labels={all:"All layers",political:"Political",elevation:"Elevation",temperature:"Climate",biomes:"Biomes",water:"Rivers",planning:"Planning",economy:"Economy",arcana:"Arcana",fog:"Fog of war"} satisfies Record<AtlasView,string>;
const icons={all:Map,political:Crown,elevation:Mountain,temperature:Thermometer,biomes:Leaf,water:Waves,planning:Compass,economy:Coins,arcana:Sparkles,fog:ScrollText};
export function AtlasViewBar({current,onChange,drafts,toolsOpen,onTools,compact=false}:{current:AtlasView;onChange:(v:AtlasView)=>void;drafts:{elevation:boolean;water:boolean};toolsOpen:boolean;onTools:()=>void;compact?:boolean}){
 const scroll=useRef<HTMLDivElement>(null);
 const [moreOpen,setMoreOpen]=useState(false);
 const extra=(EXTRA_ATLAS_VIEWS as readonly AtlasView[]).includes(current);
 useEffect(()=>{
  const rail=scroll.current;
  const selected=rail?.querySelector<HTMLElement>('[aria-pressed="true"]');
  if(rail&&selected){
   const r=rail.getBoundingClientRect(),b=selected.getBoundingClientRect();
   if(b.left<r.left)rail.scrollLeft-=r.left-b.left;
   else if(b.right>r.right)rail.scrollLeft+=b.right-r.right;
  }
 },[current]);
 const button=(v:AtlasView)=>{const Icon=icons[v],unsaved=v==="elevation"?drafts.elevation:v==="water"?drafts.water:false;
 return <Button key={v} type="button" variant="ghost" aria-pressed={current===v} aria-label={labels[v]+(unsaved?" (unsaved draft)":"")} onClick={()=>onChange(v)} className={cn("h-10 shrink-0 gap-1.5 px-2 text-xs",current===v?"bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground":"hover:bg-accent")}><Icon className="size-4"/>{labels[v]}{unsaved&&<span aria-hidden className="size-2 rounded-full bg-amber-400"/>}</Button>};
 return <div role="group" aria-label="Atlas views" className="flex min-w-0 max-w-full items-center gap-1 rounded-lg border bg-popover/95 p-1 shadow-panel backdrop-blur">
   <div ref={scroll} className={cn("flex min-w-0 gap-1 overflow-x-auto overscroll-x-contain",compact&&"hidden")}>{PRIMARY_ATLAS_VIEWS.map(button)}</div>
   <Popover open={moreOpen} onOpenChange={setMoreOpen}>
    <PopoverTrigger asChild><Button type="button" variant={extra?"default":"ghost"} aria-label={extra?"All map views · "+labels[current]:"All map views"} className="h-10 min-w-0 shrink gap-1 px-2 text-xs"><span className="truncate">{compact?labels[current]:extra?labels[current]:"Views"}</span><ChevronDown className="size-3"/></Button></PopoverTrigger>
    <PopoverContent align="end" className="max-h-[min(65dvh,var(--radix-popover-content-available-height))] w-52 max-w-[calc(100vw-1rem)] space-y-1 overflow-y-auto p-2">{[...PRIMARY_ATLAS_VIEWS,...EXTRA_ATLAS_VIEWS].map(v=>{const Icon=icons[v];return <Button key={v} type="button" variant={current===v?"secondary":"ghost"} className="h-11 w-full justify-start" onClick={()=>{onChange(v);setMoreOpen(false);}} aria-pressed={current===v}><Icon className="size-4"/>{labels[v]}{(v==="elevation"&&drafts.elevation||v==="water"&&drafts.water)&&<span className="ml-auto text-xs text-muted-foreground">Draft</span>}</Button>})}</PopoverContent>
   </Popover>
   {isTerrainView(current)&&<Button type="button" variant={toolsOpen?"secondary":"ghost"} aria-label={toolsOpen?"Minimise terrain tools":"Open terrain tools"} aria-expanded={toolsOpen} onClick={onTools} className="h-10 shrink-0 px-2"><SlidersHorizontal className="size-4"/><span className="hidden sm:inline">Tools</span></Button>}
 </div>;
}
export function GlobeViewShortcuts({onOpen,compact=false}:{onOpen:(view:AtlasView)=>void;compact?:boolean}){
 if(compact)return <Popover><PopoverTrigger asChild><Button type="button" variant="outline" className="min-h-11 gap-1">Flat map <ChevronDown className="size-3"/></Button></PopoverTrigger><PopoverContent align="start" className="w-56 space-y-1 p-2 max-h-[65dvh] overflow-y-auto"><p className="px-2 text-xs text-muted-foreground">Open the flat workspace</p>{(["all",...TERRAIN_VIEWS] as AtlasView[]).map(v=>{const Icon=icons[v];return <Button key={v} type="button" variant="ghost" className="min-h-11 w-full justify-start" onClick={()=>onOpen(v)}><Icon className="size-4"/>{v==="all"?"Flat map":labels[v]}</Button>})}</PopoverContent></Popover>;
 return <div role="group" aria-label="Open flat map view" className="mt-2 flex flex-wrap gap-1.5">
  <Button type="button" size="sm" variant="outline" className="min-h-10" onClick={()=>onOpen("all")}>Flat map</Button>
  {TERRAIN_VIEWS.map(v=>{const Icon=icons[v];return <Button key={v} type="button" size="sm" variant="outline" className="min-h-10" onClick={()=>onOpen(v)}><Icon className="size-3.5"/>{labels[v]}</Button>})}
 </div>;
}
