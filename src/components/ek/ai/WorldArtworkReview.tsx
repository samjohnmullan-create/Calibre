import { useEffect, useState } from "react";
import { inspectMapImage } from "@/lib/ek/ai/map-image-review";
import {blocksPlannedArtwork,type ArtworkPlanReview} from "@/lib/ek/world-artwork-review";
import type { WorldPlan } from "@/lib/ek/world-plan";
import type { ProposedRegion } from "@/lib/ek/world-regions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {Layers} from "lucide-react";
import {LayerVisibilityList} from "@/components/ek/atlas/LayerVisibilityList";
import type {AtlasVisibilityItem} from "@/lib/ek/atlas-display";
import {namedAreaLayerLabels,namedLayerForArea} from "@/lib/ek/atlas-named-geography";
import type {NamedRegion} from "@/lib/ek/atlas-named-geography-schema";

const namedKey=(a:NamedRegion)=>"named:"+namedLayerForArea(a);
const politicalLayer=(a:NamedRegion)=>["state","political","administrative","disputed","historical"].includes(namedLayerForArea(a));
export function WorldArtworkReview({ src, plan, regions=[], globe, reviewed, onReviewed, busy, onAcceptArtwork, onAcceptPlan, physical=false, onRecover, onConstrain, nativeArtwork,strictGeography=false,onOriginal }: {
  src: string; plan: WorldPlan; regions?: ProposedRegion[]; globe: boolean; reviewed: boolean; onReviewed: (value: boolean) => void; busy: boolean; onAcceptArtwork:()=>void; onAcceptPlan:()=>void; physical?:boolean; onRecover?:()=>void; onConstrain?:()=>void; nativeArtwork?:{width:number;height:number;requested:string;artist:string};strictGeography?:boolean;onOriginal?:()=>void;
}) {
  const [snapshot,setResult]=useState<{src:string;plan:WorldPlan;report:ArtworkPlanReview}|null>(null);
  const result=snapshot?.src===src&&snapshot.plan===plan?snapshot.report:null;
  const mismatch=!physical&&blocksPlannedArtwork(result,strictGeography);
  const planReady=physical||!!result&&!mismatch;
  const [error,setError]=useState("");
  const [layers,setLayers]=useState<string[]>([]);
  const named=plan.generationOverlays?.namedGeography;
  const items:AtlasVisibilityItem[]=[];
  if(plan.landmasses?.length)items.push({id:"coastlines",label:"Coastlines",group:"Physical overlays",color:"#f8fafc"});
  if(plan.elevation.peaks.length||plan.elevation.ridges.length||plan.elevation.plateaus.length)items.push({id:"terrain",label:"Mountains & elevation",group:"Physical overlays",color:"#fbbf24"});
  if(plan.rivers.length||plan.lakes.length)items.push({id:"water",label:"Rivers & lakes",group:"Physical overlays",color:"#38bdf8"});
  if(plan.biomes.length)items.push({id:"biomes",label:"Biomes",group:"Physical overlays",color:"#4ade80"});
  if(regions.length)items.push({id:"regions",label:"Proposed natural regions",group:"Physical overlays",color:"#fff5d5",count:regions.length});
  if(named?.continents.length)items.push({id:"named:continents",label:"Named continents",group:"Named geography",color:"#ffe9b0",count:named.continents.length});
  for(const a of named?.areas??[]){const id=namedKey(a),existing=items.find(i=>i.id===id);if(existing){existing.count=(existing.count??0)+1;continue;}items.push({id,label:namedAreaLayerLabels[namedLayerForArea(a)],group:politicalLayer(a)?"Political & historical":"Named geography",color:politicalLayer(a)?"#fca5a5":a.kind==="marine"?"#38bdf8":a.kind==="subsurface"?"#d8b4fe":"#fde68a",count:1});}
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let live=true;
    setResult(null);setError("");
    void (async()=>{
      try{
        const {report}=await inspectMapImage(src,plan,globe);
        if(live)setResult({src,plan,report});
      }catch{if(live)setError("The automatic artwork check could not run. Retry it or use the geography-locked terrain map before attaching world data.");}
    })();
    return()=>{live=false;};
  },[src,plan,globe,attempt]);
  const issue=(kind:string,index:number)=>!physical&&result?.issues.some(i=>i.kind===kind&&i.index===index);
  const points=(p:[number,number][])=>p.map(([x,y])=>`${x*1000},${y*1000}`).join(" ");
  return <section className="min-w-0 space-y-3 p-3">
    <div><h3 className="font-medium">Review the artwork against its world plan</h3><p className="mt-1 text-xs text-muted-foreground">Overlays mark proposed positions, not terrain measured from the finished image. On acceptance, Atlas records the physical layer dependencies separately from the image. Natural regions remain editable proposals; political borders, settlements and trade routes are separate overlays.</p></div>
    {mismatch&&<div role="alert" className="space-y-2 rounded-lg border border-destructive/50 p-3 text-sm"><strong className="text-destructive">Artwork does not match this world</strong><p>Estimated coastline overlap: {result?.landOverlap===null||result?.landOverlap===undefined?"inconclusive":Math.round(result.landOverlap*100)+"%"}. {result?.earthSubstitution?"The image resembles Earth rather than the approved fictional world.":"Too low to safely attach these regions, rivers or terrain."} The approved geographical data has not been changed. Keep the plan and replace the artwork, or use the geography-locked map.</p></div>}
    {nativeArtwork&&<p className="text-xs text-muted-foreground">{nativeArtwork.artist} · {nativeArtwork.width.toLocaleString()} × {nativeArtwork.height.toLocaleString()} native pixels. Requested: {nativeArtwork.requested}. No procedural repaint or resolution enlargement.</p>}
    {onOriginal&&<Button type="button" variant="outline" className="w-full min-h-11" disabled={busy} onClick={onOriginal}>Return to original AI artwork · free</Button>}
    {onRecover&&<Button type="button" size="sm" className="min-h-11 w-full" variant={mismatch?"default":"outline"} disabled={busy||physical} onClick={onRecover}>{physical?"Geography-locked terrain selected":"Render geography-locked layered map · free"}</Button>}
    {onConstrain&&<Button type="button" size="sm" className="min-h-11 w-full whitespace-normal" variant="outline" disabled={busy} onClick={onConstrain}>Procedural geography with AI texture · free</Button>}
    {physical&&<p className="text-xs text-muted-foreground">Rendered directly from the saved geographical plan. Exact land, lakes and river paths are composited from data. Optional AI texture contributes limited local contrast only; it cannot move the land mask. Review the underlying plan for geological consistency.</p>}
    <div className="flex items-center justify-between gap-2">
      <p className="text-xs text-muted-foreground">Inspect individual layers over the original artwork.</p>
      <Button type="button" size="sm" variant="outline" disabled={!layers.length} onClick={()=>setLayers([])}>Hide all overlays</Button>
    </div>
    <details className="rounded border p-2"><summary className="flex cursor-pointer list-none items-center gap-2 py-1 text-sm font-medium"><Layers className="size-4"/> Map layers <span className="ml-auto text-xs text-muted-foreground">{items.filter(i=>layers.includes(i.id)).length} / {items.length} visible</span><span aria-hidden>▾</span></summary><div className="mt-2"><LayerVisibilityList items={items} selected={layers} onChange={setLayers}/></div></details>
    <div className="relative overflow-hidden rounded-lg border bg-canvas">
      <img src={src} alt="Generated map for geography review" className="block h-auto w-full" />
      <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-label="Proposed terrain overlay">
        {layers.includes("named:continents")&&plan.generationOverlays?.namedGeography?.continents.map(c=><polygon key={"nc"+c.anchor} points={points(c.geometry)} fill="none" stroke="#ffe9b0" strokeWidth={2} vectorEffect="non-scaling-stroke"/>)}
        {plan.generationOverlays?.namedGeography?.areas.filter(a=>layers.includes(namedKey(a))).map(a=><polygon key={a.entryId} points={points(a.geometry)} fill="none" stroke={politicalLayer(a)?"#fca5a5":a.kind==="marine"?"#38bdf8":a.kind==="subsurface"?"#d8b4fe":"#fde68a"} strokeWidth={1.5} strokeDasharray={a.kind==="subsurface"?"4 3":undefined} vectorEffect="non-scaling-stroke"/>)}
        {layers.includes("regions")&&regions.map(r=><polygon key={r.label} points={points(r.geometry)} fill="#fff5d50d" stroke="#fff5d5" strokeDasharray="7 5" strokeWidth={2} vectorEffect="non-scaling-stroke"/>)}
        {layers.includes("coastlines")&&plan.landmasses?.map((ring,i)=><polygon key={i} points={points(ring)} fill="none" stroke="#f8fafc" strokeDasharray="5 3" strokeWidth={1.5} vectorEffect="non-scaling-stroke"/>)}
        {layers.includes("biomes")&&plan.biomes.map((b,i)=><polygon key={i} points={points(b.pts)} fill={issue("biome",i)?"#ef444444":"#22c55e33"} stroke={issue("biome",i)?"#ef4444":"#4ade80"} strokeWidth={1.5} vectorEffect="non-scaling-stroke"/>)}
        {layers.includes("terrain")&&plan.elevation.plateaus.map((p,i)=><polygon key={i} points={points(p.pts)} fill="#eab30844" stroke={issue("plateau",i)?"#ef4444":"#facc15"} strokeWidth={2} vectorEffect="non-scaling-stroke"/>)}
        {layers.includes("terrain")&&plan.elevation.ridges.map((r,i)=><polyline key={i} points={points(r.pts)} fill="none" stroke={issue("ridge",i)?"#ef4444":"#fbbf24"} strokeWidth={2.5} vectorEffect="non-scaling-stroke"/>)}
        {layers.includes("water")&&plan.lakes.map((l,i)=><polygon key={i} points={points(l.pts)} fill="#38bdf855" stroke="#7dd3fc" strokeWidth={1.5} vectorEffect="non-scaling-stroke"/>)}
        {layers.includes("water")&&plan.rivers.map((r,i)=><polyline key={i} points={points(r.pts)} fill="none" stroke={issue("river",i)?"#ef4444":"#38bdf8"} strokeWidth={2} vectorEffect="non-scaling-stroke"/>)}
        {layers.includes("terrain")&&plan.elevation.peaks.map((p,i)=><circle key={i} cx={p.x*1000} cy={p.y*1000} r={5} fill={issue("peak",i)?"#ef4444":"#facc15"} stroke="#111827" strokeWidth={1.5} vectorEffect="non-scaling-stroke"/>)}
      </svg>
    </div>
    {plan.generationOverlays?.namedGeography&&<p className="text-xs text-muted-foreground">{plan.generationOverlays.namedGeography.continents.length} reviewed continent outlines and {plan.generationOverlays.namedGeography.areas.length} named geographic regions will import as separate lore-linked features, including marine and subsurface regions. They are not painted into the base artwork.</p>}
    {!!plan.generationOverlays?.lorePlacements?.items.length&&<p className="text-xs text-muted-foreground">{plan.generationOverlays.lorePlacements.items.length} approved existing-lore placements, including local-year validity, will be saved independently of the artwork.</p>}
    {!!plan.generationOverlays?.development?.length&&<p className="text-xs text-muted-foreground">{plan.generationOverlays.development.length} approved resource, settlement and route proposals will import as separate editable layers, not new lore entries.</p>}
    {regions.length>0&&<p className="text-xs text-muted-foreground">{regions.length} proposed geographic regions will be saved as editable dashed areas when you accept the map and world data. They are not political borders.</p>}
    {!result&&!error&&<p role="status" className="text-xs text-muted-foreground">Checking land and water alignment…</p>}
    {error&&<div role="status" className="text-xs text-muted-foreground">{error} <button type="button" className="underline" onClick={()=>setAttempt(n=>n+1)}>Retry</button></div>}
    {result&&!physical&&<div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded border p-2"><p className="text-muted-foreground">Detected land</p><strong>{Math.round(result.landFraction*100)}%</strong></div>
        <div className="rounded border p-2"><p className="text-muted-foreground">Central land coverage</p><strong>{Math.round(result.centralLandFraction*100)}%</strong></div>
      </div>
      {result.plannedLandFraction!==null&&<p className="text-xs">Planned land coverage: <strong>{Math.round(result.plannedLandFraction*100)}%</strong></p>}
      {result.landOverlap!==null&&<p className="text-xs">Estimated planned-land overlap: <strong>{Math.round(result.landOverlap*100)}%</strong>{result.lakeWaterShare!==null?" · Lake water retention: "+Math.round(result.lakeWaterShare*100)+"%":""}</p>}
      <p className="text-xs text-muted-foreground">Colour-based estimates of the rectangular image, not measured planetary area. Unusual art styles can confuse the detector.</p>
      <details className="rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Review notes ({result.issues.length+result.warnings.length})</summary>
        {result.issues.length+result.warnings.length?<ul className="mt-2 space-y-1 text-xs">{[...result.warnings,...result.issues.map(i=>i.message)].map((message,i)=><li key={i}>{message}</li>)}</ul>:<p className="mt-2 text-xs text-muted-foreground">No obvious land-mask or plan consistency warnings. This does not verify the actual mountain heights.</p>}
      </details>
    </div>}
    <label className={cn("flex items-start gap-2 rounded-md border p-3 text-sm",reviewed&&"border-primary")}>
      <input type="checkbox" className="mt-0.5 size-4" checked={reviewed&&planReady} disabled={busy||!planReady} onChange={e=>onReviewed(e.target.checked)} />
      <span>I have inspected the proposed positions and want to keep the world data with this artwork.</span>
    </label>
    <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" className="min-h-11 flex-1" disabled={busy} onClick={onAcceptArtwork}>Use artwork only</Button><Button type="button" className="min-h-11 flex-1" disabled={busy||!reviewed||!planReady} onClick={onAcceptPlan}>Use map &amp; world data</Button></div>
  </section>;
}
