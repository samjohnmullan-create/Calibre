import { useEffect, useState } from "react";
import { inspectMapImage } from "@/lib/ek/ai/map-image-review";
import {blocksPlannedArtwork,guidedArtworkFailure,type ArtworkPlanReview} from "@/lib/ek/world-artwork-review";
import type { WorldPlan } from "@/lib/ek/world-plan";
import type { ProposedRegion } from "@/lib/ek/world-regions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {ArrowRight,Layers} from "lucide-react";
import {LayerVisibilityList} from "@/components/ek/atlas/LayerVisibilityList";
import type {AtlasVisibilityItem} from "@/lib/ek/atlas-display";
import {namedAreaLayerLabels,namedLayerForArea} from "@/lib/ek/atlas-named-geography";
import type {NamedRegion} from "@/lib/ek/atlas-named-geography-schema";
import type {NamedWorldImport} from "@/lib/ek/atlas-named-world-import";

const namedKey=(a:NamedRegion)=>"named:"+namedLayerForArea(a);
const politicalLayer=(a:NamedRegion)=>["state","political","administrative","disputed","historical"].includes(namedLayerForArea(a));
export function WorldArtworkReview({ src, plan, regions=[], globe, reviewed, onReviewed, busy, onAcceptArtwork, onAcceptPlan, physical=false, onRecover, onConstrain, nativeArtwork,strictGeography=false,onOriginal,onTraceArtwork,traceCandidate,onAdoptArtwork,onCancelTrace,namedCoverage,onBlendBiomes,biomeEdgesBlended=false }: {
  src: string; plan: WorldPlan; regions?: ProposedRegion[]; globe: boolean; reviewed: boolean; onReviewed: (value: boolean) => void; busy: boolean; onAcceptArtwork:()=>void; onAcceptPlan:()=>void; physical?:boolean; onRecover?:()=>void; onConstrain?:()=>void; nativeArtwork?:{width:number;height:number;requested:string;artist:string};strictGeography?:boolean;onOriginal?:()=>void;onTraceArtwork?:()=>void;traceCandidate?:[number,number][][];onAdoptArtwork?:()=>void;onCancelTrace?:()=>void;namedCoverage?:Pick<NamedWorldImport,"linkedIdentities"|"linkedFeatures"|"featureCount"|"omitted"|"unassignedOutlines">;onBlendBiomes?:()=>void;biomeEdgesBlended?:boolean;
}) {
  const [snapshot,setResult]=useState<{src:string;plan:WorldPlan;report:ArtworkPlanReview}|null>(null);
  const result=snapshot?.src===src&&snapshot.plan===plan?snapshot.report:null;
  const mismatch=!physical&&!!result&&(strictGeography?!!guidedArtworkFailure(result):blocksPlannedArtwork(result));
  const planReady=physical||!!result&&!mismatch;
  const [error,setError]=useState("");
  const [layers,setLayers]=useState<string[]>([]);
  const named=plan.generationOverlays?.namedGeography,sites=plan.generationOverlays?.namedSites,routes=plan.generationOverlays?.namedRoutes,water=plan.generationOverlays?.namedWater;
  const matchedWater=water?.items.filter(i=>i.shapes.length)??[];
  const routeLines=routes?.items.filter(r=>r.geometry)??[];
  const placed=sites?.items.filter(s=>s.point)??[];
  const items:AtlasVisibilityItem[]=[];
  if(plan.landmasses?.length)items.push({id:"coastlines",label:"Coastlines",group:"Physical overlays",color:"#f8fafc"});
  if(plan.elevation.peaks.length||plan.elevation.ridges.length||plan.elevation.plateaus.length)items.push({id:"terrain",label:"Mountains & elevation",group:"Physical overlays",color:"#fbbf24"});
  if(plan.rivers.length||plan.lakes.length)items.push({id:"water",label:"Rivers & lakes",group:"Physical overlays",color:"#38bdf8"});
  if(plan.biomes.length)items.push({id:"biomes",label:"Biomes",group:"Physical overlays",color:"#4ade80"});
  if(regions.length)items.push({id:"regions",label:"Proposed natural regions",group:"Physical overlays",color:"#fff5d5",count:regions.length});
  if(named?.continents.length)items.push({id:"named:continents",label:"Named continents",group:"Named geography",color:"#ffe9b0",count:named.continents.length});
  for(const a of named?.areas??[]){const id=namedKey(a),existing=items.find(i=>i.id===id);if(existing){existing.count=(existing.count??0)+1;continue;}items.push({id,label:namedAreaLayerLabels[namedLayerForArea(a)],group:politicalLayer(a)?"Political & historical":"Named geography",color:politicalLayer(a)?"#fca5a5":a.kind==="marine"?"#38bdf8":a.kind==="subsurface"?"#d8b4fe":"#fde68a",count:1});}
  if(placed.some(s=>s.environment==="surface"))items.push({id:"sites:surface",label:"Named settlements & landmarks",group:"Named places",color:"#e3b057",count:placed.filter(s=>s.environment==="surface").length});
  if(placed.some(s=>s.environment==="subsurface"))items.push({id:"sites:subsurface",label:"Underground sites",group:"Named places",color:"#d8b4fe",count:placed.filter(s=>s.environment==="subsurface").length});
  if(routeLines.some(r=>r.mode==="land"))items.push({id:"routes:land",label:"Named roads",group:"Named places",color:"#b08850",count:routeLines.filter(r=>r.mode==="land").length});
  if(routeLines.some(r=>r.mode==="sea"))items.push({id:"routes:sea",label:"Named sea routes",group:"Named places",color:"#4a8fd1",count:routeLines.filter(r=>r.mode==="sea").length});
  if(matchedWater.length)items.push({id:"named:water",label:"Named rivers & lakes",group:"Named geography",color:"#38bdf8",count:matchedWater.length});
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
  return <section className="min-w-0 space-y-3" aria-label="Review map artwork">
    <div><h3 className="font-display text-xl">Review your map</h3><p className="mt-1 text-sm text-muted-foreground">Check the artwork and its geography, then continue to the map details to save it in Atlas.</p></div>
    {nativeArtwork&&<p className="text-xs text-muted-foreground">{nativeArtwork.artist} · {nativeArtwork.width.toLocaleString()} × {nativeArtwork.height.toLocaleString()} native pixels</p>}
    <div className="relative overflow-hidden rounded-lg border bg-canvas">
      <img src={src} alt="Generated map for geography review" className="block h-auto w-full" />
      <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-label="Proposed terrain overlay">
        {layers.includes("named:water")&&matchedWater.flatMap(i=>i.shapes.map(s=>{const shape=(i.kind==="lake"?plan.lakes:plan.rivers)[s.index];if(!shape)return null;return i.kind==="lake"?<polygon key={i.entryId+":"+s.index} points={points(shape.pts)} fill="#38bdf833" stroke="#bae6fd" strokeWidth={2} vectorEffect="non-scaling-stroke"><title>{i.name}</title></polygon>:<polyline key={i.entryId+":"+s.index} points={points(shape.pts)} fill="none" stroke="#7dd3fc" strokeWidth={2.5} vectorEffect="non-scaling-stroke"><title>{i.name}</title></polyline>;}))}
        {routeLines.filter(r=>layers.includes("routes:"+r.mode)).map(r=><polyline key={r.entryId} points={points(r.geometry!)} fill="none" stroke={r.mode==="sea"?"#60a5fa":"#d6ac6a"} strokeWidth={1.5} strokeDasharray={r.mode==="sea"?"5 3":undefined} vectorEffect="non-scaling-stroke"><title>{r.name}</title></polyline>)}
        {placed.filter(s=>layers.includes("sites:"+s.environment)).map(s=><circle key={s.entryId} cx={s.point![0]*1000} cy={s.point![1]*1000} r={3} fill={s.environment==="surface"?"#e3b057":"#d8b4fe"} stroke="#17232d" strokeWidth={1} vectorEffect="non-scaling-stroke"><title>{s.name}</title></circle>)}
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
        {traceCandidate?.map((ring,i)=><polygon key={"trace"+i} points={points(ring)} fill="#34d39918" stroke="#34d399" strokeWidth={2} vectorEffect="non-scaling-stroke"/>)}
      </svg>
    </div>
    {traceCandidate&&<div className="space-y-2 rounded-lg border p-3 text-sm"><strong>New coastline candidate</strong><p className="text-muted-foreground">Green outlines are traced from the artwork. Inland water is reviewed separately in Hydrology. Check every coastline, island and polar area before starting the new draft.</p><Button type="button" className="min-h-11 w-full whitespace-normal" disabled={busy||!onAdoptArtwork} onClick={onAdoptArtwork}>Start new draft from this trace</Button><Button type="button" variant="ghost" className="min-h-10 w-full" disabled={busy} onClick={onCancelTrace}>Cancel trace</Button></div>}
    {mismatch&&!traceCandidate&&<div role="alert" className="space-y-2 rounded-lg border border-destructive/50 p-3 text-sm"><strong className="text-destructive">Artwork differs from approved geography</strong><p>{result?.earthSubstitution?"The image resembles Earth rather than the approved fictional world.":"The original image is not aligned closely enough to safely reuse the existing geographic data."} Your approved data has not changed.</p>{result?.landOverlap!==null&&result?.landOverlap!==undefined&&<p className="text-xs text-muted-foreground">Estimated land alignment: {Math.round(result.landOverlap*100)}%. This is a colour-based estimate, not a survey of terrain.</p>}{plan.landmasses?.length&&<Button type="button" variant="outline" size="sm" className="w-full min-h-10 whitespace-normal" aria-pressed={layers.includes("coastlines")} onClick={()=>setLayers(previous=>previous.includes("coastlines")?previous.filter(id=>id!=="coastlines"):[...previous,"coastlines"])}>{layers.includes("coastlines")?"Hide approved coastline comparison":"Compare approved coastlines on the image"}</Button>}</div>}
    {!traceCandidate&&(onRecover||onConstrain||onBlendBiomes||onOriginal||onTraceArtwork)&&<details className="rounded-lg border p-3" open={mismatch||!!error&&!physical||undefined}>
      <summary className="cursor-pointer py-1 text-sm font-medium">{mismatch||!!error&&!physical?"Fix artwork alignment":"Adjust artwork · optional"}</summary>
      <div className="mt-3 space-y-3">
      <p className="text-xs text-muted-foreground">These free adjustments use the approved coastlines, rivers and terrain. Review the result before continuing.</p>
      <div className="grid gap-2 sm:grid-cols-2">
      {onRecover&&<Button type="button" size="sm" className="h-auto min-h-11 w-full whitespace-normal" variant={mismatch?"default":"outline"} disabled={busy||physical} onClick={onRecover}>{physical?"Geography-locked map selected":"Use geography-locked map · free"}</Button>}
      {onConstrain&&!mismatch&&<Button type="button" size="sm" variant="outline" className="h-auto min-h-11 w-full whitespace-normal" disabled={busy} onClick={onConstrain}>Use locked geography with AI texture · free</Button>}
      {onBlendBiomes&&planReady&&!physical&&<Button type="button" size="sm" variant="outline" className="h-auto min-h-11 w-full whitespace-normal" disabled={busy} onClick={onBlendBiomes}>Blend biome edges · free</Button>}
      {onOriginal&&<Button type="button" variant="ghost" className="h-auto w-full min-h-10 whitespace-normal" disabled={busy} onClick={onOriginal}>Return to original artwork</Button>}
      </div>
      {onTraceArtwork&&!mismatch&&!result?.earthSubstitution&&<details className="border-t pt-3"><summary className="cursor-pointer text-sm font-medium">Start a different draft from this image</summary><div className="mt-2 space-y-2"><p className="text-xs text-muted-foreground">Trace the artwork to create a new coastline candidate. You will review its geography again before creating a map. The current draft remains in revision history.</p><Button type="button" variant="outline" className="min-h-11 w-full whitespace-normal" disabled={busy} onClick={()=>{setLayers([]);onTraceArtwork();}}>Trace artwork as geography · free</Button></div></details>}
      </div>
    </details>}
    {biomeEdgesBlended&&<p className="text-xs text-muted-foreground">Biome colour transitions have been softened at native resolution. Inspect the result before continuing.</p>}
    {physical&&<p className="text-xs text-muted-foreground">Rendered from the saved geographic plan, not a newly drawn coastline.</p>}
    <details className="rounded border p-2"><summary className="flex cursor-pointer list-none items-center gap-2 py-1 text-sm font-medium"><Layers className="size-4"/> Map layers <span className="ml-auto text-xs text-muted-foreground">{items.filter(i=>layers.includes(i.id)).length} / {items.length} visible</span><span aria-hidden>▾</span></summary><div className="mt-2 space-y-2"><p className="text-xs text-muted-foreground">These overlays are approved or proposed data, not measurements of the painted terrain.</p><Button type="button" size="sm" variant="outline" disabled={!layers.length} onClick={()=>setLayers([])}>Hide all overlays</Button><LayerVisibilityList items={items} selected={layers} onChange={setLayers}/></div></details>
    {namedCoverage&&<section className="rounded-lg border p-3 space-y-2 text-xs"><h4 className="font-medium text-sm">Reviewed world transfer</h4><p><b>{namedCoverage.linkedIdentities}</b> linked lore identities · {namedCoverage.featureCount} map features ready for transfer.</p>{namedCoverage.unassignedOutlines>0&&<p>{namedCoverage.unassignedOutlines} additional accepted coastline outlines are retained without invented names.</p>}{namedCoverage.omitted.length>0&&<details className="rounded border p-2"><summary className="cursor-pointer font-medium">{namedCoverage.omitted.length} geographic records not yet placed</summary><p className="mt-1 text-muted-foreground">These remain in lore. Review them in the World Inspector, or explicitly confirm the omissions at import.</p><div className="mt-2 max-h-48 space-y-1 overflow-y-auto">{namedCoverage.omitted.map(e=><p key={e.entryId}><b>{e.name}</b> · {e.type} · {e.reason}</p>)}</div></details>}<p className="text-muted-foreground">The import checks current lore again and verifies all feature rows. The painted image cannot change the accepted map positions.</p></section>}
    {plan.generationOverlays?.namedGeography&&<p className="text-xs text-muted-foreground">{plan.generationOverlays.namedGeography.continents.length} reviewed continent outlines and {plan.generationOverlays.namedGeography.areas.length} named geographic regions will import as separate lore-linked features, including marine and subsurface regions. They are not painted into the base artwork.</p>}
    {water&&<p className="text-xs text-muted-foreground">{matchedWater.length} reviewed water identities will be saved on the exact accepted river and lake shapes, including multipart groups. {water.items.length-matchedWater.length} unresolved records remain in lore.</p>}
    {routes&&<p className="text-xs text-muted-foreground">{routeLines.length} reviewed named routes will import as separate linked lines; {routes.items.length-routeLines.length} unresolved routes remain in lore.</p>}
    {sites&&<p className="text-xs text-muted-foreground">{placed.length} reviewed named sites will import as linked markers; {sites.items.length-placed.length} unresolved sites remain in lore without pins. No places are painted into the base image.</p>}
    {!!plan.generationOverlays?.lorePlacements?.items.length&&<p className="text-xs text-muted-foreground">{plan.generationOverlays.lorePlacements.items.length} approved existing-lore placements, including local-year validity, will be saved independently of the artwork.</p>}
    {!!plan.generationOverlays?.development?.length&&<p className="text-xs text-muted-foreground">{plan.generationOverlays.development.length} approved resource, settlement and route proposals will import as separate editable layers, not new lore entries.</p>}
    {regions.length>0&&<p className="text-xs text-muted-foreground">{regions.length} proposed geographic regions will be saved as editable dashed areas when you accept the map and world data. They are not political borders.</p>}
    {!result&&!error&&<p role="status" className="text-xs text-muted-foreground">Checking land and water alignment…</p>}
    {error&&<div role="status" className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>{error}</span><Button type="button" size="sm" variant="outline" className="min-h-10" disabled={busy} onClick={()=>setAttempt(n=>n+1)}>Retry artwork check</Button></div>}
    {result&&!physical&&<details className="space-y-2 rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Technical checks · {result.landOverlap!==null?Math.round(result.landOverlap*100)+"% land alignment":"alignment inconclusive"}</summary>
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
    </details>}
    {!named&&<details className="rounded-lg border p-3"><summary className="cursor-pointer py-1 text-sm font-medium">Other options</summary><div className="mt-2 space-y-2"><p className="text-xs text-muted-foreground">Import only the image if you want to add geography yourself later. The generated terrain data and proposed regions will not be attached to that map.</p><Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal sm:w-auto" disabled={busy||!!traceCandidate||mismatch} onClick={onAcceptArtwork}>Continue with artwork only</Button></div></details>}
    <div className="sticky bottom-0 z-10 space-y-2 border-t bg-background/95 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <label className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm",reviewed&&"border-primary")}>
          <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={reviewed&&planReady} disabled={busy||!planReady||!!traceCandidate} onChange={e=>onReviewed(e.target.checked)} />
          <span>I have reviewed the map and want to keep its geography{named?" and lore links":""}.</span>
        </label>
        <Button type="button" className="h-auto min-h-11 w-full whitespace-normal sm:w-auto" disabled={busy||!reviewed||!planReady||!!traceCandidate} onClick={onAcceptPlan}>Continue to map details<ArrowRight className="ml-2 size-4 shrink-0" aria-hidden="true"/></Button>
      </div>
      <p className="text-xs text-muted-foreground">Next: confirm the map details, then save it in Atlas.</p>
    </div>
  </section>;
}
