import { mapCoinActions } from "@/lib/ek/coins";
import { SparkButton } from "@/components/ek/SparkButton";
import { GLOBE_MAP_SIZES, isGlobeMapSize } from "@/lib/ek/globe-map-format";
import { LAT_PRESETS } from "@/lib/ek/climate";
import { useServerFn } from "@tanstack/react-start";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useReviewQueue} from "@/components/ek/ReviewQueue";
import {listAtlasMapJobs,getAtlasMapJob,queueFullAtlasWorld} from "@/lib/ek/ai/atlas-map-queue.functions";
import {atlasMapJobsKey,type AtlasMapJob} from "@/lib/ek/atlas-map-queue";
import {fullAtlasWorldInputSchema} from "@/lib/ek/atlas-full-world";
import {activityPollingInterval} from "@/lib/ek/spark-activity";
import { planWorld } from "@/lib/ek/ai/world-plan.functions";
import { worldPlanWarnings, type WorldPlan, type WorldGeology } from "@/lib/ek/world-plan";
import { SparkIcon as Sparkles } from "@/components/ek/SparkIcon";
import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useLoreIndex } from "@/lib/ek/api";
import { DEFAULT_STYLE_REF } from "@/lib/ek/map-styles";
import { SIZE_OPTIONS, dataUrlToFile, downscale, generateMap,queueAtlasMap,loadQueuedMapImage } from "@/lib/ek/ai/map-gen-client";
import { StylePicker } from "./StylePicker";
import { SketchCanvas, type SketchHandle } from "./SketchCanvas";
import { WorldArtworkReview } from "./WorldArtworkReview";
import { AtlasArtworkComparison } from "./AtlasArtworkComparison";
import type {ReliefDetailMode} from "@/lib/ek/terrain-detail";
import { renderPhysicalMap } from "@/lib/ek/ai/geography-reference";
import {plannedLandCoverage,type LandBalance} from "@/lib/ek/world-land-balance";
import {inspectMapImage} from "@/lib/ek/ai/map-image-review";
import {blocksPlannedArtwork} from "@/lib/ek/world-artwork-review";
import { proposeWorldRegions, type ProposedRegion, type RegionDensity } from "@/lib/ek/world-regions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { WORLD_SIZES, fmtDist } from "@/lib/ek/distance";

const WORLD_MAP_SIZES = [...GLOBE_MAP_SIZES, ...SIZE_OPTIONS];

