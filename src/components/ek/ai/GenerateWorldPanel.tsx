import {readNamedCatalog} from "@/lib/ek/atlas-named-geography-data";
import {readNamedWorldImport} from "@/lib/ek/atlas-named-world-import-data";
import type {NamedWorldImport} from "@/lib/ek/atlas-named-world-import";
import {materializeNamedGeography} from "@/lib/ek/atlas-named-geography";
import {readResolvedAtlasLore} from "@/lib/ek/geographic-realm-data";
import {materializeLoreBindings,unboundDevelopment,validateLorePlacements} from "@/lib/ek/atlas-lore-bindings";
import {supabase} from "@/integrations/supabase/client";
import { mapCoinActions } from "@/lib/ek/coins";
import {AtlasGuidedWorkspace} from "./AtlasGuidedWorkspace";
import {useAtlasGenerationDeletion} from "@/components/ek/atlas/useAtlasGenerationDeletion";
import {planAtlasSilhouetteSettings} from "@/lib/ek/ai/atlas-silhouette-lore.functions";
import {generateAtlasSilhouetteImage,generateAtlasArtworkFirst} from "@/lib/ek/ai/atlas-ai-silhouette.functions";
import type {traceOriginalSilhouette} from "@/lib/ek/atlas-ai-silhouette";
import type {traceArtworkCoastline} from "@/lib/ek/atlas-artwork-coastline";
import {coastlineLoreScope,coastlineLandmassCounts, landmassRole, type CoastlineLoreEntry} from "@/lib/ek/atlas-silhouette-lore";
import {canRenderGuided,guidedRequestSchema,guidedSilhouetteSetupSchema,guidedPresentationSchema,type GuidedRevision} from "@/lib/ek/atlas-guided-draft";
import {getGuidedAtlasDraft,changeGuidedAtlasDraft} from "@/lib/ek/ai/atlas-guided-draft.functions";
import {generateAtlasRegionOverlay} from "@/lib/ek/ai/atlas-region-overlay.functions";
import {getAtlasFinalArtwork} from "@/lib/ek/ai/atlas-region-overlay.functions";
import {atlasFinalLabel,atlasFinalRequestLabel,type AtlasFinalArtist,type AtlasFinalRenderSettings} from "@/lib/ek/atlas-final-artwork";
import {DEFAULT_ATLAS_ENVIRONMENT,type AtlasEnvironmentStyle} from "@/lib/ek/atlas-environment-style";
import { SparkButton } from "@/components/ek/SparkButton";
import { GLOBE_MAP_SIZES, isGlobeMapSize } from "@/lib/ek/globe-map-format";
import { LAT_PRESETS } from "@/lib/ek/climate";
import { useServerFn } from "@tanstack/react-start";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useReviewQueue} from "@/components/ek/ReviewQueue";
import {listAtlasMapJobs,getAtlasMapJob,queueFullAtlasWorld} from "@/lib/ek/ai/atlas-map-queue.functions";
import {atlasQueueMetadataFits,atlasMapJobsKey,type AtlasMapJob,type AtlasWorldArtworkModel} from "@/lib/ek/atlas-map-queue";
import {supportsAtlasBenchmark} from "@/lib/ek/ai/atlas-map-benchmark";
import {TENCENT_IMAGE_MODEL} from "@/lib/ek/ai/cloud-artwork-models";
import type {generateNaturalCoastlines} from "@/lib/ek/natural-coastlines";
import {generateNaturalCoastlinesAsync} from "@/lib/ek/natural-coastline-client";
import {type PolarSettings} from "@/lib/ek/polar-settings";
import {generateProceduralCoastlines,MAX_PROCEDURAL_CONTINENTS,type ProceduralCoastlineSettings} from "@/lib/ek/procedural-coastlines";
import {fullAtlasWorldInputSchema} from "@/lib/ek/atlas-full-world";
import {activityPollingInterval} from "@/lib/ek/spark-activity";
import { planWorld } from "@/lib/ek/ai/world-plan.functions";
import { worldPlanWarnings, type WorldPlan, type WorldGeology } from "@/lib/ek/world-plan";
import { SparkIcon as Sparkles } from "@/components/ek/SparkIcon";
import { useEffect, useRef, useState, useMemo } from "react";
import { RefreshCw } from "lucide-react";
import { useLoreIndex,useRelationships } from "@/lib/ek/api";
import {effectiveAtlasLore,atlasGeographicScope,resolveGeographicRealms} from "@/lib/ek/geographic-realm";
import { DEFAULT_STYLE_REF } from "@/lib/ek/map-styles";
import { SIZE_OPTIONS, dataUrlToFile, downscale, generateMap,queueAtlasMap,loadQueuedMapImage,loadImage } from "@/lib/ek/ai/map-gen-client";
import { StylePicker } from "./StylePicker";
import { SketchCanvas, type SketchHandle } from "./SketchCanvas";
import { WorldArtworkReview } from "./WorldArtworkReview";
import { AtlasArtworkComparison } from "./AtlasArtworkComparison";
import type {ReliefDetailMode} from "@/lib/ek/terrain-detail";
import { renderPhysicalMap } from "@/lib/ek/ai/geography-reference";
import {renderLayeredMap} from "@/lib/ek/ai/atlas-layered-map-client";
import {layeredStyleRef} from "@/lib/ek/atlas-layered-render";
import {plannedLandCoverage,type LandBalance} from "@/lib/ek/world-land-balance";
import {inspectMapImage} from "@/lib/ek/ai/map-image-review";
import {blocksPlannedArtwork,guidedArtworkFailure,ATLAS_ARTWORK_REJECTED} from "@/lib/ek/world-artwork-review";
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
  const loreQuery=useLoreIndex(projectId),relationships=useRelationships(projectId);
  const loreReady=!!loreQuery.data&&!!relationships.data&&!loreQuery.isError&&!relationships.isError;
  const lore=useMemo(()=>effectiveAtlasLore(loreQuery.data??[],relationships.data??[]),[loreQuery.data,relationships.data]);
  const geographicReviews=useMemo(()=>{const resolved=resolveGeographicRealms(loreQuery.data??[],relationships.data??[]);return (loreQuery.data??[]).flatMap(entry=>{const r=resolved.get(entry.id);return r&&["ambiguous","conflict","unassigned"].includes(r.status)?[{id:entry.id,name:entry.name,status:r.status}]:[];});},[loreQuery.data,relationships.data]);
  const owner=useReviewQueue().owner,qc=useQueryClient(),listQueue=useServerFn(listAtlasMapJobs),getQueued=useServerFn(getAtlasMapJob);
  const queueKey=atlasMapJobsKey(owner,projectId);
  const generationDeletion=useAtlasGenerationDeletion(projectId,owner),suggestSilhouette=useServerFn(planAtlasSilhouetteSettings),generateSilhouette=useServerFn(generateAtlasSilhouetteImage),generateArtworkFirst=useServerFn(generateAtlasArtworkFirst);
  const scope=JSON.stringify([owner,projectId]),scopeRef=useRef(scope);scopeRef.current=scope;
  const [tracked,setTracked]=useState<{scope:string;id:string}|null>(null);
  const activeId=tracked?.scope===scope?tracked.id:null;
  const previousScope=useRef(scope);
  const opened=useRef<string|null>(null),reviewRef=useRef<HTMLDivElement|null>(null),scrollToReview=useRef(false);
  const queue=useQuery({queryKey:queueKey,enabled:!!owner,queryFn:()=>listQueue({data:{projectId}}),refetchInterval:q=>activeId?4000:activityPollingInterval(!!q.state.data?.jobs.some(j=>j.status==="running")),retry:false});
  const [background,setBackground]=useState(true),[queueNotice,setQueueNotice]=useState("");
  const canQueue=queue.data?.enabled===true;
  const canQueueFull=canQueue&&queue.data?.fullWorldEnabled===true;
  const submitFull=useServerFn(queueFullAtlasWorld);
  const [styleRef, setStyleRef] = useState(DEFAULT_STYLE_REF);
  const [artworkModel,setArtworkModel]=useState<AtlasWorldArtworkModel>(TENCENT_IMAGE_MODEL);
  const [startMethod,setStartMethod]=useState<"artwork"|"geography">("geography");
  const [geographyMethod,setGeographyMethod]=useState<"gpt"|"coordinates"|"procedural"|"heightfield">("gpt");
  const [poles,setPoles]=useState<PolarSettings>({north:"ice",south:"land"});
  const [study,setStudy]=useState<{key:string;source?:string;artwork?:boolean;frameAdjusted?:boolean;freeTrace?:boolean;error?:string;result?:ReturnType<typeof generateProceduralCoastlines>|ReturnType<typeof generateNaturalCoastlines>|ReturnType<typeof traceOriginalSilhouette>}|null>(null);
  const generatingStudy=useRef<string|null>(null);
  const [silhouetteAttempt,setSilhouetteAttempt]=useState<"idle"|"running"|"failed">("idle");
  const [seedInput,setSeedInput]=useState("");
  const [size, setSize] = useState<string>(WORLD_MAP_SIZES[0].size);
  const globeTexture = isGlobeMapSize(size);
  const [land, setLand] = useState<LandBalance>("balanced");
  const [composition,setComposition]=useState<ProceduralCoastlineSettings["composition"]>("organic");
  const [regionDensity,setRegionDensity]=useState<RegionDensity>("moderate");
  const [coastlineDetail,setCoastlineDetail]=useState<WorldGeology["coastlineDetail"]>("natural");
  const [islandDensity,setIslandDensity]=useState<WorldGeology["islandDensity"]>("lore");
  const [reliefDetail,setReliefDetail]=useState<ReliefDetailMode>("natural");
  const [regions,setRegions]=useState<ProposedRegion[]>([]);
  const [continentMode, setContinentModeRaw] = useState<string>("auto");
  const [brief, setBrief] = useState("");
  const [silhouetteNotice,setSilhouetteNotice]=useState("");
  const [focusId, setFocusId] = useState("all");
  const [worldSize, setWorldSize] = useState("earth");
  // Climate (latitudes, biomes) and land outlines are set after the map exists, from the map editor.
  const latitudes = LAT_PRESETS.find((p) => p.id === "globe") ?? LAT_PRESETS[0];
  const requestedBiomes: string[] = [];
  const spanKm = WORLD_SIZES.find((w) => w.id === worldSize)?.km;
  const [originalArtwork,setOriginalArtwork]=useState<string|null>(null);
  const [blendedArtwork,setBlendedArtwork]=useState<string|null>(null);
  useEffect(()=>setBlendedArtwork(null),[originalArtwork]);
  useEffect(()=>()=>{if(blendedArtwork)URL.revokeObjectURL(blendedArtwork);},[blendedArtwork]);
  const [nativeArtwork,setNativeArtwork]=useState<{width:number;height:number;requested:string;artist:string;artworkId?:string;adopted?:boolean}|null>(null);
  const [artworkTrace,setArtworkTrace]=useState<{src:string;artworkId:string;revision:number;result:ReturnType<typeof traceArtworkCoastline>}|null>(null);
  useEffect(()=>()=>{if(originalArtwork?.startsWith("blob:"))URL.revokeObjectURL(originalArtwork);},[originalArtwork]);
  const comparisonForm=useRef<FormData|null>(null);
  const renderedEnvironment=useRef<AtlasEnvironmentStyle|undefined>(undefined);
  const [physical,setPhysical]=useState(false);
  const [reviewVersion,setReviewVersion]=useState(0);
  const [img, setImg] = useState<string | null>(null); const [final, setFinal] = useState(false);
  const [mode, setMode] = useState<"lore" | "sketch">("lore");
  const sketch = useRef<SketchHandle | null>(null);
  const sketchFile = useRef<File | null>(null);
  const [guidedBusy,setGuidedBusy]=useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const planFn = useServerFn(planWorld);
  const getGuided=useServerFn(getGuidedAtlasDraft),changeGuided=useServerFn(changeGuidedAtlasDraft),generateLayerImage=useServerFn(generateAtlasRegionOverlay),getFinalArtwork=useServerFn(getAtlasFinalArtwork);
  const guidedKey=["atlas-guided-workspace",owner,projectId] as const;
  const savedWorkspace=useQuery({queryKey:guidedKey,enabled:!!owner,queryFn:()=>getGuided({data:{projectId}}),retry:false,refetchOnWindowFocus:true});
  const savedRow=savedWorkspace.data?.current??null;
  const [plan, setPlan] = useState<WorldPlan | null>(null);
  const [namedTransfer,setNamedTransfer]=useState<{plan:WorldPlan;report:Pick<NamedWorldImport,"linkedIdentities"|"linkedFeatures"|"featureCount"|"omitted"|"unassignedOutlines">}|null>(null);
  const [reviewed,setReviewed]=useState(false);
  const [generatedSize,setGeneratedSize]=useState("");
  const [generation,setGeneration]=useState(0);
  const [stage, setStage] = useState("Spark is planning…");
  const generatedMeta = useRef<{ styleRef: string; brief: string; spanKm?: number; latitudes: { north: number; south: number }; worldPlan: WorldPlan; regions?: ProposedRegion[]; loreEntryId?: string } | null>(null);
  const worlds = lore.filter((e) => e.type === "world");
  // Continent count can follow the continents already written in lore; Spark then shapes one landmass per entry.
  const focus = lore.find((e) => e.id === focusId);
  const coastlineLore=coastlineLoreScope(lore as CoastlineLoreEntry[],focus?.type==="world"?focus.id:null);
  const loreContinents = coastlineLore.filter(e=>e.type==="continent"),landmassCounts=coastlineLandmassCounts(coastlineLore,poles);
  const mode2 = continentMode === "auto" ? (loreContinents.length ? "lore" : "3") : continentMode;
  const continents=mode2==="lore"?String(Math.max(1,Math.min(MAX_PROCEDURAL_CONTINENTS,landmassCounts.major))):mode2;
  const places = lore.filter((e) => ["world", "continent", "kingdom", "region", "biome", "settlement", "territory", "landmark"].includes(e.type));
  const geo = atlasGeographicScope(lore,focus?.id??null).filter(e=>["world","continent","kingdom","region","territory","biome","settlement","landmark","road"].includes(e.type)).sort((a,b)=>a.id===focus?.id?-1:b.id===focus?.id?1:0).slice(0,40);

  useEffect(()=>{
    if(previousScope.current===scope)return;
    previousScope.current=scope;opened.current=null;scrollToReview.current=false;setTracked(null);setStudy(null);setSilhouetteAttempt("idle");setGuidedBusy(false);setBusy(false);setErr(null);setQueueNotice("");setImg(null);setPlan(null);setRegions([]);setFinal(false);setReviewed(false);setOriginalArtwork(null);setNativeArtwork(null);setPhysical(false);comparisonForm.current=null;generatedMeta.current=null;
  },[scope]);
  const artworkFirst=mode==="lore"&&globeTexture&&startMethod==="artwork";
  const useAI=mode==="lore"&&globeTexture&&!artworkFirst&&geographyMethod==="gpt";
  const useNatural=mode==="lore"&&globeTexture&&!artworkFirst&&geographyMethod==="heightfield";
  const useProcedural=mode==="lore"&&globeTexture&&!artworkFirst&&(geographyMethod==="procedural"||useNatural);
  const requiresCoastline=mode==="lore"&&globeTexture&&(artworkFirst||geographyMethod!=="coordinates");
  const studyRequest={brief:(focus?focus.name+": "+(focus.summary??"")+" ":"")+brief,context:geo.map(e=>e.name+" ("+e.type+"): "+(e.summary??"")).join("; ").slice(0,1900),count:Number(continents),balance:land,composition:composition==="central"?"Dominant central mainland":composition==="hemispheres"?"Two unequal hemispheric groups":composition==="asymmetric"?"Asymmetric continental masses and oceans":"Organic varied connected continents",poles};
  studyRequest.composition+=". "+(islandDensity==="sparse"?"Use few secondary islands.":islandDensity==="archipelago"?"Include some minor island chains.":"Follow lore for islands.");
  const studyKey=JSON.stringify([scope,focusId,startMethod,geographyMethod,studyRequest.count,studyRequest.balance,studyRequest.composition,studyRequest.poles,brief,coastlineLore.map(e=>[e.id,e.name,e.summary,e.properties]),useProcedural?seedInput.trim():""]);
  const currentStudy=study?.key===studyKey?study:null;
  const approvedCoastlines=requiresCoastline&&currentStudy?.result&&savedRow?.draft.coastlineLocked&&JSON.stringify(savedRow.draft.request.approvedCoastlines)===JSON.stringify(currentStudy.result.approved)?currentStudy.result.approved:undefined;
  const guidedPresentation=guidedPresentationSchema.safeParse({size,styleRef,artworkModel:artworkModel===TENCENT_IMAGE_MODEL?null:artworkModel,regionDensity});
  const guidedSetup=guidedSilhouetteSetupSchema.safeParse({projectId,brief:(studyRequest.brief+" "+studyRequest.composition+"; "+continents+" non-polar major continents, with land poles separate; land/sea: "+land+".").slice(0,2000),north:90,south:-90,spanKm,requestedBiomes,continentCount:Number(continents),focusEntryId:focus?.id??null,coastlineDetail:"exact",islandDensity,reliefDetail,landBalance:land,size,styleRef,regionDensity,label:focus?.name.slice(0,120)||"World map",context:studyRequest.context,...(artworkModel!==TENCENT_IMAGE_MODEL?{artworkModel}:{})});
  const savedPreview=!!currentStudy?.result&&!!savedRow&&JSON.stringify(savedRow.draft.request.approvedCoastlines)===JSON.stringify(currentStudy.result.approved);
  const workspaceUnavailable=!owner||savedWorkspace.isPending||savedWorkspace.isError||!!savedRow?.draft.planning;
  function cacheGuidedRevision(current:GuidedRevision){
    qc.setQueryData<Awaited<ReturnType<typeof getGuided>>>(guidedKey,previous=>({current,history:[{revision:current.revision,createdAt:current.createdAt,coastlineLocked:current.draft.coastlineLocked,physical:!!current.draft.physical,approved:current.draft.approved.length,planning:!!current.draft.planning},...(previous?.history??[]).filter(h=>h.revision!==current.revision)].slice(0,12)}));
  }
  async function prepareReplacement(){
    if(!owner||!guidedSetup.success)throw Error("Choose valid full-world settings first.");
    const latest=await getGuided({data:{projectId}});
    if(scopeRef.current!==scope)return null;
    qc.setQueryData(guidedKey,latest);
    if(latest.current?.draft.planning)throw Error("Another Atlas layer is still generating. Finish or recover it first.");
    if(latest.current?.draft.coastlineLocked&&!window.confirm("Start a new world draft? A successful generation replaces the active draft and its layers. The previous draft remains in saved revisions; imported maps are unchanged."))return null;
    return {expected:latest.current?.revision??0,setup:guidedSetup.data};
  }
  async function saveLocalSilhouette(replacement:NonNullable<Awaited<ReturnType<typeof prepareReplacement>>>,outline:import("@/lib/ek/approved-coastlines").ApprovedCoastlines){
    const request=guidedRequestSchema.parse({...replacement.setup,approvedCoastlines:outline});
    const response=await changeGuided({data:{projectId,expected:replacement.expected,action:{kind:"replaceSilhouette",request}}});
    if(!response.ok)throw Error(response.error);
    cacheGuidedRevision(response.current);
  }
  async function approveCurrentSilhouette(){
    if(busy||guidedBusy||pending||workspaceUnavailable||!savedRow||savedRow.draft.coastlineLocked||!savedPreview)return;
    setGuidedBusy(true);setErr(null);
    try{
      const response=await changeGuided({data:{projectId,expected:savedRow.revision,action:{kind:"lock"}}});
      if(!response.ok)throw Error(response.error);
      cacheGuidedRevision(response.current);
      if(scopeRef.current===scope){document.getElementById("atlas-guided-world")?.scrollIntoView({behavior:"smooth",block:"start"});}
    }catch(e){if(scopeRef.current===scope)setErr(e instanceof Error?e.message:"Could not approve the silhouette.");}
    finally{if(scopeRef.current===scope)setGuidedBusy(false);void qc.invalidateQueries({queryKey:guidedKey});}
  }
  const activeJob=queue.data?.jobs.find(j=>j.id===activeId),pending=!!activeId&&(!activeJob||activeJob.status==="running");
  const statusText=activeJob?.status==="failed"||activeJob?.status==="expired"?activeJob.error??"Map generation could not finish.":activeJob?.status==="completed"?"Map artwork is ready.":activeJob?.phase==="rendering"?"Generating map artwork in the background…":"Planning world geography in the background…";
  async function deleteGenerations(target:import("@/lib/ek/atlas-generation-history").AtlasGenerationRemoval){
    try{
      const ids=await generationDeletion.remove(target);
      if(ids===null||scopeRef.current!==scope)return;
      if(activeId&&ids.includes(activeId)){setTracked(null);opened.current=null;}
      setQueueNotice(ids.length?ids.length+" generation"+(ids.length===1?"":"s")+" removed from history. Imported maps are unchanged.":"No settled failed generations to clear. Refresh after any refunds finish.");
    }catch(e){if(scopeRef.current===scope)setErr(e instanceof Error?e.message:"Could not clear generation history.");}
  }
  async function readSilhouetteLore(){
    if(busy||guidedBusy||pending||!useProcedural||!coastlineLore.length)return;
    setBusy(true);setStage("Reading continent lore only…");setErr(null);setSilhouetteNotice("");
    try{
      const result=await suggestSilhouette({data:{projectId,focusEntryId:focus?.type==="world"?focus.id:null,brief,defaults:{count:Number(continents),balance:land==="lore"?"balanced":land,poles:{north:poles.north==="lore"?"ice":poles.north,south:poles.south==="lore"?"land":poles.south},composition,islands:islandDensity}}});
      if(scopeRef.current!==scope)return;
      if(!result.ok)throw Error(result.error);
      const s=result.settings;
      setContinentModeRaw(String(s.count));setLand(s.balance);setPoles(s.poles);setComposition(s.composition);setIslandDensity(s.islands);setSeedInput("");setStudy(null);setSilhouetteNotice(s.reason+" Review the settings, then generate the free silhouette.");
    }catch(e){if(scopeRef.current===scope)setErr(e instanceof Error?e.message:"Could not read the coastline lore.");}
    finally{if(scopeRef.current===scope)setBusy(false);}
  }
  async function generateArtFirst(){
    if(busy||guidedBusy||pending||workspaceUnavailable||!loreReady||!artworkFirst||generatingStudy.current===scope)return;
    generatingStudy.current=scope;setBusy(true);setStage("Checking saved world…");setErr(null);
    let started=false;
    try{
      const replacement=await prepareReplacement();if(!replacement)return;
      started=true;setSilhouetteAttempt("running");setStage("GPT Sunburst · generating native world artwork and tracing the coastlines…");setStudy(null);setQueueNotice("");
      setImg(null);setPlan(null);setFinal(false);setReviewed(false);setOriginalArtwork(null);setNativeArtwork(null);setArtworkTrace(null);generatedMeta.current=null;comparisonForm.current=null;
      const response=await generateArtworkFirst({data:{projectId,expected:replacement.expected,setup:replacement.setup,poles}});
      if(scopeRef.current!==scope)return;
      if(!response.ok)throw Error(response.error);
      cacheGuidedRevision(response.current);
      setStudy({key:studyKey,source:response.source,artwork:true,result:response.result});
      setSilhouetteAttempt("idle");
      setQueueNotice("Artwork and its editable coastline candidate are saved. Review the original and traced outline before continuing.");
    }catch(e){if(scopeRef.current===scope){if(started)setSilhouetteAttempt("failed");setErr(e instanceof Error?e.message:"Artwork-led generation failed.");}}
    finally{if(generatingStudy.current===scope)generatingStudy.current=null;if(scopeRef.current===scope)setBusy(false);void qc.invalidateQueries({queryKey:guidedKey});}
  }
  async function generateStudy(){
    if(busy||guidedBusy||pending||workspaceUnavailable||!loreReady||!requiresCoastline||generatingStudy.current===scope)return;
    generatingStudy.current=scope;
    setBusy(true);setStage("Checking active Atlas draft…");setErr(null);
    let started=false;
    try{
      const replacement=await prepareReplacement();if(!replacement)return;
      started=true;setSilhouetteAttempt("running");setStage(useAI?"GPT Image · drawing original continental silhouette…":"Generating original continental layout…");setStudy(null);setQueueNotice("");setImg(null);setPlan(null);setFinal(false);setReviewed(false);setOriginalArtwork(null);setNativeArtwork(null);generatedMeta.current=null;comparisonForm.current=null;
      if(useAI){
        const response=await generateSilhouette({data:{projectId,focusEntryId:focus?.type==="world"?focus.id:null,brief,settings:{count:Number(continents),balance:land,poles,composition,islands:islandDensity},workspace:replacement}});
        if(scopeRef.current!==scope)return;
        if(!response.ok){const source="source" in response&&typeof response.source==="string"?response.source:undefined;setStudy({key:studyKey,source,error:response.error});setSilhouetteAttempt("failed");return;}
        if(!response.current)throw Error("Could not confirm the saved silhouette. Refresh saved revisions before retrying.");
        cacheGuidedRevision(response.current);
        setStudy({key:studyKey,source:response.source,result:response.result,frameAdjusted:response.frameAdjusted});setSilhouetteAttempt("idle");return;
      }
      // Let the busy state paint before bounded geometry generation on a phone.
      await new Promise<void>(resolve=>setTimeout(resolve,0));
      const seed=seedInput.trim()?Number(seedInput):crypto.getRandomValues(new Uint32Array(1))[0];
      const settings={seed,count:Number(continents),balance:land,poles,composition,islands:islandDensity};
      const result=useNatural?await generateNaturalCoastlinesAsync(settings):generateProceduralCoastlines(settings);
      if(scopeRef.current!==scope)return;
      await saveLocalSilhouette(replacement,result.approved);
      if(scopeRef.current===scope){setStudy({key:studyKey,result});setSilhouetteAttempt("idle");}
    }catch(e){
      if(scopeRef.current===scope){if(started)setSilhouetteAttempt("failed");setErr(e instanceof Error?e.message:"Could not generate original continental geography.");}
    }finally{if(generatingStudy.current===scope)generatingStudy.current=null;if(scopeRef.current===scope)setBusy(false);void qc.invalidateQueries({queryKey:guidedKey});}
  }
  async function importSilhouette(file:File|string){
    if(busy||guidedBusy||pending||workspaceUnavailable||!useAI||generatingStudy.current===scope)return;
    if(typeof file!=="string"&&file.size>10*1024*1024){setErr("Use a silhouette image under 10 MB.");return;}
    generatingStudy.current=scope;setBusy(true);setStage("Checking active Atlas draft…");setErr(null);
    const url=typeof file==="string"?file:URL.createObjectURL(file);let started=false,preview=typeof file==="string"?file:undefined;
    try{
      const replacement=await prepareReplacement();if(!replacement)return;
      started=true;setSilhouetteAttempt("running");setStudy(null);setStage("Tracing the existing image · free");
      setImg(null);setPlan(null);setFinal(false);setReviewed(false);setOriginalArtwork(null);setNativeArtwork(null);generatedMeta.current=null;comparisonForm.current=null;
      const image=await loadImage(url),scale=Math.min(1,1536/image.naturalWidth,1536/image.naturalHeight),canvas=document.createElement("canvas");
      canvas.width=Math.round(image.naturalWidth*scale);canvas.height=Math.round(image.naturalHeight*scale);
      const ctx=canvas.getContext("2d");if(!ctx)throw Error("Could not inspect the silhouette image.");
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      preview=canvas.toDataURL("image/png");
      const {cropSilhouetteFrame,traceOriginalSilhouette}=await import("@/lib/ek/atlas-ai-silhouette");
      const crop=cropSilhouetteFrame(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
      canvas.width=crop.width;canvas.height=crop.height;
      const data=ctx.createImageData(crop.width,crop.height);data.data.set(crop.rgba);ctx.putImageData(data,0,0);
      const source=canvas.toDataURL("image/png"),result=traceOriginalSilhouette(crop.rgba,crop.width,crop.height,poles,land);
      if(scopeRef.current!==scope)return;
      await saveLocalSilhouette(replacement,result.approved);
      if(scopeRef.current===scope){setStudy({key:studyKey,source,result,frameAdjusted:crop.frameAdjusted,freeTrace:true});setSilhouetteAttempt("idle");}
    }catch(e){if(scopeRef.current===scope){const error=e instanceof Error?e.message:"Could not trace the image.";if(started){setSilhouetteAttempt("failed");setStudy({key:studyKey,source:preview,error,freeTrace:true});}else setErr(error);}}
    finally{if(typeof file!=="string")URL.revokeObjectURL(url);if(generatingStudy.current===scope)generatingStudy.current=null;if(scopeRef.current===scope)setBusy(false);void qc.invalidateQueries({queryKey:guidedKey});}
  }
  async function go() {
    if(busy||guidedBusy||pending||requiresCoastline&&!approvedCoastlines)return;
    setTracked(null);opened.current=null;
    setBusy(true); setErr(null); setQueueNotice(""); setPhysical(false);setOriginalArtwork(null);setNativeArtwork(null);comparisonForm.current=null;renderedEnvironment.current=undefined;setImg(null); setFinal(false); setPlan(null); setRegions([]); setReviewed(false);setGeneratedSize(size);setGeneration(n=>n+1);generatedMeta.current = null; setStage("Spark is planning…");
    try {
      const form = new FormData();
      form.set("project_id", projectId); form.set("kind", mode === "sketch" ? "sketch" : "world");
      if (mode === "sketch") {
        if (!sketch.current || sketch.current.isEmpty()) throw new Error("Sketch some land first.");
        const [w, h] = size.split("x").map(Number);
        sketchFile.current = await sketch.current.toFile(w, h); form.set("image", sketchFile.current); form.set("sketch_summary", sketch.current.summary());
      }
      if(mode==="lore"&&artworkModel!==TENCENT_IMAGE_MODEL){if(!supportsAtlasBenchmark(size))throw Error("Choose a standard-resolution map for Seedream 5.5.");form.set("artwork_model",artworkModel);}
      if (focus) form.set("region_name", focus.name); form.set("style_ref", styleRef); form.set("size", size);
      form.set("lat_north", String(latitudes.north)); form.set("lat_south", String(latitudes.south)); if (spanKm) form.set("span_km", String(spanKm));
      const subject = focus ? `${focus.name.slice(0,120)}${focus.summary ? ` — ${focus.summary.slice(0,200)}` : ""}` : "";
      const focusBrief = !focus ? "" : globeTexture && focus.type !== "world"
        ? `Show the entire planet, with ${subject} as the focal place. `
        : `A map of ${subject}. `;
      const layoutBrief = mode === "sketch" ? "" :
        `${continents} non-polar major continent${continents === "1" ? "" : "s"}${mode2 === "lore" && loreContinents.length ? ` — authored mainlands: ${loreContinents.filter(c=>landmassRole(c)==="major").map((c) => c.name + (c.summary ? ` (${c.summary.slice(0, 80)})` : "")).join("; ")}` : ""}; polar land and secondary islands are separate; land to sea balance: ${land}. ${spanKm ? `The map spans about ${fmtDist(spanKm)} from left to right, so size features accordingly. ` : ""}`;
      const compositionDirection=mode==="sketch"?"":composition==="central"?"Place the main continental mass across the central longitudes and middle latitudes; smaller landmasses offset around it. ":composition==="asymmetric"?"Use asymmetric, irregular continent spacing, contrasting ocean basins and a clearly populated interior. ":composition==="hemispheres"?"Use two unequal concentrations of land, one in each hemisphere, with open ocean between them and meaningful land in interior longitudes. ":"Use an organic irregular geographic arrangement with land in interior longitudes, not four corner clusters. ";
      form.set("brief", (focusBrief+compositionDirection+brief+" "+layoutBrief).slice(0,2000));
      form.set("context", geo.map((e) => `${e.name} (${e.type})${e.summary ? `: ${e.summary}` : ""}`).join("; ").slice(0, 1900));
      if(mode==="lore"&&canQueueFull&&background){
        const input=fullAtlasWorldInputSchema.parse({id:crypto.randomUUID(),projectId,brief:String(form.get("brief")??""),north:latitudes.north,south:latitudes.south,spanKm:spanKm??null,requestedBiomes,continentCount:Number(continents),focusEntryId:focus?.id??null,coastlineDetail,islandDensity,reliefDetail,landBalance:land,...(approvedCoastlines?{approvedCoastlines}:{}),...(artworkModel!==TENCENT_IMAGE_MODEL?{artworkModel}:{}),size,styleRef,regionDensity,label:focus?.name.slice(0,120)||"World map",context:String(form.get("context")??"")});
        setStage("Submitting full world generation…");
        try{
          const queued=await submitFull({data:input});
          if(!queued.ok)throw Error(queued.error);
          if(scopeRef.current===scope){setTracked({scope,id:queued.id});setQueueNotice("World submitted. Its finished artwork will open here automatically while you remain in Atlas.");}
        }catch(e){setQueueNotice("Submission could not be confirmed. Check the background queue before starting another map.");throw e;}
        finally{void qc.invalidateQueries({queryKey:queueKey});}
        return;
      }
      let imageDataUrl: string | null = null;
      if (mode === "sketch" && sketchFile.current) {
        const url = URL.createObjectURL(sketchFile.current);
        try { imageDataUrl = await downscale(url); } finally { URL.revokeObjectURL(url); }
      }
      const result = await planFn({ data: { projectId, brief: String(form.get("brief") ?? ""), north: latitudes.north, south: latitudes.south, spanKm: spanKm ?? null, imageDataUrl, requestedBiomes, globeTexture, aspect: WORLD_MAP_SIZES.find(s=>s.size===size)?.aspect, continentCount: Number(continents), focusEntryId: focus?.id ?? null, coastlineDetail, islandDensity, reliefDetail,landBalance:land,...(approvedCoastlines?{approvedCoastlines}:{}) } });
      if(scopeRef.current!==scope)return;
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
        const id=crypto.randomUUID();form.set("background_job",id);form.set("region_density",regionDensity);if(focus)form.set("focus_entry_id",focus.id);
        setStage("Submitting background artwork…");
        try{await queueAtlasMap(form);if(scopeRef.current===scope){setTracked({scope,id});setQueueNotice("Artwork submitted. The finished map will open here automatically while you remain in Atlas.");}}
        catch(e){setQueueNotice("Submission could not be confirmed. Check the background queue before starting another map.");throw e;}
        finally{void qc.invalidateQueries({queryKey:queueKey});}
        setPlan(null);setRegions([]);generatedMeta.current=null;comparisonForm.current=null;return;
      }
      setStage("Rendering the map artwork…");
      await generateMap(form, (src, f) => { if(scopeRef.current!==scope)return;setImg(src); setFinal(f); if(f){setReviewed(false);setOriginalArtwork(src);scrollToReview.current=true;} });
    } catch (e) { if(scopeRef.current===scope){setFinal(false); setErr((e as Error).message);} } finally { if(scopeRef.current===scope)setBusy(false); }
  }
  async function openQueued(job:AtlasMapJob){
    if(busy||guidedBusy||pending||job.status!=="completed")return;
    opened.current=job.id;setTracked(null);setBusy(true);setStage("Downloading finished map…");setErr(null);setQueueNotice("");
    try{
      const result=await getQueued({data:{projectId,id:job.id}});if(!result.ok)throw Error(result.error);
      const meta=result.meta,src=await loadQueuedMapImage(result.url,result.maxBytes,result.mime),globe=isGlobeMapSize(meta.size);
      await loadImage(src);if(scopeRef.current!==scope)return;
      const [w,h]=meta.size.split("x").map(Number);
      setStage("Preparing the geography review…");await new Promise<void>(resolve=>setTimeout(resolve,0));
      const regions=meta.plan.generationOverlays?.regions??proposeWorldRegions(meta.plan,meta.regionDensity,w/h,globe);
      if(scopeRef.current!==scope)return;
      generatedMeta.current={styleRef:meta.styleRef,brief:meta.brief,spanKm:meta.plan.spanKm??undefined,latitudes:meta.plan.latitudes,worldPlan:meta.plan,regions,loreEntryId:meta.focusEntryId??undefined};
      const form=new FormData();form.set("project_id",projectId);form.set("kind","world");form.set("style_ref",meta.styleRef);form.set("size",meta.size);form.set("brief",meta.brief);form.set("world_plan",JSON.stringify(meta.plan));
      form.set("lat_north",String(meta.plan.latitudes.north));form.set("lat_south",String(meta.plan.latitudes.south));if(meta.plan.spanKm)form.set("span_km",String(meta.plan.spanKm));
      if(meta.artworkModel)form.set("artwork_model",meta.artworkModel);
      comparisonForm.current=form;setPhysical(false);setMode("lore");setPlan(meta.plan);setRegions(regions);setOriginalArtwork(src);setImg(src);setFinal(true);setReviewed(false);setGeneratedSize(meta.size);scrollToReview.current=true;setGeneration(n=>n+1);
      setQueueNotice("Finished map is ready to review. Nothing is imported until you accept it.");
    }catch(e){if(scopeRef.current===scope)setErr(e instanceof Error?e.message:"Could not open the queued map.");}
    finally{if(scopeRef.current===scope)setBusy(false);}
  }
  useEffect(()=>{
    if(busy||!activeId||!activeJob||opened.current===activeId)return;
    if(activeJob.status==="completed"){opened.current=activeId;void openQueued(activeJob);}
    else if(activeJob.status==="failed"||activeJob.status==="expired"){setErr(activeJob.error??"Map generation could not finish.");setQueueNotice("");setTracked(null);}
  },[activeId,activeJob,busy]);
  useEffect(()=>{if(img&&final&&plan&&scrollToReview.current){scrollToReview.current=false;reviewRef.current?.scrollIntoView({block:"start",behavior:"smooth"});}},[generation,img,final,plan]);
  async function renderGuided(revision:GuidedRevision,local:boolean|AtlasFinalArtist|"saved"|"source",artwork?:AtlasFinalRenderSettings){
    if(busy||guidedBusy||pending||!canRenderGuided(revision.draft)||revision.draft.request.projectId!==projectId)return;
    setTracked(null);opened.current=null;setBusy(true);setErr(null);setQueueNotice("");setPhysical(false);setOriginalArtwork(null);setNativeArtwork(null);comparisonForm.current=null;renderedEnvironment.current=undefined;setImg(null);setFinal(false);setPlan(null);setRegions([]);setReviewed(false);setGeneratedSize(revision.draft.request.size);setGeneration(n=>n+1);generatedMeta.current=null;
    try{
      setStage("Checking saved approvals…");
      const latest=await getGuided({data:{projectId}});
      if(scopeRef.current!==scope)return;
      if(latest.current?.revision!==revision.revision||!canRenderGuided(latest.current.draft))throw Error("The saved workspace changed. Refresh and review its approvals before rendering.");
      const {request,physical}=latest.current.draft;
      const environment=local==="source"?latest.current.draft.sourceArtwork?.environment:local==="saved"?latest.current.draft.finalArtwork?.environment:artwork?.environment??DEFAULT_ATLAS_ENVIRONMENT;
      renderedEnvironment.current=environment;
      const selectedStyle=local==="source"?(latest.current.draft.sourceArtwork?.styleRef??request.styleRef):local==="saved"?(latest.current.draft.finalArtwork?.styleRef??request.styleRef):(artwork?.styleRef??request.styleRef);
      const placements=materializeLoreBindings(latest.current.draft);
      if(placements?.items.length){
        const ids=new Set(placements.items.map(i=>i.entryId));
        const entries=(await readResolvedAtlasLore(supabase,projectId,true)).filter(e=>ids.has(e.id));
        validateLorePlacements(placements,entries,physical);
      }
      const named=latest.current.draft.namedGeography?.approved?materializeNamedGeography(latest.current.draft.namedGeography,request.approvedCoastlines,await readNamedCatalog(supabase,projectId,request.focusEntryId,request.approvedCoastlines)):undefined;
      if(scopeRef.current!==scope)return;
      if(named&&placements&&placements.realmId!==named.realmId)throw Error("Optional lore placements must use the same world as named geography.");
      const sites=latest.current.draft.namedSites,routes=latest.current.draft.namedRoutes,water=latest.current.draft.namedWater;
      if(sites&&(!named||!sites.approved)||routes&&(!named||!sites?.approved||!routes.approved)||water&&(!named||!water.approved))throw Error("Approve the current named geography, site, route and water reviews before opening artwork for import.");
      const approved:WorldPlan={...physical,generationOverlays:{...(latest.current.draft.regionsApproved?{regions:latest.current.draft.regions}:(request.regionDensity==="off"||named)?{regions:[]}:{}),development:unboundDevelopment(latest.current.draft),...(named?{namedGeography:named}:{}),...(sites?.approved?{namedSites:sites}:{}),...(routes?.approved?{namedRoutes:routes}:{}),...(water?.approved?{namedWater:water}:{}),...(placements?.items.length?{lorePlacements:placements}:{})}};
      if(named){
        setStage("Checking reviewed world transfer…");
        const manifest=await readNamedWorldImport(supabase,projectId,approved);
        if(scopeRef.current!==scope)return;
        const {linkedIdentities,linkedFeatures,featureCount,omitted,unassignedOutlines}=manifest;
        setNamedTransfer({plan:approved,report:{linkedIdentities,linkedFeatures,featureCount,omitted,unassignedOutlines}});
      }else setNamedTransfer(null);
      setMode("lore");
      const [w,h]=request.size.split("x").map(Number);
      const proposed=latest.current.draft.regionsApproved?latest.current.draft.regions??[]:named?[]:proposeWorldRegions(approved,request.regionDensity,w/h,true);
      const form=new FormData();form.set("project_id",projectId);form.set("kind","world");form.set("style_ref",selectedStyle);form.set("size",request.size);form.set("brief",request.brief);form.set("context",request.context);form.set("world_plan",JSON.stringify(approved));form.set("lat_north","90");form.set("lat_south","-90");form.set("span_km",String(request.spanKm));form.set("region_name",request.label);form.set("region_density",request.regionDensity);
      if(request.focusEntryId)form.set("focus_entry_id",request.focusEntryId);
      if(request.artworkModel&&request.artworkModel!==TENCENT_IMAGE_MODEL)form.set("artwork_model",request.artworkModel);
      setPlan(approved);setRegions(proposed);generatedMeta.current={styleRef:local===true?layeredStyleRef(selectedStyle):selectedStyle,brief:request.brief,spanKm:request.spanKm,latitudes:approved.latitudes,worldPlan:approved,regions:proposed,loreEntryId:request.focusEntryId??undefined};comparisonForm.current=form;
      const fallbackToLocked=async(reason:string)=>{
        setStage("Rendering locked geography after rejecting artwork…");
        setQueueNotice(reason+" No automatic paid retry. Showing the geography-locked map instead.");
        const lockedWidth=4096,lockedHeight=2048;
        const src=(await renderLayeredMap(approved,lockedWidth,lockedHeight,selectedStyle,undefined,environment??DEFAULT_ATLAS_ENVIRONMENT)).toDataURL("image/png");
        if(scopeRef.current!==scope)return;
        if(generatedMeta.current)generatedMeta.current.styleRef=layeredStyleRef(selectedStyle);
        setGeneratedSize("4096x2048");setOriginalArtwork(null);setNativeArtwork(null);setPhysical(true);setImg(src);setFinal(true);scrollToReview.current=true;
      };
      if(typeof local==="string"){
        setStage(local==="source"||local==="saved"?"Opening saved original artwork…":atlasFinalLabel(local)+" · native high-resolution artwork…");
        let generated;
        try{generated=local==="saved"||local==="source"?await getFinalArtwork({data:{projectId,expected:latest.current.revision,sourceArtwork:local==="source"}}):await generateLayerImage({data:{projectId,expected:latest.current.revision,direction:artwork?.direction??"",stage:"final",artist:local,styleRef:selectedStyle,environment}});}
        finally{void qc.invalidateQueries({queryKey:[ "atlas-guided-workspace",owner,projectId]});}
        if(!generated.ok){if(generated.error.startsWith(ATLAS_ARTWORK_REJECTED)){await fallbackToLocked(generated.error);return;}throw Error(generated.error);}
        if(scopeRef.current!==scope)return;
        const response=await fetch(generated.source);
        if(!response.ok)throw Error("The original artwork could not be downloaded. Use Open saved original artwork to retry without generating again.");
        const blob=await response.blob();
        if(!blob.size||blob.size>18*1024*1024)throw Error("The saved artwork exceeds the download limit.");
        const raw=URL.createObjectURL(blob);
        try{
          const image=await loadImage(raw);
          if(scopeRef.current!==scope){URL.revokeObjectURL(raw);return;}
          const checked=await inspectMapImage(raw,approved,true).then(({report})=>guidedArtworkFailure(report)).catch(()=>guidedArtworkFailure(null));
          if(scopeRef.current!==scope){URL.revokeObjectURL(raw);return;}
          if(checked){URL.revokeObjectURL(raw);await fallbackToLocked(checked);return;}
          const stored=local==="source"?latest.current.draft.sourceArtwork:local==="saved"?latest.current.draft.finalArtwork:"current" in generated?generated.current.draft.finalArtwork:undefined;
          const artist=stored?.artist??(local==="saved"||local==="source"?"gpt":local);
          setNativeArtwork({width:image.naturalWidth,height:image.naturalHeight,requested:atlasFinalRequestLabel(artist),artist:atlasFinalLabel(artist),artworkId:stored?.id,adopted:local==="source"});
          // Preserve the complete native RGB artwork. Geographic overlays
          // and import review remain independent of the image.
          setOriginalArtwork(raw);setPhysical(false);setImg(raw);setFinal(true);scrollToReview.current=true;return;
        }catch(error){URL.revokeObjectURL(raw);throw error;}
      }
      if(local===true){
        setStage("Rendering approved geography…");
        await new Promise<void>(resolve=>setTimeout(resolve,0));
        const src=(await renderLayeredMap(approved,w,h,selectedStyle,undefined,environment)).toDataURL("image/png");
        if(scopeRef.current!==scope)return;setPhysical(true);setImg(src);setFinal(true);scrollToReview.current=true;return;
      }
      if(canQueue&&background){
        const queueMeta={plan:approved,size:request.size,styleRef:request.styleRef,brief:request.brief,regionDensity:request.regionDensity,focusEntryId:request.focusEntryId??null,label:request.label,artworkModel:request.artworkModel};
        if(!atlasQueueMetadataFits(queueMeta))throw Error("This detailed geography exceeds the background metadata limit. Turn off background artwork to render it in this session; approved layers are retained.");
        const id=crypto.randomUUID();form.set("background_job",id);setStage("Submitting approved artwork…");
        try{await queueAtlasMap(form);if(scopeRef.current===scope){setTracked({scope,id});setQueueNotice("Approved geography submitted for artwork only. Review the result when ready.");setPlan(null);setRegions([]);generatedMeta.current=null;comparisonForm.current=null;}}
        catch(e){if(scopeRef.current===scope)setQueueNotice("Artwork submission could not be confirmed. Check the background queue before retrying.");throw e;}
        finally{void qc.invalidateQueries({queryKey:queueKey});}
        return;
      }
      setStage("Rendering approved world artwork…");
      await generateMap(form,(src,finished)=>{if(scopeRef.current!==scope)return;setImg(src);setFinal(finished);if(finished){setOriginalArtwork(src);scrollToReview.current=true;}});
    }catch(e){if(scopeRef.current===scope){setErr(e instanceof Error?e.message:"Artwork could not be rendered.");setFinal(false);}}
    finally{if(scopeRef.current===scope)setBusy(false);}
  }
  function chooseArtwork(src:string,locked:boolean,lockedStyle?:string){
    const meta=generatedMeta.current;if(!meta)return;
    meta.styleRef=locked?(lockedStyle??"builtin:topographic"):String(comparisonForm.current?.get("style_ref")??meta.styleRef);
    setPhysical(locked);setImg(src);setReviewed(false);setReviewVersion(n=>n+1);
  }
  async function refineBiomeEdges(){
    if(!plan?.landmasses?.length||!plan.biomes.length||!originalArtwork||busy||guidedBusy||pending)return;
    setBusy(true);setErr(null);setStage("Blending internal biome edges…");
    try{
      const {report}=await inspectMapImage(originalArtwork,plan,true);
      if(guidedArtworkFailure(report))throw Error("Review artwork alignment before blending biome edges.");
      const {blendSavedBiomeArtwork}=await import("@/lib/ek/ai/atlas-biome-blend-client");
      const blob=await blendSavedBiomeArtwork(await loadImage(originalArtwork),plan);
      if(scopeRef.current!==scope)return;
      if(!blob){setQueueNotice("No internal biome edges were found to blend.");return;}
      const source=URL.createObjectURL(blob);setBlendedArtwork(source);chooseArtwork(source,false);
      setQueueNotice("Biome edge colour refinement is ready for review. The original native artwork and all geographic data remain unchanged.");
    }catch(e){if(scopeRef.current===scope)setErr(e instanceof Error?e.message:"Biome edge refinement failed.");}
    finally{if(scopeRef.current===scope)setBusy(false);}
  }
  async function recoverPlan(texture=false){
    if(!plan?.landmasses?.length||busy||guidedBusy)return;
    setBusy(true);setStage("Compositing locked geographic layers…");
    try{
      const [w,h]=generatedSize.split("x").map(Number),globe=isGlobeMapSize(generatedSize),style=String(comparisonForm.current?.get("style_ref")??generatedMeta.current?.styleRef??"builtin:painted");
      const source=texture&&originalArtwork?await loadImage(originalArtwork):undefined;
      const rendered=globe?await renderLayeredMap(plan,w,h,style,source,renderedEnvironment.current):renderPhysicalMap(plan,w,h,false);
      if(scopeRef.current!==scope)return;
      chooseArtwork(rendered.toDataURL("image/png"),true,globe?layeredStyleRef(style):undefined);setErr(null);
    }catch(e){if(scopeRef.current===scope)setErr(e instanceof Error?e.message:"The physical map could not be rendered.");}
    finally{if(scopeRef.current===scope)setBusy(false);}
  }
  const activeArtworkTrace=artworkTrace?.src===img&&artworkTrace.artworkId===nativeArtwork?.artworkId?artworkTrace:null;
  async function previewArtworkTrace(){
    if(busy||guidedBusy||pending||!originalArtwork||img!==originalArtwork||!nativeArtwork?.artworkId||nativeArtwork.adopted||!isGlobeMapSize(generatedSize))return;
    const source=originalArtwork,artworkId=nativeArtwork.artworkId;
    setBusy(true);setErr(null);setArtworkTrace(null);setStage("Tracing the original artwork…");
    try{
      const latest=await getGuided({data:{projectId}});
      if(scopeRef.current!==scope)return;
      if(!latest.current||latest.current.draft.planning||latest.current.draft.finalArtwork?.id!==artworkId)throw Error("Open the current saved original artwork before tracing it.");
      const image=await loadImage(source);
      if(Math.abs(image.naturalWidth/image.naturalHeight-2)>.02)throw Error("Only a full 2:1 world artwork can be traced.");
      const canvas=document.createElement("canvas");canvas.width=512;canvas.height=256;
      const ctx=canvas.getContext("2d");if(!ctx)throw Error("Artwork tracing is unavailable.");
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const {traceArtworkCoastline}=await import("@/lib/ek/atlas-artwork-coastline");
      const result=traceArtworkCoastline(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,latest.current.draft.request.approvedCoastlines.poles);
      if(scopeRef.current===scope)setArtworkTrace({src:source,artworkId,revision:latest.current.revision,result});
    }catch(e){if(scopeRef.current===scope)setErr(e instanceof Error?e.message:"Artwork tracing failed. Your saved draft is unchanged.");}
    finally{if(scopeRef.current===scope)setBusy(false);}
  }
  async function adoptArtworkTrace(){
    if(busy||guidedBusy||pending||!activeArtworkTrace)return;
    if(!window.confirm("Start a new draft from these traced coastlines? Existing imported maps and lore are unchanged. Earlier draft revisions are retained; you must review all new geographic placements."))return;
    setBusy(true);setErr(null);
    try{
      const response=await changeGuided({data:{projectId,expected:activeArtworkTrace.revision,action:{kind:"adoptArtwork",artworkId:activeArtworkTrace.artworkId,coast:activeArtworkTrace.result.approved}}});
      if(!response.ok)throw Error(response.error);
      if(scopeRef.current!==scope)return;
      cacheGuidedRevision(response.current);
      setArtworkTrace(null);setStudy(null);setSilhouetteAttempt("idle");setImg(null);setPlan(null);setRegions([]);setFinal(false);setReviewed(false);setOriginalArtwork(null);setNativeArtwork(null);setPhysical(false);comparisonForm.current=null;generatedMeta.current=null;
      setQueueNotice("New artwork-led draft saved. Approve the traced coastlines below, then rebuild and review the world layers. The original native artwork is saved for reuse.");
      requestAnimationFrame(()=>document.getElementById("atlas-guided-world")?.scrollIntoView({block:"start",behavior:"smooth"}));
    }catch(e){if(scopeRef.current===scope)setErr(e instanceof Error?e.message:"Could not save the artwork-led draft.");}
    finally{if(scopeRef.current===scope)setBusy(false);void qc.invalidateQueries({queryKey:guidedKey});}
  }
  async function useMap(includePlan:boolean){
    const meta=generatedMeta.current;
    if(!img||!final||!meta||(includePlan&&!reviewed))return;
    setBusy(true);
    try{
      const named=!!meta.worldPlan.generationOverlays?.namedGeography;
      if(named&&!includePlan)throw Error("A reviewed named world must retain its world data. Use map & world data instead.");
      if(includePlan&&!physical){const {report}=await inspectMapImage(img,meta.worldPlan,isGlobeMapSize(generatedSize));if((nativeArtwork||named)?!!guidedArtworkFailure(report):blocksPlannedArtwork(report))throw Error("This artwork does not match its geography closely enough. Keep the approved plan and choose different artwork or the geography-locked terrain map.");}
      // Preserve the provider original, not a recompressed canvas export.
      const file=img===originalArtwork&&nativeArtwork&&img.startsWith("blob:")?await (async()=>{const blob=await (await fetch(img)).blob();const ext=blob.type==="image/webp"?"webp":blob.type==="image/jpeg"?"jpg":"png";return new File([blob],"world-map."+ext,{type:blob.type});})():await dataUrlToFile(img,"world-map.png");
      if(includePlan&&meta.worldPlan.generationOverlays?.namedGeography){await readNamedWorldImport(supabase,projectId,meta.worldPlan);if(scopeRef.current!==scope)return;}
      const {worldPlan,regions,...artworkMeta}=meta;
      onUse(file,includePlan?meta:artworkMeta);
    }catch(e){setErr((e as Error).message);}finally{setBusy(false);}
  }
  return (
    <div className="grid min-w-0 gap-4 rounded-2xl border p-3 xl:grid-cols-2 xl:gap-6 xl:p-5">
      <div className="min-w-0 space-y-4">
        <div><p className="font-display text-xl">World builder</p><p className="text-sm text-muted-foreground">{savedRow?"Continue your saved world below, or open the new-draft settings to start over.":"Choose a world, then create its geography and artwork."}</p></div>
        {canQueue&&<details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Generation history ({queue.data?.jobs.length??0})</summary><div className="mt-2 space-y-2">
          <p className="text-xs text-muted-foreground">Completed artwork and its geography are retained for seven days. Deleting a generation does not delete an imported map.</p>
          {(queue.data?.jobs??[]).some(j=>j.status==="failed")&&<Button type="button" size="sm" variant="outline" disabled={!!generationDeletion.removing||busy||guidedBusy} onClick={()=>void deleteGenerations({kind:"failed"})}>{generationDeletion.removing==="failed"?"Clearing…":"Clear failed generations"}</Button>}
          {(queue.data?.jobs??[]).map(job=><div key={job.id} className="space-y-1 rounded border p-2"><p className="text-sm font-medium">{job.name}</p><p className="text-xs text-muted-foreground">{new Date(job.createdAt).toLocaleString()} · {job.status==="completed"?"Ready to review":job.status==="running"?(job.phase==="planning"?"Planning geography":"Generating artwork"):job.status}</p>{job.error&&<p className="text-xs text-destructive">{job.error}</p>}{job.status==="completed"&&<Button type="button" size="sm" variant="outline" disabled={busy||guidedBusy||pending} onClick={()=>void openQueued(job)}>Review map &amp; geography</Button>}{(job.status==="failed"||job.status==="completed")&&<Button type="button" size="sm" variant="ghost" className="min-h-10 text-destructive" disabled={busy||guidedBusy||!!generationDeletion.removing} onClick={()=>void deleteGenerations({kind:"one",id:job.id})}>{generationDeletion.removing===job.id?"Deleting…":"Delete generation"}</Button>}</div>)}
          <Button type="button" size="sm" variant="ghost" disabled={queue.isFetching} onClick={()=>void queue.refetch()}>Refresh background maps</Button>
        </div></details>}
        {queue.isError&&<p className="text-xs text-muted-foreground">Background status unavailable; ordinary map generation remains available. <Button size="sm" variant="ghost" onClick={()=>void queue.refetch()}>Retry</Button></p>}
        {queueNotice&&<p role="status" className="rounded border p-3 text-sm">{queueNotice}</p>}
        <details className="min-w-0 rounded-lg border p-3" open={!savedRow||mode==="sketch"||undefined}><summary className="cursor-pointer text-sm font-medium">{savedRow?"New draft / generation settings":"World setup"}</summary><fieldset disabled={busy||guidedBusy||pending} className="mt-3 min-w-0 space-y-3">
        <div className="inline-flex rounded-lg border p-0.5" role="tablist">
          {(["lore", "sketch"] as const).map((m) => <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setImg(null);setPlan(null);setReviewed(false); }} className={cn("rounded-md px-3 py-1.5 text-sm", mode === m ? "bg-accent font-medium" : "text-muted-foreground")}>{m === "lore" ? "From lore" : "Sketch it"}</button>)}
        </div>
        <div className="space-y-1.5"><Label htmlFor="lore-world">World from lore</Label><Select value={focus?.type === "world" ? focusId : "none"} onValueChange={(id) => { setFocusId(id === "none" ? "all" : id); setContinentModeRaw("auto"); setImg(null); setPlan(null); }}><SelectTrigger id="lore-world" aria-label="World from lore"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">New world / no existing world</SelectItem>{worlds.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent></Select></div>
        {mode==="lore"&&globeTexture&&<div className="space-y-2"><Label>Starting point</Label><div className="grid grid-cols-1 gap-2 sm:grid-cols-2"><button type="button" aria-pressed={!artworkFirst} onClick={()=>setStartMethod("geography")} className={cn("min-w-0 rounded-lg border p-3 text-left",!artworkFirst&&"border-primary bg-accent")}><strong className="block text-sm">Geography first · recommended</strong><span className="block text-xs text-muted-foreground">Trace and approve coastlines, place lore and terrain, then paint the locked world.</span></button><button type="button" aria-pressed={artworkFirst} onClick={()=>setStartMethod("artwork")} className={cn("min-w-0 rounded-lg border p-3 text-left",artworkFirst&&"border-primary bg-accent")}><strong className="block text-sm">Artwork first · alternative</strong><span className="block text-xs text-muted-foreground">Trace a new illustrated map. Painted terrain is harder to classify accurately.</span></button></div></div>}
        <div className="space-y-1.5"><Label>World direction (optional)</Label><Textarea rows={2} maxLength={1000} value={brief} onChange={e=>setBrief(e.target.value)} placeholder="e.g. one vast northern mainland, a scattered southern island chain"/></div>
        {mode==="lore"&&globeTexture&&<div className="space-y-2 rounded border p-2"><details className="min-w-0 text-xs"><summary className="cursor-pointer">{coastlineLore.length?coastlineLore.length+" linked world & continent entries":"No world lore selected"}</summary><p className="break-words text-muted-foreground pt-1">{coastlineLore.map(e=>e.name).join(", ")}</p></details>{!loreReady?<p className="text-xs text-muted-foreground" role="status">Loading world links or unable to resolve them. Refresh if this persists.</p>:<><p className="text-xs text-muted-foreground">{landmassCounts.mainland} mainland · {landmassCounts.islands} island chains · {landmassCounts.landPoles} land poles</p>{geographicReviews.length>0&&<details className="mt-1 text-xs"><summary className="cursor-pointer">{geographicReviews.length} geographic entries need world-link review (project-wide)</summary><ul className="max-h-48 overflow-auto space-y-1 pt-2">{geographicReviews.map(e=><li key={e.id}>{e.name} · {e.status==="unassigned"?"No resolved world":e.status==="conflict"?"Assigned world conflicts with location links":"Multiple possible worlds"}</li>)}</ul></details>}</>}{useProcedural&&<SparkButton type="button" actions={["write"]} variant="outline" className="w-full" disabled={!useProcedural||!coastlineLore.length||busy||guidedBusy||pending} onClick={()=>void readSilhouetteLore()}>Spark · suggest silhouette settings from lore</SparkButton>}{silhouetteNotice&&<p role="status" className="text-xs">{silhouetteNotice}</p>}</div>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3">
          {mode === "lore" && <><div className="space-y-1.5"><Label>Land / sea</Label><Select value={land} onValueChange={v=>setLand(v as LandBalance)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value="mostly ocean with islands">Mostly sea (5–24% land)</SelectItem><SelectItem value="balanced">Balanced (25–55% land)</SelectItem><SelectItem value="mostly land with inland seas">Mostly land (55–85% land)</SelectItem><SelectItem value="lore" disabled={useProcedural}>Follow lore · no fixed coverage</SelectItem></SelectContent></Select></div>
          <div className="space-y-1.5"><Label htmlFor="continent-count">Continents (excluding poles)</Label><Select value={mode2} onValueChange={setContinentModeRaw}><SelectTrigger id="continent-count" aria-label="Continents"><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value="lore" disabled={!loreContinents.length}>From lore ({landmassCounts.major} mainland)</SelectItem>{Array.from({length:MAX_PROCEDURAL_CONTINENTS},(_,i)=>String(i+1)).map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}</SelectContent></Select></div></>}
        </div>
        {requiresCoastline&&<div className="grid grid-cols-2 gap-2">{(["north","south"] as const).map(pole=><div key={pole} className="space-y-1.5"><Label htmlFor={pole+"-pole"}>{pole==="north"?"North":"South"} pole</Label><Select value={poles[pole]} onValueChange={v=>setPoles(old=>({...old,[pole]:v as PolarSettings[typeof pole]}))}><SelectTrigger id={pole+"-pole"}><SelectValue/></SelectTrigger><SelectContent><SelectItem value="lore" disabled={useProcedural}>Follow lore</SelectItem><SelectItem value="land">Polar land</SelectItem><SelectItem value="ice">Frozen ocean</SelectItem><SelectItem value="ocean">Ice-free ocean</SelectItem></SelectContent></Select></div>)}</div>}
        {artworkFirst&&<div className="space-y-1.5"><Label>Artwork style</Label><StylePicker projectId={projectId} value={styleRef} onChange={setStyleRef}/><p className="text-xs text-muted-foreground">GPT Sunburst · native 3840 × 1920 request · land and ocean must remain distinct for tracing.</p></div>}
        <details className="rounded-lg border p-3" open={mode==="sketch"||!globeTexture||undefined}><summary className="cursor-pointer text-sm font-medium">Advanced geography &amp; artwork settings</summary><div className="mt-3 space-y-3">
          <div className="space-y-1.5"><Label>Shape</Label><Select value={size} onValueChange={v=>{setSize(v);if(!supportsAtlasBenchmark(v))setArtworkModel(TENCENT_IMAGE_MODEL);}}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{WORLD_MAP_SIZES.map((o) => <SelectItem key={o.size} value={o.size}>{o.label}</SelectItem>)}</SelectContent></Select></div>
        {!artworkFirst&&<div className="space-y-1.5"><Label>Style</Label><StylePicker projectId={projectId} value={styleRef} onChange={setStyleRef} /></div>}
        {mode==="lore"&&!artworkFirst&&<div className="space-y-1.5"><Label htmlFor="world-artwork-model">Artwork generator</Label><Select value={artworkModel} onValueChange={v=>setArtworkModel(v as AtlasWorldArtworkModel)}><SelectTrigger id="world-artwork-model"><SelectValue/></SelectTrigger><SelectContent><SelectItem value={TENCENT_IMAGE_MODEL}>Tencent HY Image 3.5</SelectItem><SelectItem value="bytedance-seed/seedream-5-5" disabled={!supportsAtlasBenchmark(size)}>Seedream 5.5 · alternative</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">Both use the same world plan. Seedream uses standard resolution; Tencent supports high resolution.</p></div>}
        {mode==="lore"&&<div className="space-y-1.5"><Label htmlFor="world-composition">Continent arrangement</Label><Select value={composition} onValueChange={v=>setComposition(v as ProceduralCoastlineSettings["composition"])}><SelectTrigger id="world-composition"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="organic">Organic · varied</SelectItem><SelectItem value="central">Dominant central mainland</SelectItem><SelectItem value="asymmetric">Asymmetric oceans & continents</SelectItem><SelectItem value="hemispheres">Uneven hemispheric groups</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">A creative layout preference. Explicit lore and sketches take priority.</p></div>}
        {mode==="lore"&&globeTexture&&!artworkFirst&&<div className="space-y-1.5"><Label htmlFor="geography-method">Geography generator</Label><Select value={geographyMethod} onValueChange={v=>{setGeographyMethod(v as "gpt"|"coordinates"|"procedural"|"heightfield");if(v==="heightfield"||v==="procedural"){if(land==="lore")setLand("balanced");if(poles.north==="lore"||poles.south==="lore")setPoles({north:poles.north==="lore"?"ice":poles.north,south:poles.south==="lore"?"land":poles.south});}}}><SelectTrigger id="geography-method"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="gpt">GPT Image silhouette · recommended</SelectItem><SelectItem value="heightfield">Natural heightfield · free fallback</SelectItem><SelectItem value="procedural">Structured continents · free / exact count</SelectItem><SelectItem value="coordinates">Spark coordinate planner · legacy</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">{useAI?"GPT Image invents the continent silhouette from geographic lore. Atlas checks and traces the result before approval.":useNatural?"Continuous spherical terrain creates irregular coastlines, peninsulas and island chains. Continent count is a preference, not forced packing. Review against your lore.":useProcedural?"Structured seeded outlines with an exact major-continent count. Review them against your lore before approving.":"Spark proposes vector geography from lore. The original coastline preview is not used in this legacy mode. Review its layout carefully."}</p><p className="text-xs text-muted-foreground">GPT Image replaces the retired Seedream silhouette option. Free procedural alternatives remain available. The Earth-shape check is a screening heuristic; review the actual image.</p></div>}
        {useProcedural&&<div className="space-y-1.5"><p className="text-xs text-muted-foreground">Choose an explicit land/sea range and both pole types. Up to 24 major mainlands, excluding both poles. Natural heightfields may join polar land to other landmasses; the mainland count is approximate.</p><Label htmlFor="coastline-seed">Coastline seed (optional)</Label><input id="coastline-seed" inputMode="numeric" value={seedInput} onChange={e=>setSeedInput(e.target.value)} placeholder="Random each time" maxLength={10} className="w-full rounded-md border bg-background px-3 py-2 text-sm" /><p className="text-xs text-muted-foreground">Enter the same seed and settings to reproduce a coastline; leave blank for free variations.</p></div>}
        {mode==="lore"&&<details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Geological detail</summary><div className="mt-3 space-y-3">
          <div className="space-y-1.5"><Label htmlFor="coastline-detail">Coastlines</Label><Select disabled={requiresCoastline} value={requiresCoastline?"exact":coastlineDetail} onValueChange={v=>setCoastlineDetail(v as WorldGeology["coastlineDetail"])}><SelectTrigger id="coastline-detail"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="natural">Natural detail</SelectItem><SelectItem value="exact">Preserve planned outline</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">{requiresCoastline?"The approved outline is locked for the terrain and artwork stages.":"Natural detail adds bays and headlands. For a new whole world with a land/sea target, Atlas can also separate overlapping or undersized proposed continents before rendering. Preserve the outline or follow lore for fixed authored geography."}</p></div>
          <div className="space-y-1.5"><Label htmlFor="island-density">Islands &amp; archipelagos</Label><Select value={islandDensity} onValueChange={v=>setIslandDensity(v as WorldGeology["islandDensity"])}><SelectTrigger id="island-density"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="lore">Follow world lore</SelectItem><SelectItem value="sparse">Sparse islands</SelectItem><SelectItem value="archipelago">More island chains</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">Guides Spark's initial geography; existing lore takes priority. Ocean shelf depths are estimated from the resulting coastline.</p></div>
          <div className="space-y-1.5"><Label htmlFor="relief-detail">Mountain &amp; terrain relief</Label><Select value={reliefDetail} onValueChange={v=>setReliefDetail(v as ReliefDetailMode)}><SelectTrigger id="relief-detail"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="smooth">Smooth planned relief</SelectItem><SelectItem value="natural">Natural valleys &amp; foothills</SelectItem><SelectItem value="rugged">Rugged mountain flanks</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">Refines established mountain slopes before drainage and climate are calculated. Planned peaks, ridge crests and existing watercourses are protected.</p></div>
        </div></details>}
        {mode==="lore"&&<div className="space-y-1.5"><Label htmlFor="region-density">Proposed geographic regions</Label><Select value={regionDensity} onValueChange={v=>setRegionDensity(v as RegionDensity)}><SelectTrigger id="region-density"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="off">None</SelectItem><SelectItem value="sparse">Sparse</SelectItem><SelectItem value="moderate">Moderate</SelectItem><SelectItem value="dense">Dense</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">Draft dashed areas derived from the world geography, not countries. You can edit or link them after accepting the world data.</p></div>}
        {globeTexture && <p className="text-xs text-muted-foreground">A pole-to-pole map for both the flat Atlas and Globe view.</p>}
        {(mode==="sketch"||!globeTexture||!artworkFirst&&geographyMethod==="coordinates")&&<div className="space-y-1.5"><Label>Map of</Label><Select value={focusId} onValueChange={setFocusId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
          <SelectItem value="all">The whole world</SelectItem>{places.map((e) => <SelectItem key={e.id} value={e.id}>{e.name} · {e.type}</SelectItem>)}</SelectContent></Select></div>}
        <div className="space-y-1.5"><Label>How big is it?</Label><Select value={worldSize} onValueChange={setWorldSize}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{WORLD_SIZES.map((w) => <SelectItem key={w.id} value={w.id}>{w.label} · {fmtDist(w.km)} across</SelectItem>)}</SelectContent></Select>
          <p className="text-xs text-muted-foreground">Unlocks distances, a scale bar and travel times. Change it any time in map settings.</p></div>
        {geo.length > 0 && <p className="text-xs text-muted-foreground">Uses your lore: {geo.map((e) => e.name).join(", ")}</p>}
        {canQueue&&mode==="lore"&&!artworkFirst&&<label className="flex items-start gap-2 rounded border p-2 text-sm"><input type="checkbox" checked={background} onChange={e=>setBackground(e.target.checked)} className="mt-1"/><span>{canQueueFull?"Generate entire world in background":"Render artwork in background"}<span className="block text-xs text-muted-foreground">{canQueueFull?"After submission, geography and artwork run independently. Review the finished world in Spark Activity.":"Keep Atlas open through geography planning and submission. Then continue elsewhere; the artwork is saved to Activity."}</span></span></label>}
        </div></details>
        </fieldset></details>
        {busy&&<p role="status" className="text-sm text-muted-foreground">{stage}</p>}
        {activeId&&<div role="status" className="rounded-md border p-3 text-sm"><strong>{statusText}</strong><p className="mt-1 text-xs text-muted-foreground">You can leave Atlas and reopen the job in Spark Activity.</p><Button type="button" size="sm" variant="ghost" disabled={queue.isFetching} onClick={()=>void queue.refetch()}>Refresh status</Button></div>}
        {err && <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{err}</p>}
        {requiresCoastline&&<details className="min-w-0 rounded-lg border p-3" open={!savedRow||!!currentStudy||undefined}>
          <summary className="cursor-pointer font-medium">{artworkFirst?(savedRow?"Create a different illustrated world":"Create artwork & trace geography"):(savedRow?"Generate a different coastline":"Create the coastline")}</summary><div className="mt-3 space-y-3">
          <p className="text-xs text-muted-foreground">A successful generation creates an unlocked draft. Previous drafts remain in saved revisions; failed generations do not replace them.</p>
          {workspaceUnavailable&&<p role="status" className="text-xs text-muted-foreground">{savedWorkspace.isError?"Saved workspace is unavailable. Refresh before spending coins.":savedRow?.draft.planning?"Finish or recover the current layer before generating a new silhouette.":"Checking saved workspace…"}</p>}
          <p className="text-xs text-muted-foreground">{artworkFirst?"GPT Sunburst creates the full native map first. Atlas traces its land and water into an editable coastline candidate for your review.":useAI?"GPT Image draws an original black-and-white image from your world and continent lore. Atlas rejects recognizable Earth geography and invalid traces before you can save it.":"Generate an original seeded layout locally. Black is permanent land; white is ocean."} Polar ice is separate. The approved outlines are locked before other layers.</p>
          {artworkFirst?<SparkButton type="button" actions={mapCoinActions("4096x2048")} className="w-full min-h-11 whitespace-normal" disabled={busy||guidedBusy||pending||workspaceUnavailable||!loreReady||!guidedSetup.success} onClick={()=>void generateArtFirst()}>Generate world artwork &amp; trace · GPT Sunburst</SparkButton>:useAI?<SparkButton type="button" actions={mapCoinActions("1536x1024")} className="w-full min-h-11 whitespace-normal" disabled={busy||guidedBusy||pending||workspaceUnavailable||!loreReady||!guidedSetup.success} onClick={()=>void generateStudy()}>{currentStudy?"Regenerate silhouette · GPT Image":"Generate silhouette with AI · GPT Image"}</SparkButton>:<Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal" disabled={busy||guidedBusy||pending||workspaceUnavailable||!loreReady||!guidedSetup.success} onClick={()=>void generateStudy()}>{seedInput.trim()?"Generate from seed · free":currentStudy?"Reroll original coastline · free":"Generate original coastline · free"}</Button>}
          {useAI&&<label className="block rounded border p-2 text-xs"><span className="font-medium">Trace an existing silhouette · free</span><span className="block text-muted-foreground">Reuse the original black-and-white map image without another AI generation.</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy||guidedBusy||pending||workspaceUnavailable||!loreReady||!guidedSetup.success} className="mt-2 block max-w-full text-xs" onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void importSilhouette(file);}}/></label>}
          {study&&!currentStudy&&<p className="text-xs text-muted-foreground">Setup changed. Your saved outline remains available below; generate again only if you want a different coastline.</p>}
          {currentStudy&&<div className="space-y-2">
            {currentStudy.source&&<><p className="text-xs font-medium">{currentStudy.artwork?"Original native artwork":"Original silhouette image"}</p><img src={currentStudy.source} alt={currentStudy.artwork?"Original native world artwork":"Original black and white continent silhouette"} className="block w-full rounded border"/><Button asChild variant="ghost" size="sm"><a href={currentStudy.source} download={currentStudy.artwork?"atlas-original.png":"atlas-silhouette.png"}>{currentStudy.artwork?"Save original artwork":"Save original silhouette image"}</a></Button></>}
            {currentStudy.error&&<div className="space-y-2"><div role="alert" className="rounded border border-destructive/40 p-2 text-sm text-destructive">{currentStudy.error}{!currentStudy.freeTrace&&" The failed-generation refund path applies; check coin history."}</div>{useAI&&currentStudy.source&&<Button type="button" className="w-full min-h-11 whitespace-normal" disabled={busy||guidedBusy||pending||workspaceUnavailable||!loreReady||!guidedSetup.success} onClick={()=>void importSilhouette(currentStudy.source!)}>Retry this image trace · free</Button>}</div>}
            {currentStudy.frameAdjusted&&<p role="status" className="rounded border p-2 text-xs">Detected neutral framing outside the map. Removed only that padding and normalized the remaining world to its 2:1 projection. Review the corrected map and traced coastlines.</p>}
            {currentStudy.result&&<>{currentStudy.source&&<p className="text-xs font-medium">Validated editable coastline trace</p>}<div className="overflow-hidden rounded border"><svg viewBox="0 0 1000 500" role="img" aria-label="Approved-preview land, oceans and polar caps" className="block w-full">
             <rect width={1000} height={500} fill="white"/>
             {currentStudy.result.approved.rings.map((r,i)=><polygon key={i} points={r.map(([x,y])=>x*1000+","+y*500).join(" ")} fill="black"/>)}
            </svg></div>
            <p className="text-sm font-medium">{Math.round(currentStudy.result.coverage*100)}% land · {"majorCount" in currentStudy.result?(useNatural?"About ":"")+currentStudy.result.majorCount+" major continents + "+currentStudy.result.secondaryCount+" minor islands":currentStudy.result.nonPolarCount+" non-polar landmasses"}{currentStudy.result.polarCount?" + "+currentStudy.result.polarCount+" polar landmass(es)":""}</p>
            <p className="text-xs text-muted-foreground">Largest landmass: {Math.round(currentStudy.result.largestShare*100)}% of planned land. {"overlap" in currentStudy.result?"Land alignment: "+(currentStudy.result.overlap*100).toFixed(1)+"%. ":""}{"edgeAlignment" in currentStudy.result?"Coastline alignment: "+(currentStudy.result.edgeAlignment*100).toFixed(1)+"%. "+currentStudy.result.vertices+" boundary points. ":""}{currentStudy.result.approved.proceduralSeed!==undefined?"Seed: "+currentStudy.result.approved.proceduralSeed+". ":""} Coverage is measured on the rectangular map, not spherical surface area.</p>
            {"method" in currentStudy.result&&currentStudy.result.method==="dense"&&<p className="text-xs text-muted-foreground">Dense layout uses irregular ocean corridors; secondary island creation is omitted when space is limited.</p>}
            {currentStudy.result.largestShare<.25&&land!=="mostly ocean with islands"&&<p className="text-xs text-destructive">Land is relatively fragmented. Review whether this is the continental layout you want.</p>}
            {savedPreview&&savedRow&&!savedRow.draft.coastlineLocked?<Button type="button" className="h-auto min-h-11 w-full whitespace-normal" disabled={busy||guidedBusy||pending||workspaceUnavailable} onClick={()=>void approveCurrentSilhouette()}>Approve coastlines &amp; continue to regions</Button>:savedPreview&&savedRow?.draft.coastlineLocked?<p className="text-xs font-medium">This coastline is approved and locked.</p>:<p className="text-xs text-destructive">This preview is not the active saved draft. Refresh before approving geography.</p>}</>}
            <Button type="button" variant="ghost" size="sm" disabled={busy||guidedBusy||pending} onClick={()=>{setStudy(null);setSilhouetteAttempt("idle");}}>Hide image preview</Button>
          </div>}
          <p className="text-xs text-muted-foreground">{artworkFirst?"One high-resolution map generation charge. If tracing or saving fails, the normal failed-generation refund path applies. A successful result retains the native original in the draft.":useAI?"One standard map generation charge. Invalid images are rejected within the server refund path; no automatic paid retry. Successful outlines are automatically saved as the current draft; download the original image preview if you want to keep it.":"Free previews use no AI or Spark coins."} Later layers use the locked geography.</p>
        </div></details>}
        {silhouetteAttempt==="running"?<p role="status" className="rounded border p-3 text-xs">Generating the new world draft. Previous work remains saved.</p>:silhouetteAttempt==="failed"?<div className="space-y-2 rounded border p-3 text-xs"><p>The new draft was not confirmed as saved. Previous work remains in revision history. Check the error before retrying, or resume the saved draft.</p><Button type="button" size="sm" disabled={busy||guidedBusy||pending} variant="outline" onClick={()=>{setStudy(null);setSilhouetteAttempt("idle");void qc.invalidateQueries({queryKey:guidedKey});}}>Resume saved workspace</Button></div>:<AtlasGuidedWorkspace key={scope+":"+(savedRow?.draft.silhouetteReview?"review":"layers")} projectId={projectId} owner={owner} previewed={savedPreview} presentation={guidedPresentation.success?guidedPresentation.data:null} disabled={busy||pending} onBusy={setGuidedBusy} onRender={renderGuided}/>}
        <details className="rounded-lg border p-3" open={!requiresCoastline||undefined}><summary className="cursor-pointer text-sm font-medium">{requiresCoastline?"Advanced · quick world (legacy)":"Generate map"}</summary><div className="mt-2 flex flex-wrap gap-2">
          {requiresCoastline&&<p className="w-full text-xs text-muted-foreground">Skips the separate layer reviews. Use the saved layered builder for more control.</p>}
          {img && final ? <>
            <SparkButton actions={mapCoinActions(size, true)} variant="outline" disabled={busy||guidedBusy||pending||requiresCoastline&&!approvedCoastlines} onClick={go}><RefreshCw className="mr-1.5 h-4 w-4" />Again</SparkButton>
            {mode==="sketch"&&<Button variant="outline" disabled={busy} onClick={()=>{setImg(null);setPlan(null);setReviewed(false);}}>Back to sketch</Button>}
          </> : <SparkButton actions={mapCoinActions(size, true)} variant="spark" className="w-full" disabled={busy||guidedBusy||pending||requiresCoastline&&!approvedCoastlines} onClick={go}><Sparkles className="mr-1.5 h-4 w-4" />{busy ? stage : pending ? "World generation submitted" : requiresCoastline?"Generate approved world":"Ignite with Spark"}</SparkButton>}
        </div></details>
        {plan && <details className="border-t pt-3 text-sm"><summary className="cursor-pointer font-medium">Proposed world data</summary><p className="mt-2 text-xs text-muted-foreground">Earth-like defaults · north up · {plan.latitudes.north}° to {plan.latitudes.south}°</p><p className="mt-2">{plan.landmasses?.length?Math.round((plannedLandCoverage(plan)??0)*100)+"% planned land · ":""}{plan.elevation.peaks.length} peaks · {plan.elevation.ridges.length} ranges · {plan.rivers.length} rivers · {plan.lakes.length} lakes</p><p className="mt-1 text-xs text-muted-foreground">{plan.elevation.notes}</p>{plan.elevation.detail&&<p className="mt-2 text-xs text-muted-foreground">{plan.elevation.detail.mode==="rugged"?"Rugged":"Natural"} procedural relief · reproducible elevation model with protected planned watercourses.</p>}{plan.geology&&<p className="mt-2 text-xs text-muted-foreground">{plan.landmasses?.length??0} planned landmasses · {plan.geology.refinedLandmasses} coastlines refined{plan.geology.oceanDepthModel?" · Approximate ocean shelf and depth model":""}. {plan.coastlineSource==="procedural"?" Procedural coastline seed: "+plan.coastlineSeed+".":" Island preference is a planning guide, not a guaranteed count."}</p>}<ul className="mt-2 space-y-1 text-xs">{plan.biomes.map((b, i) => <li key={i}><b>{b.kind.replaceAll("-", " ")}{b.fantasy ? " · fantasy" : ""}</b> — {b.reason}</li>)}</ul>{worldPlanWarnings(plan, WORLD_MAP_SIZES.find((s) => s.size === generatedSize)?.aspect).map((w) => <p key={w} className="mt-2 text-xs text-destructive">{w}</p>)}<p className="mt-2 text-xs text-muted-foreground">Approximate planning data; compare it with the artwork before accepting. Nothing is saved yet.</p></details>}
        {img&&final&&<p className="text-xs text-muted-foreground">Current controls apply to the next generation. The preview keeps the settings used to create it.</p>}
      </div>
      {img&&final&&plan?<div ref={reviewRef} className="min-w-0 scroll-mt-20 space-y-3"><WorldArtworkReview key={generation+":"+reviewVersion} physical={physical} nativeArtwork={img===originalArtwork?nativeArtwork??undefined:undefined} strictGeography={!!nativeArtwork||!!plan.generationOverlays?.namedGeography} biomeEdgesBlended={!!blendedArtwork&&img===blendedArtwork} onBlendBiomes={nativeArtwork&&originalArtwork&&img===originalArtwork&&plan.biomes.length&&isGlobeMapSize(generatedSize)?()=>void refineBiomeEdges():undefined} onOriginal={nativeArtwork&&originalArtwork&&img!==originalArtwork?()=>chooseArtwork(originalArtwork,false):undefined} onRecover={plan.landmasses?.length?()=>void recoverPlan():undefined} onConstrain={plan.landmasses?.length&&originalArtwork&&isGlobeMapSize(generatedSize)?()=>void recoverPlan(true):undefined} src={img} plan={plan} namedCoverage={namedTransfer?.plan===plan?namedTransfer.report:undefined} regions={regions} globe={isGlobeMapSize(generatedSize)} reviewed={reviewed} onReviewed={setReviewed} busy={busy} onAcceptArtwork={()=>void useMap(false)} onAcceptPlan={()=>void useMap(true)} onTraceArtwork={!plan.generationOverlays?.namedGeography&&img===originalArtwork&&nativeArtwork?.artworkId&&!nativeArtwork.adopted&&isGlobeMapSize(generatedSize)?()=>void previewArtworkTrace():undefined} traceCandidate={activeArtworkTrace?.result.approved.rings} onAdoptArtwork={activeArtworkTrace?()=>void adoptArtworkTrace():undefined} onCancelTrace={activeArtworkTrace?()=>setArtworkTrace(null):undefined}/>
      {comparisonForm.current&&originalArtwork&&<details className="min-w-0 rounded-lg border p-2"><summary className="cursor-pointer text-sm font-medium">Advanced · compare artwork generators</summary><AtlasArtworkComparison key={generation} form={comparisonForm.current} plan={plan} size={generatedSize} original={originalArtwork} active={img} busy={busy} setBusy={setBusy} onChoose={chooseArtwork}/></details>}</div>:mode === "sketch" && !img ? <div className={cn(busy && "pointer-events-none opacity-70")}><SketchCanvas aspect={WORLD_MAP_SIZES.find((o) => o.size === size)?.aspect ?? 1.5} handle={sketch} /></div> : (
      <div className="relative grid min-h-60 self-start place-items-center overflow-hidden rounded-lg border bg-canvas">
        {mode === "sketch" && img && final && <Button size="sm" variant="secondary" className="absolute left-2 top-2 z-10" onClick={() => setImg(null)}>Back to sketch</Button>}
        {img ? <img src={img} alt="Generated world map" className={cn("w-full transition-[filter]", final ? "blur-0" : "blur-2xl")} />
          : <p className={cn("p-6 text-center text-sm text-muted-foreground", busy && "animate-pulse")}>{busy ? stage : activeId ? statusText : "Your map will appear here. Nothing is saved until you use it."}</p>}
      </div>)}
    </div>
  );
}