/** Generate a top-level world map from the world's lore; returns the image as a file for the normal import steps. */
export function GenerateWorldPanel({ projectId, onUse }: { projectId: string; onUse: (file: File, meta: { styleRef: string; brief: string; spanKm?: number; landmasses?: [number, number][][]; regions?: ProposedRegion[]; latitudes?: { north: number; south: number }; worldPlan?: WorldPlan; loreEntryId?: string }) => void }) {
  const { data: lore = [] } = useLoreIndex(projectId);
  const owner=useReviewQueue().owner,qc=useQueryClient(),listQueue=useServerFn(listAtlasMapJobs),getQueued=useServerFn(getAtlasMapJob);
  const queueKey=atlasMapJobsKey(owner,projectId);
  const queue=useQuery({queryKey:queueKey,enabled:!!owner,queryFn:()=>listQueue({data:{projectId}}),refetchInterval:q=>activityPollingInterval(!!q.state.data?.jobs.some(j=>j.status==="running")),retry:false});
  const [background,setBackground]=useState(true),[queueNotice,setQueueNotice]=useState("");
  const canQueue=queue.data?.enabled===true;
  const canQueueFull=canQueue&&queue.data?.fullWorldEnabled===true;
  const submitFull=useServerFn(queueFullAtlasWorld);
  const [styleRef, setStyleRef] = useState(DEFAULT_STYLE_REF);
  const [size, setSize] = useState<string>(WORLD_MAP_SIZES[0].size);
  const globeTexture = isGlobeMapSize(size);
  const [land, setLand] = useState<LandBalance>("balanced");
  const [composition,setComposition]=useState("organic");
  const [regionDensity,setRegionDensity]=useState<RegionDensity>("moderate");
  const [coastlineDetail,setCoastlineDetail]=useState<WorldGeology["coastlineDetail"]>("natural");
  const [islandDensity,setIslandDensity]=useState<WorldGeology["islandDensity"]>("lore");
  const [reliefDetail,setReliefDetail]=useState<ReliefDetailMode>("natural");
  const [regions,setRegions]=useState<ProposedRegion[]>([]);
  const [continentMode, setContinentModeRaw] = useState<string>("auto");
  const [brief, setBrief] = useState("");
  const [focusId, setFocusId] = useState("all");
  const [worldSize, setWorldSize] = useState("earth");
  // Climate (latitudes, biomes) and land outlines are set after the map exists, from the map editor.
  const latitudes = LAT_PRESETS.find((p) => p.id === "globe") ?? LAT_PRESETS[0];
  const requestedBiomes: string[] = [];
  const spanKm = WORLD_SIZES.find((w) => w.id === worldSize)?.km;
  const [originalArtwork,setOriginalArtwork]=useState<string|null>(null);
  const comparisonForm=useRef<FormData|null>(null);
  const [physical,setPhysical]=useState(false);
  const [reviewVersion,setReviewVersion]=useState(0);
  const [img, setImg] = useState<string | null>(null); const [final, setFinal] = useState(false);
  const [mode, setMode] = useState<"lore" | "sketch">("lore");
  const sketch = useRef<SketchHandle | null>(null);
  const sketchFile = useRef<File | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const planFn = useServerFn(planWorld);
  const [plan, setPlan] = useState<WorldPlan | null>(null);
  const [reviewed,setReviewed]=useState(false);
  const [generatedSize,setGeneratedSize]=useState("");
  const [generation,setGeneration]=useState(0);
  const [stage, setStage] = useState("Spark is planning…");
  const generatedMeta = useRef<{ styleRef: string; brief: string; spanKm?: number; latitudes: { north: number; south: number }; worldPlan: WorldPlan; regions?: ProposedRegion[]; loreEntryId?: string } | null>(null);
  const worlds = lore.filter((e) => e.type === "world");
  // Continent count can follow the continents already written in lore; Spark then shapes one landmass per entry.
  const loreContinents = lore.filter((e) => e.type === "continent");
  const mode2 = continentMode === "auto" ? (loreContinents.length ? "lore" : "3") : continentMode;
  const continents=mode2==="lore"?String(Math.max(1,Math.min(99,loreContinents.length))):mode2;
  const places = lore.filter((e) => ["world", "continent", "kingdom", "region", "biome", "settlement", "territory", "landmark"].includes(e.type));
  const focus = places.find((e) => e.id === focusId);
  // Pull from any lore in the project: the chosen place first, then the wider geography, factions and history.
  const geo = [...(focus ? [focus] : []), ...lore.filter((e) => e.id !== focus?.id && ["continent", "kingdom", "region", "territory"].includes(e.type)), ...lore.filter((e) => e.id !== focus?.id && e.summary && ["world", "biome", "settlement", "faction", "culture", "event", "landmark"].includes(e.type))].slice(0, 40);

  async function go() {
    setBusy(true); setErr(null); setQueueNotice(""); setPhysical(false);setOriginalArtwork(null);comparisonForm.current=null;setImg(null); setFinal(false); setPlan(null); setRegions([]); setReviewed(false);setGeneratedSize(size);setGeneration(n=>n+1);generatedMeta.current = null; setStage("Spark is planning…");
    try {
      const form = new FormData();
      form.set("project_id", projectId); form.set("kind", mode === "sketch" ? "sketch" : "world");
      if (mode === "sketch") {
        if (!sketch.current || sketch.current.isEmpty()) throw new Error("Sketch some land first.");
        const [w, h] = size.split("x").map(Number);
        sketchFile.current = await sketch.current.toFile(w, h); form.set("image", sketchFile.current); form.set("sketch_summary", sketch.current.summary());
      }
      if (focus) form.set("region_name", focus.name); form.set("style_ref", styleRef); form.set("size", size);
      form.set("lat_north", String(latitudes.north)); form.set("lat_south", String(latitudes.south)); if (spanKm) form.set("span_km", String(spanKm));
      const subject = focus ? `${focus.name.slice(0,120)}${focus.summary ? ` — ${focus.summary.slice(0,200)}` : ""}` : "";
      const focusBrief = !focus ? "" : globeTexture && focus.type !== "world"
        ? `Show the entire planet, with ${subject} as the focal place. `
        : `A map of ${subject}. `;
      const layoutBrief = mode === "sketch" ? "" :
        `${continents} major continent${continents === "1" ? "" : "s"}${mode2 === "lore" && loreContinents.length ? ` — one for each authored continent: ${loreContinents.map((c) => c.name + (c.summary ? ` (${c.summary.slice(0, 80)})` : "")).join("; ")}` : ""}; land to sea balance: ${land}. ${spanKm ? `The map spans about ${fmtDist(spanKm)} from left to right, so size features accordingly. ` : ""}`;
      const compositionDirection=mode==="sketch"?"":composition==="central"?"Place the main continental mass across the central longitudes and middle latitudes; smaller landmasses offset around it. ":composition==="asymmetric"?"Use asymmetric, irregular continent spacing, contrasting ocean basins and a clearly populated interior. ":composition==="hemispheres"?"Use two unequal concentrations of land, one in each hemisphere, with open ocean between them and meaningful land in interior longitudes. ":"Use an organic irregular geographic arrangement with land in interior longitudes, not four corner clusters. ";
      form.set("brief", (focusBrief+compositionDirection+brief+" "+layoutBrief).slice(0,2000));
      form.set("context", geo.map((e) => `${e.name} (${e.type})${e.summary ? `: ${e.summary}` : ""}`).join("; ").slice(0, 1900));
      if(mode==="lore"&&canQueueFull&&background){
        const input=fullAtlasWorldInputSchema.parse({id:crypto.randomUUID(),projectId,brief:String(form.get("brief")??""),north:latitudes.north,south:latitudes.south,spanKm:spanKm??null,requestedBiomes,continentCount:Number(continents),focusEntryId:focus?.id??null,coastlineDetail,islandDensity,reliefDetail,landBalance:land,size,styleRef,regionDensity,label:focus?.name.slice(0,120)||"World map",context:String(form.get("context")??"")});
        setStage("Submitting full world generation…");
        try{
          const queued=await submitFull({data:input});
          if(!queued.ok)throw Error(queued.error);
          setQueueNotice("World submitted to Spark Activity. Geography planning and artwork generation now run independently of this browser.");
        }catch(e){setQueueNotice("Submission could not be confirmed. Check the background queue before starting another map.");throw e;}
        finally{void qc.invalidateQueries({queryKey:queueKey});}
        return;
      }
      let imageDataUrl: string | null = null;
      if (mode === "sketch" && sketchFile.current) {
        const url = URL.createObjectURL(sketchFile.current);
        try { imageDataUrl = await downscale(url); } finally { URL.revokeObjectURL(url); }
      }
      const result = await planFn({ data: { projectId, brief: String(form.get("brief") ?? ""), north: latitudes.north, south: latitudes.south, spanKm: spanKm ?? null, imageDataUrl, requestedBiomes, globeTexture, aspect: WORLD_MAP_SIZES.find(s=>s.size===size)?.aspect, continentCount: Number(continents), focusEntryId: focus?.id ?? null, coastlineDetail, islandDensity, reliefDetail,landBalance:land } });
      if (!result.ok) throw new Error(result.error);
      const proposedRegions=mode==="lore"?proposeWorldRegions(result.plan,regionDensity,WORLD_MAP_SIZES.find(s=>s.size===size)?.aspect??1.5,globeTexture):[];
      setRegions(proposedRegions);
      setPlan(result.plan);
      generatedMeta.current = { regions:proposedRegions, styleRef, brief: String(form.get("brief") ?? ""), spanKm, latitudes: result.plan.latitudes, worldPlan: result.plan, loreEntryId: focus?.id };
      form.set("world_plan", JSON.stringify(result.plan));
      if (mode === "lore" && result.plan.landmasses?.length) {
        // The server renders a fresh reference directly from this plan.
        comparisonForm.current=form;
      }
      if(mode==="lore"&&canQueue&&background&&result.plan.landmasses?.length){
        form.set("background_job",crypto.randomUUID());form.set("region_density",regionDensity);if(focus)form.set("focus_entry_id",focus.id);
        setStage("Submitting background artwork…");
        try{await queueAtlasMap(form);setQueueNotice("Artwork submitted to Spark Activity. You can leave Atlas or lock your screen once the job appears in the queue.");}
        catch(e){setQueueNotice("Submission could not be confirmed. Check the background queue before starting another map.");throw e;}
        finally{void qc.invalidateQueries({queryKey:queueKey});}
        setPlan(null);setRegions([]);generatedMeta.current=null;comparisonForm.current=null;return;
      }
      setStage("Rendering the map artwork…");
      await generateMap(form, (src, f) => { setImg(src); setFinal(f); if(f){setReviewed(false);setOriginalArtwork(src);} });
    } catch (e) { setFinal(false); setErr((e as Error).message); } finally { setBusy(false); }
  }
  async function openQueued(job:AtlasMapJob){
    if(busy||job.status!=="completed")return;
    setBusy(true);setErr(null);setQueueNotice("");
    try{
      const result=await getQueued({data:{projectId,id:job.id}});if(!result.ok)throw Error(result.error);
      const meta=result.meta,src=await loadQueuedMapImage(result.url,result.maxBytes,result.mime),globe=isGlobeMapSize(meta.size);
      const [w,h]=meta.size.split("x").map(Number);
      const regions=proposeWorldRegions(meta.plan,meta.regionDensity,w/h,globe);
      generatedMeta.current={styleRef:meta.styleRef,brief:meta.brief,spanKm:meta.plan.spanKm??undefined,latitudes:meta.plan.latitudes,worldPlan:meta.plan,regions,loreEntryId:meta.focusEntryId??undefined};
      const form=new FormData();form.set("project_id",projectId);form.set("kind","world");form.set("style_ref",meta.styleRef);form.set("size",meta.size);form.set("brief",meta.brief);form.set("world_plan",JSON.stringify(meta.plan));
      form.set("lat_north",String(meta.plan.latitudes.north));form.set("lat_south",String(meta.plan.latitudes.south));if(meta.plan.spanKm)form.set("span_km",String(meta.plan.spanKm));
      comparisonForm.current=form;setPhysical(false);setMode("lore");setPlan(meta.plan);setRegions(regions);setOriginalArtwork(src);setImg(src);setFinal(true);setReviewed(false);setGeneratedSize(meta.size);setGeneration(n=>n+1);
    }catch(e){setErr(e instanceof Error?e.message:"Could not open the queued map.");}
    finally{setBusy(false);}
  }
  function chooseArtwork(src:string,locked:boolean){
    const meta=generatedMeta.current;if(!meta)return;
    meta.styleRef=locked?"builtin:topographic":String(comparisonForm.current?.get("style_ref")??meta.styleRef);
    setPhysical(locked);setImg(src);setReviewed(false);setReviewVersion(n=>n+1);
  }
  function recoverPlan(){
    if(!plan?.landmasses?.length||busy)return;
    try{const [w,h]=generatedSize.split("x").map(Number);chooseArtwork(renderPhysicalMap(plan,w,h,isGlobeMapSize(generatedSize)).toDataURL("image/png"),true);setErr(null);}
    catch(e){setErr(e instanceof Error?e.message:"The physical map could not be rendered.");}
  }
  async function useMap(includePlan:boolean){
    const meta=generatedMeta.current;
    if(!img||!final||!meta||(includePlan&&!reviewed))return;
    setBusy(true);
    try{
      if(includePlan&&!physical){const {report}=await inspectMapImage(img,meta.worldPlan,isGlobeMapSize(generatedSize));if(blocksPlannedArtwork(report))throw Error("This artwork does not match its geography. Choose a different image or the geography-locked terrain map.");}
      const file=await dataUrlToFile(img,"world-map.png");
      const {worldPlan,regions,...artworkMeta}=meta;
      onUse(file,includePlan?meta:artworkMeta);
    }catch(e){setErr((e as Error).message);}finally{setBusy(false);}
  }
  return (
    <div className="grid min-w-0 gap-4 rounded-2xl border p-3 xl:grid-cols-2 xl:gap-6 xl:p-5">
      <div className="space-y-4">
        <p className="font-display text-xl"><span className="text-flame">Spark</span> map maker</p>
        {canQueue&&<details open className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Background world generation ({queue.data?.jobs.length??0})</summary><div className="mt-2 space-y-2">
          <p className="text-xs text-muted-foreground">Completed artwork and its geography are retained for seven days. Nothing is added to Atlas until you review and import it.</p>
          {(queue.data?.jobs??[]).map(job=><div key={job.id} className="space-y-1 rounded border p-2"><p className="text-sm font-medium">{job.name}</p><p className="text-xs text-muted-foreground">{new Date(job.createdAt).toLocaleString()} · {job.status==="completed"?"Ready to review":job.status==="running"?(job.phase==="planning"?"Planning geography":"Generating artwork"):job.status}</p>{job.error&&<p className="text-xs text-destructive">{job.error}</p>}{job.status==="completed"&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void openQueued(job)}>Review map &amp; geography</Button>}</div>)}
          <Button type="button" size="sm" variant="ghost" disabled={queue.isFetching} onClick={()=>void queue.refetch()}>Refresh background maps</Button>
        </div></details>}
        {queue.isError&&<p className="text-xs text-muted-foreground">Background status unavailable; ordinary map generation remains available. <Button size="sm" variant="ghost" onClick={()=>void queue.refetch()}>Retry</Button></p>}
        {queueNotice&&<p role="status" className="rounded border p-3 text-sm">{queueNotice}</p>}
        <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div className="inline-flex rounded-lg border p-0.5" role="tablist">
          {(["lore", "sketch"] as const).map((m) => <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setImg(null);setPlan(null);setReviewed(false); }} className={cn("rounded-md px-3 py-1.5 text-sm", mode === m ? "bg-accent font-medium" : "text-muted-foreground")}>{m === "lore" ? "From lore" : "Sketch it"}</button>)}
        </div>
        <div className="space-y-1.5"><Label htmlFor="lore-world">World from lore</Label><Select value={focus?.type === "world" ? focusId : "none"} onValueChange={(id) => { setFocusId(id === "none" ? "all" : id); setImg(null); setPlan(null); }}><SelectTrigger id="lore-world" aria-label="World from lore"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">New world / no existing world</SelectItem>{worlds.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1.5"><Label>Style</Label><StylePicker projectId={projectId} value={styleRef} onChange={setStyleRef} /></div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3">
          <div className="space-y-1.5"><Label>Shape</Label><Select value={size} onValueChange={setSize}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{WORLD_MAP_SIZES.map((o) => <SelectItem key={o.size} value={o.size}>{o.label}</SelectItem>)}</SelectContent></Select></div>
          {mode === "lore" && <><div className="space-y-1.5"><Label>Land / sea</Label><Select value={land} onValueChange={v=>setLand(v as LandBalance)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value="mostly ocean with islands">Mostly sea (5–24% land)</SelectItem><SelectItem value="balanced">Balanced (25–55% land)</SelectItem><SelectItem value="mostly land with inland seas">Mostly land (55–85% land)</SelectItem><SelectItem value="lore">Follow lore · no fixed coverage</SelectItem></SelectContent></Select></div>
          <div className="space-y-1.5"><Label htmlFor="continent-count">Continents</Label><Select value={mode2} onValueChange={setContinentModeRaw}><SelectTrigger id="continent-count" aria-label="Continents"><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value="lore" disabled={!loreContinents.length}>From lore ({loreContinents.length})</SelectItem>{["1", "2", "3", "4", "5", "6", "7", "8"].map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}</SelectContent></Select></div></>}
        </div>
        {mode==="lore"&&<div className="space-y-1.5"><Label htmlFor="world-composition">Continent arrangement</Label><Select value={composition} onValueChange={setComposition}><SelectTrigger id="world-composition"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="organic">Organic · varied</SelectItem><SelectItem value="central">Dominant central mainland</SelectItem><SelectItem value="asymmetric">Asymmetric oceans & continents</SelectItem><SelectItem value="hemispheres">Uneven hemispheric groups</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">A creative layout preference. Explicit lore and sketches take priority.</p></div>}
        {mode==="lore"&&<details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Geological detail</summary><div className="mt-3 space-y-3">
          <div className="space-y-1.5"><Label htmlFor="coastline-detail">Coastlines</Label><Select value={coastlineDetail} onValueChange={v=>setCoastlineDetail(v as WorldGeology["coastlineDetail"])}><SelectTrigger id="coastline-detail"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="natural">Natural detail</SelectItem><SelectItem value="exact">Preserve planned outline</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">Natural detail adds bays and headlands. For a new whole world with a land/sea target, Atlas can also separate overlapping or undersized proposed continents before rendering. Preserve the outline or follow lore for fixed authored geography.</p></div>
          <div className="space-y-1.5"><Label htmlFor="island-density">Islands &amp; archipelagos</Label><Select value={islandDensity} onValueChange={v=>setIslandDensity(v as WorldGeology["islandDensity"])}><SelectTrigger id="island-density"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="lore">Follow world lore</SelectItem><SelectItem value="sparse">Sparse islands</SelectItem><SelectItem value="archipelago">More island chains</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">Guides Spark's initial geography; existing lore takes priority. Ocean shelf depths are estimated from the resulting coastline.</p></div>
          <div className="space-y-1.5"><Label htmlFor="relief-detail">Mountain &amp; terrain relief</Label><Select value={reliefDetail} onValueChange={v=>setReliefDetail(v as ReliefDetailMode)}><SelectTrigger id="relief-detail"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="smooth">Smooth planned relief</SelectItem><SelectItem value="natural">Natural valleys &amp; foothills</SelectItem><SelectItem value="rugged">Rugged mountain flanks</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">Refines established mountain slopes before drainage and climate are calculated. Planned peaks, ridge crests and existing watercourses are protected.</p></div>
        </div></details>}
        {mode==="lore"&&<div className="space-y-1.5"><Label htmlFor="region-density">Proposed geographic regions</Label><Select value={regionDensity} onValueChange={v=>setRegionDensity(v as RegionDensity)}><SelectTrigger id="region-density"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="off">None</SelectItem><SelectItem value="sparse">Sparse</SelectItem><SelectItem value="moderate">Moderate</SelectItem><SelectItem value="dense">Dense</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">Draft dashed areas derived from the world geography, not countries. You can edit or link them after accepting the world data.</p></div>}
        {globeTexture && <p className="text-xs text-muted-foreground">A pole-to-pole map for both the flat Atlas and Globe view.</p>}
        <div className="space-y-1.5"><Label>Map of</Label><Select value={focusId} onValueChange={setFocusId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
          <SelectItem value="all">The whole world</SelectItem>{places.map((e) => <SelectItem key={e.id} value={e.id}>{e.name} · {e.type}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1.5"><Label>How big is it?</Label><Select value={worldSize} onValueChange={setWorldSize}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{WORLD_SIZES.map((w) => <SelectItem key={w.id} value={w.id}>{w.label} · {fmtDist(w.km)} across</SelectItem>)}</SelectContent></Select>
          <p className="text-xs text-muted-foreground">Unlocks distances, a scale bar and travel times. Change it any time in map settings.</p></div>
        <div className="space-y-1.5"><Label>Brief</Label><Textarea rows={3} maxLength={1000} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="e.g. a shattered northern continent, a great inland sea, volcanic southern isles" /></div>
        {geo.length > 0 && <p className="text-xs text-muted-foreground">Uses your lore: {geo.map((e) => e.name).join(", ")}</p>}
        {canQueue&&mode==="lore"&&<label className="flex items-start gap-2 rounded border p-2 text-sm"><input type="checkbox" checked={background} onChange={e=>setBackground(e.target.checked)} className="mt-1"/><span>{canQueueFull?"Generate entire world in background":"Render artwork in background"}<span className="block text-xs text-muted-foreground">{canQueueFull?"After submission, geography and artwork run independently. Review the finished world in Spark Activity.":"Keep Atlas open through geography planning and submission. Then continue elsewhere; the artwork is saved to Activity."}</span></span></label>}
        <p className="text-xs text-muted-foreground">Physical geography is prepared before the artwork. Proposed regions are a separate editable layer.</p>
        </fieldset>
        {err && <p className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{err}</p>}
        <div className="flex flex-wrap gap-2">
          {img && final ? <>
            <SparkButton actions={mapCoinActions(size, true)} variant="outline" disabled={busy} onClick={go}><RefreshCw className="mr-1.5 h-4 w-4" />Again</SparkButton>
            {mode==="sketch"&&<Button variant="outline" disabled={busy} onClick={()=>{setImg(null);setPlan(null);setReviewed(false);}}>Back to sketch</Button>}
          </> : <SparkButton actions={mapCoinActions(size, true)} variant="spark" className="w-full" disabled={busy} onClick={go}><Sparkles className="mr-1.5 h-4 w-4" />{busy ? stage : "Ignite with Spark"}</SparkButton>}
        </div>
        {plan && <details open className="border-t pt-3 text-sm"><summary className="cursor-pointer font-medium">Proposed world data</summary><p className="mt-2 text-xs text-muted-foreground">Earth-like defaults · north up · {plan.latitudes.north}° to {plan.latitudes.south}°</p><p className="mt-2">{plan.landmasses?.length?Math.round((plannedLandCoverage(plan)??0)*100)+"% planned land · ":""}{plan.elevation.peaks.length} peaks · {plan.elevation.ridges.length} ranges · {plan.rivers.length} rivers · {plan.lakes.length} lakes</p><p className="mt-1 text-xs text-muted-foreground">{plan.elevation.notes}</p>{plan.elevation.detail&&<p className="mt-2 text-xs text-muted-foreground">{plan.elevation.detail.mode==="rugged"?"Rugged":"Natural"} procedural relief · reproducible elevation model with protected planned watercourses.</p>}{plan.geology&&<p className="mt-2 text-xs text-muted-foreground">{plan.landmasses?.length??0} planned landmasses · {plan.geology.refinedLandmasses} coastlines refined{plan.geology.oceanDepthModel?" · Approximate ocean shelf and depth model":""}. Island preference is a planning guide, not a guaranteed count.</p>}<ul className="mt-2 space-y-1 text-xs">{plan.biomes.map((b, i) => <li key={i}><b>{b.kind.replaceAll("-", " ")}{b.fantasy ? " · fantasy" : ""}</b> — {b.reason}</li>)}</ul>{worldPlanWarnings(plan, WORLD_MAP_SIZES.find((s) => s.size === generatedSize)?.aspect).map((w) => <p key={w} className="mt-2 text-xs text-destructive">{w}</p>)}<p className="mt-2 text-xs text-muted-foreground">Approximate planning data; compare it with the artwork before accepting. Nothing is saved yet.</p></details>}
        {img&&final&&<p className="text-xs text-muted-foreground">Current controls apply to the next generation. The preview keeps the settings used to create it.</p>}
        {img&&final&&!reviewed&&<p className="text-xs text-muted-foreground">Inspect the generated map and tick its review box to include the proposed terrain. Artwork only keeps the image without that proposed world plan.</p>}
      </div>
      {img&&final&&plan?<div className="min-w-0 space-y-3"><WorldArtworkReview key={generation+":"+reviewVersion} physical={physical} onRecover={plan.landmasses?.length?recoverPlan:undefined} src={img} plan={plan} regions={regions} globe={isGlobeMapSize(generatedSize)} reviewed={reviewed} onReviewed={setReviewed} busy={busy} onAcceptArtwork={()=>void useMap(false)} onAcceptPlan={()=>void useMap(true)}/>
      {comparisonForm.current&&originalArtwork&&<AtlasArtworkComparison key={generation} form={comparisonForm.current} plan={plan} size={generatedSize} original={originalArtwork} active={img} busy={busy} setBusy={setBusy} onChoose={chooseArtwork}/>}</div>:mode === "sketch" && !img ? <div className={cn(busy && "pointer-events-none opacity-70")}><SketchCanvas aspect={WORLD_MAP_SIZES.find((o) => o.size === size)?.aspect ?? 1.5} handle={sketch} /></div> : (
      <div className="relative grid min-h-60 self-start place-items-center overflow-hidden rounded-lg border bg-canvas">
        {mode === "sketch" && img && final && <Button size="sm" variant="secondary" className="absolute left-2 top-2 z-10" onClick={() => setImg(null)}>Back to sketch</Button>}
        {img ? <img src={img} alt="Generated world map" className={cn("w-full transition-[filter]", final ? "blur-0" : "blur-2xl")} />
          : <p className={cn("p-6 text-center text-sm text-muted-foreground", busy && "animate-pulse")}>{busy ? stage : "Your map will appear here. Nothing is saved until you use it."}</p>}
      </div>)}
    </div>
  );
}
