import { usePlacementRelief } from "./usePlacementRelief";
import type { SculptSurface } from "./SculptCanvas";
import { PaintedWater } from "./PaintedWater";
import { TerrainSculptor, type SculptSource } from "./TerrainSculptor";
import { drawingBasis } from "@/lib/ek/atlas-drawing-store";
import {layerRevision,acceptedPhysicalBasis,physicalLayerValues,reviewAtlasLayers} from "@/lib/ek/atlas-layer-model";
import {plannedLandMask,currentPhysicalGeography,geographyLandMask,simulateAtlasClimate,climateFeedbackAvailable} from "@/lib/ek/world-geography";
import {hydrologyPath,hydrologySchema,type Hydrology} from "@/lib/ek/hydrology";
import { useGeographyPlanning } from "./GeographyPlanning";
import type {RoutePlanningRequest} from "@/lib/ek/journey-workspace";
import { planningGridFromRaster,type PlannedRoute } from "@/lib/ek/geography-planning";
import { useSurvey } from "./ClimateSurvey";
import { useHydrology } from "./HydrologyEditor";
import { TerrainDraftControls, TerrainDraftOverlay } from "./TerrainDraftEditor";
import { addTerrainFeature, moveTerrainFeature, manualTerrainDraft, terrainDraftWarnings, type TerrainAction, type TerrainSelection } from "@/lib/ek/terrain-edit";
import { SparkButton } from "@/components/ek/SparkButton";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Mountain, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { SparkIcon } from "@/components/ek/SparkIcon";
import { analyzeElevation } from "@/lib/ek/ai/elevation.functions";
import { downscale, loadImage, annotateMap } from "@/lib/ek/ai/map-gen-client";
import { cleanModel, matchesMapArtwork, validateElevationLand, terrainGridSize, automaticContourInterval, contourPaths, elevColor as elevColorAny, elevationPath, fmtAlt, heightAt, heightfield, reliefImage, type ElevationModel, type ElevationRamp } from "@/lib/ek/elevation";
import { landMask, smoothMask } from "@/lib/ek/landmass";
import type { Pt } from "@/lib/ek/geometry";
import { blurField, greennessOf, markFertile, childLatitudes, LAT_PRESETS, NATURAL_BIOMES, classifyBiome, cleanLatitudes, climatePath, equatorY, latAt, windAt, type Latitudes } from "@/lib/ek/climate";
import { mapGrid } from "@/lib/ek/map-grid";
import { transformOf } from "@/lib/ek/maps";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { DrawnSurface } from "@/lib/ek/atlas-drawn-surface";
import { activeVisual } from "@/lib/ek/atlas-visual-revisions";
import { featuresQuery, layersQuery, qk, signedUrl, type MapRow, type Feature } from "@/lib/ek/api";
import { plannedBiomeAt, worldPlanPath } from "@/lib/ek/world-plan";
import { loadElevation, loadLatitudes, loadWorldPlan,loadInheritedLatitude,inheritedLatitudeKey,loadWater } from "@/lib/ek/map-files";

import type { TerrainView as View } from "@/lib/ek/atlas-view";
const hex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const TEMP_RAMP: [number, [number, number, number]][] = [[-25, [70, 90, 170]], [-5, [120, 170, 220]], [5, [150, 210, 190]], [15, [230, 220, 120]], [22, [240, 150, 60]], [30, [200, 50, 40]]];
const noPlacementHeight = (_point: Pt) => null;
const fmtLat = (v: number) => `${Math.abs(Math.round(v))}°${v > 0 ? "N" : v < 0 ? "S" : ""}`;

async function landGrid(url: string, gw: number, gh: number) {
  const img = await loadImage(url);
  const c = document.createElement("canvas"); c.width = gw; c.height = gh;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("This browser could not prepare the terrain raster.");
  g.drawImage(img, 0, 0, gw, gh);
  const px = g.getImageData(0, 0, gw, gh).data;
  return Object.assign(smoothMask(landMask(px, gw, gh), gw, gh), { green: blurField(greennessOf(px, gw * gh), gw, gh, 3) });
}

/** Elevation lens: token-colored heat relief and crisp vector survey contours. */
export function useElevation({ map, url, drawing, drawnAreas, allowSculpt=true, spanKm, active, readForGlobe = false, placementRelief = false, placementWater = false, sculptSurface, onEnterSculpt, interactive = true, canEdit, fertile = [], planningAllowed=false, planningAnchors=[], planningResources=[], maps=[], onPlanRoute, onPlanSite, onPlanFocus }: { drawnAreas?:Feature[];allowSculpt?:boolean;drawing?: DrawnSurface | "pending" | "error"; maps?:MapRow[]; planningAllowed?:boolean; planningAnchors?:{id:string;name:string;point:Pt}[];planningResources?:Pt[];onPlanRoute?:(r:PlannedRoute,name:string)=>Promise<void>;onPlanSite?:(p:Pt,name:string)=>Promise<void>;onPlanFocus?:(p:Pt)=>void; map: MapRow; url: string | null | undefined; spanKm: number | null; active: boolean; readForGlobe?: boolean; placementRelief?: boolean; placementWater?: boolean; sculptSurface?: SculptSurface; onEnterSculpt?: ()=>void; interactive?: boolean; canEdit: boolean; fertile?: { kind: "area" | "marker"; geometry: Pt[] }[] }) {
  const path = elevationPath(map.project_id, map.id);
  const qc = useQueryClient();
  const [sculptEntry,setSculptEntry]=useState<"brush"|"river"|"lake"|null>(null);
  const sculpting=sculptEntry!==null;
  const readData = active || readForGlobe || sculpting;
  // A placement guide only needs the accepted terrain, coastline and water.
  // Keep latitude inheritance, climate simulation and editing tools inactive.
  const visibleBase = !!map.image_path && (drawing === undefined || (typeof drawing === "object" && drawing.landmasses.length > 0));
  const readPlacement = placementRelief && visibleBase;
  const modelQuery = useQuery({ queryKey: ["elevation", path], queryFn: () => loadElevation(path), enabled: readData || readPlacement, staleTime: 5 * 60_000 });
  const { data: savedModel, isPending: modelPending } = modelQuery;
  const model = matchesMapArtwork(savedModel, map.image_path) ? savedModel : null;
  const analyze = useServerFn(analyzeElevation);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<ElevationModel | null>(null);
  const preview = draft && draft.sourceImagePath === map.image_path ? draft : null;
  const estimateBasis=useRef<string|null>(null);
  const draftBasis=useRef<string|null>(null);
  const [manual,setManual]=useState(false);
  const [selection,setSelection]=useState<TerrainSelection|null>(null);
  const [action,setAction]=useState<TerrainAction|null>(null);
  const [points,setPoints]=useState<Pt[]>([]);
  const [past,setPast]=useState<ElevationModel[]>([]);
  const [future,setFuture]=useState<ElevationModel[]>([]);
  const [reviewed,setReviewed]=useState(false);
  const [previewRelief,setPreviewRelief]=useState(false);
  const [editError,setEditError]=useState("");
  function resetDraft(){
    setDraft(null);draftBasis.current=null;estimateBasis.current=null;setManual(false);setSelection(null);setAction(null);setPoints([]);setPast([]);setFuture([]);setReviewed(false);setPreviewRelief(false);setEditError("");
  }
  function beginDraft(next:ElevationModel,manually=false){
    resetDraft();draftBasis.current=JSON.stringify(savedModel??null);setDraft(next);setManual(manually);setProbe(null);
  }
  function commitTerrain(next:ElevationModel,nextSelection?:TerrainSelection|null){
    if(!preview||busy||!canEdit)return;
    setPast(old=>[...old.slice(-39),preview]);setFuture([]);setDraft(next);
    if(nextSelection!==undefined)setSelection(nextSelection);
    setReviewed(false);setEditError("");setProbe(null);
  }
  function undoTerrain(){
    if(!preview||!past.length||busy||!canEdit)return;
    setFuture(old=>[preview,...old].slice(0,40));setDraft(past.at(-1)!);setPast(old=>old.slice(0,-1));setSelection(null);setReviewed(false);setEditError("");
  }
  function redoTerrain(){
    if(!preview||!future.length||busy||!canEdit)return;
    setPast(old=>[...old.slice(-39),preview]);setDraft(future[0]);setFuture(old=>old.slice(1));setSelection(null);setReviewed(false);setEditError("");
  }
  function arm(next:TerrainAction|null){
    setAction(next);setPoints([]);setEditError("");
  }
  useEffect(()=>{
    if(!draft)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);
  },[draft]);
  const [showRelief, setShowRelief] = useState(true);
  const [showContours, setShowContours] = useState(true);
  const [strength, setStrength] = useState(100);
  const [probe, setProbe] = useState<{ p: Pt; m: number; t?: number; rain?: number; biome?: string; wind?: string; lat: number } | null>(null);
  const W = map.width ?? 1024, H = map.height ?? 1024;
  const { gw, gh } = terrainGridSize(W, H);
  const [contourInterval, setContourInterval] = useState("auto");

  const latPath = climatePath(map.project_id, map.id);
  const latQuery = useQuery({ queryKey: ["climate-lat", latPath], queryFn: () => loadLatitudes(latPath), enabled: readData, staleTime: 5 * 60_000 });
  const { data: savedLat, isPending: latPending } = latQuery;
  const planPath = worldPlanPath(map.project_id, map.id);
  const planQuery = useQuery({ queryKey: ["world-plan", planPath], queryFn: () => loadWorldPlan(planPath), staleTime: 5 * 60_000, enabled: readData || readPlacement });
  const { data: savedPlan, isPending: planPending } = planQuery;
  const worldPlan = matchesMapArtwork(savedPlan, map.image_path) && (!savedPlan?.elevation.sourceImagePath || savedPlan.elevation.sourceImagePath === map.image_path) ? savedPlan : null;
  const readParent = readData && !!map.parent_map_id && !latPending && !planPending && !savedLat && !worldPlan && !latQuery.isError && !planQuery.isError;
  const parentLatQuery = useQuery({queryKey:inheritedLatitudeKey(map,maps),queryFn:()=>loadInheritedLatitude(map,maps),enabled:readParent,staleTime:0});
  const inherited=readParent?parentLatQuery.data:null;
  const inheritedLat=inherited?.latitudes??null;
  const lat = savedLat ?? worldPlan?.latitudes ?? inheritedLat ?? cleanLatitudes({ north: 90, south: -90 });
  const latitudeSource = savedLat ? "Saved latitude settings" : worldPlan ? "Accepted world plan" : inheritedLat ? "Inherited from "+(inherited?.source??"ancestor")+(inherited?.assumed?" (assumed world latitudes)":"") : map.scale === "world" ? "Assumed pole-to-pole world" : "Latitude not yet set";
  const latKnown = !!(savedLat || worldPlan || inheritedLat || map.scale === "world");
  const surface = typeof drawing === "object" ? drawing : null;
  const hasCoast = !!worldPlan?.landmasses?.length || !!surface?.landmasses.length;
  // Imported maps have their artwork in the original file. Drawn maps keep that
  // file as a permanent base, with each rendered version stored separately.
  const estimatePath = drawing === undefined ? map.image_path : surface?.estimatePath;
  const latestEstimate = useRef(estimatePath);
  useEffect(() => { latestEstimate.current = estimatePath; }, [estimatePath]);
  const waterPath=hydrologyPath(map.project_id,map.id);
  const placementModel = model ?? worldPlan?.elevation ?? null;
  const readPlacementSurface = readPlacement && !!placementModel && !modelPending && !planPending && !modelQuery.isError && !planQuery.isError;
  const physicalWaterQuery=useQuery({queryKey:["hydrology",waterPath],queryFn:()=>loadWater(waterPath),enabled:(readData&&(hasCoast||sculpting))||readPlacementSurface||(placementWater&&visibleBase),staleTime:60_000});
  const savedWater=physicalWaterQuery.data;
  const placementWaterUnder = useMemo(() =>
    !sculpting && placementWater && visibleBase && physicalWaterQuery.isSuccess && savedWater && matchesMapArtwork(savedWater,map.image_path)
      ? <PaintedWater water={savedWater} width={W} height={H} land={surface?.landmasses}/> : null,
    [sculpting,placementWater,visibleBase,physicalWaterQuery.isSuccess,savedWater,map.image_path,W,H,surface]);
  const acceptedWater=matchesMapArtwork(savedWater,map.image_path)?savedWater:worldPlan;
  const terrainReadError = drawing === "error" || modelQuery.isError || latQuery.isError || planQuery.isError || (readParent && parentLatQuery.isError) || (hasCoast&&physicalWaterQuery.isError);
  const terrainLoading = readData && (drawing === "pending" || modelPending || latPending || planPending || (readParent && parentLatQuery.isPending) || (hasCoast&&physicalWaterQuery.isPending));
  const geography=useMemo(()=>terrainReadError||terrainLoading?null:currentPhysicalGeography(worldPlan,acceptedWater,surface?.landmasses),[worldPlan,acceptedWater,surface,terrainReadError,terrainLoading]);
  const layerReview=useMemo(()=>{
   if(!worldPlan?.landmasses?.length||terrainReadError||terrainLoading)return null;
   const aspect=W/H,baseline=worldPlan.layerBasis??acceptedPhysicalBasis(worldPlan,aspect,worldPlan.sourceImagePath??map.image_path);
   return {legacy:!worldPlan.layerBasis,rows:reviewAtlasLayers(baseline,physicalLayerValues({plan:worldPlan,aspect,imagePath:map.image_path,spanKm,latitudes:lat,elevation:model??null,water:acceptedWater??null}))};
  },[worldPlan,terrainReadError,terrainLoading,W,H,map.image_path,spanKm,lat,model,acceptedWater]);
  const staleTerrain = (!!savedModel && !model) || (!!savedPlan && !worldPlan);
  const [view, setView] = useState<View>("elevation");
  const [latSaving,setLatSaving]=useState(false);
  const latWrite=useRef(false);
  async function saveLat(next: Latitudes) {
    if(!canEdit || latWrite.current || terrainReadError || terrainLoading)return;
    next=cleanLatitudes({...next,wind:next.wind??lat.wind});
    latWrite.current=true;setLatSaving(true);
    try {
      const up=await supabase.storage.from("project-files").upload(latPath,new Blob([JSON.stringify(next)],{type:"application/json"}),{upsert:true,contentType:"application/json"});
      if(up.error)throw new Error("Couldn't save the latitudes. Previous settings retained.");
      qc.setQueryData(["climate-lat",latPath],next);void qc.invalidateQueries({queryKey:["atlas-inherited-latitude",map.project_id]});setProbe(null);
    }catch(e){toast.error((e as Error).message);}
    finally{latWrite.current=false;setLatSaving(false);}
  }
  const maskQuery = useQuery({ queryKey: ["landgrid", map.project_id, map.id, map.image_path, gw, gh], enabled: !!url && (active||sculpting||readPlacementSurface) && drawing === undefined && !hasCoast && !terrainLoading && !terrainReadError, staleTime: Infinity, queryFn: () => map.image_path ? signedUrl(map.image_path).then((src) => landGrid(src, gw, gh)) : Promise.resolve(null) });
  const mask = useMemo(()=>{
    if(terrainLoading||terrainReadError)return null;
    // A pending/failed accepted-plan read is never interpreted as permission to infer new geography.
    if(hasCoast)return geography?Object.assign(geographyLandMask(geography,gw,gh)!,{green:undefined}):null;
    if (surface) return Object.assign(new Uint8Array(gw * gh), {green: undefined});
    return maskQuery.data;
  },[geography,surface,hasCoast,terrainLoading,terrainReadError,gw,gh,maskQuery.data]);
  useEffect(() => { setReviewed(false); setProbe(null); }, [mask]);
  const water=useHydrology({map,spanKm,active:active&&view==="water",readForPlanning:active&&view==="planning"&&planningAllowed,interactive,canEdit,terrainBusy:terrainReadError||terrainLoading,elevation:model,plan:worldPlan,mask,gw,gh});

  const editActive=!!preview&&manual&&active&&interactive&&view==="elevation"&&canEdit&&!terrainReadError&&!terrainLoading;
  const manualWarnings=useMemo(()=>preview&&manual?terrainDraftWarnings(preview,mask,gw,gh):[],[preview,manual,mask,gw,gh]);
  function beginManual(){
    if(!map.image_path||!mask||!canEdit||busy||terrainReadError||terrainLoading)return;
    if(preview){setManual(true);setEditError("");return;}
    beginDraft(manualTerrainDraft(model,map.image_path),true);
  }
  function finishTerrain(){
    if(!preview||!editActive||busy||action?.type!=="add"||action.kind==="peak")return;
    try{
      const next=addTerrainFeature(preview,action.kind,points);
      commitTerrain(next.model,next.selection);arm(null);
    }catch(e){setEditError((e as Error).message);}
  }
  function editTap(point:Pt){
    if(!editActive||!preview)return false;
    if(busy||!action)return true;
    if(point.some(n=>!Number.isFinite(n)||n<0||n>1)){setEditError("Tap inside the map artwork.");return true;}
    try{
      if(action.type==="move"){
        commitTerrain(moveTerrainFeature(preview,action.selection,point,action.vertex),action.selection);arm(null);
      }else if(action.kind==="peak"){
        const next=addTerrainFeature(preview,"peak",[point]);commitTerrain(next.model,next.selection);arm(null);
      }else if(points.length>=40){setEditError("A terrain shape can have up to 40 points. Finish it or undo a point.");}
      else if(points.some(p=>Math.hypot(p[0]-point[0],p[1]-point[1])<.000001)){setEditError("Choose a different point.");}
      else {setPoints(old=>[...old,point]);setEditError("");}
    }catch(e){setEditError((e as Error).message);}
    return true;
  }
  const editHint=editActive?(action?.type==="move"?"Tap the new position":action?.type==="add"?action.kind==="peak"?"Tap to place a peak":"Tap to trace · "+points.length+" points":"Terrain draft · unsaved"):null;
  const displayModel=view==="elevation"&&preview&&manual&&previewRelief?preview:model;
  const canShowRelief = visibleBase && !!placementModel && !staleTerrain && !terrainReadError && !physicalWaterQuery.isError && (hasCoast || !maskQuery.isError);
  const placementReady = canShowRelief && readPlacementSurface && physicalWaterQuery.isSuccess && !terrainLoading;
  const needsHeights = active || (placementReady && displayModel === placementModel);
  const hf = useMemo(() => (needsHeights && mask ? (displayModel ? heightfield(displayModel, mask, gw, gh) : new Float32Array(gw * gh)) : null), [needsHeights, displayModel, mask, gw, gh]);
  const placement = usePlacementRelief({
    width: gw, height: gh, mask,
    model: placementReady ? placementModel : null,
    savedHeights: displayModel === placementModel ? hf : null,
    visibleLand: worldPlan?.landmasses?.length ? surface?.landmasses : undefined,
    importedLakes: !hasCoast ? acceptedWater?.lakes : undefined,
  });
  const cellKm = (spanKm ?? 3000) / gw;
  const fertileField = useMemo(() => markFertile(mask?.green, fertile, gw, gh), [mask, gw, gh, JSON.stringify(fertile)]); // eslint-disable-line react-hooks/exhaustive-deps
  const wrapLongitude = map.scale === "world" && Math.abs(W / H - 2) < 0.05 && lat.north === 90 && lat.south === -90;
  const climate = useMemo(() => (active && (view === "temperature" || view === "biomes" || view === "planning"&&planningAllowed) && (latKnown||view==="planning") && !terrainLoading && !terrainReadError && hf && mask ? simulateAtlasClimate(hf, mask, gw, gh, lat, cellKm, fertileField, wrapLongitude,{geography,climateFeedback:worldPlan?.climateFeedback,seasonalClimate:worldPlan?.seasonalClimate}) : null), [active, view, hf, mask, gw, gh, lat.north, lat.south, lat.wind, cellKm, fertileField, wrapLongitude, latKnown, terrainLoading, terrainReadError,planningAllowed,geography,worldPlan?.climateFeedback,worldPlan?.seasonalClimate]); // eslint-disable-line react-hooks/exhaustive-deps
  const planningGrid=useMemo(()=>active&&view==="planning"&&planningAllowed&&!terrainReadError&&!terrainLoading&&mask&&hf&&climate?planningGridFromRaster({width:gw,height:gh,land:mask,heights:hf,temp:climate.temp,rain:climate.rain,latitudes:lat,spanKm:spanKm??3000,world:wrapLongitude}):null,[active,view,planningAllowed,terrainReadError,terrainLoading,mask,hf,climate,gw,gh,lat.north,lat.south,lat.wind,spanKm,wrapLongitude]);
  const planning=useGeographyPlanning({seasonalSettings:worldPlan?.seasonalClimate,active:active&&view==="planning"&&planningAllowed,interactive,grid:planningGrid,keyId:map.id+":"+map.image_path,canEdit,hasScale:!!spanKm,hasElevation:!!model,hasLatitudes:latKnown,anchors:planningAnchors,resources:planningResources,onRivers:r=>{water.proposeRivers(r);setView("water");},waterReady:water.readyForProposal,onRoute:onPlanRoute??(async()=>{throw Error("Route editing unavailable.");}),onSite:onPlanSite??(async()=>{throw Error("Site editing unavailable.");}),onFocus:onPlanFocus??(()=>{})});
  const biomeAt = (k: number) => plannedBiomeAt(worldPlan, [((k % gw) + 0.5) / gw, (Math.floor(k / gw) + 0.5) / gh], (fertileField?.[k] ?? 0) > 0.12) ?? classifyBiome(climate?.temp[k] ?? 0, climate?.rain[k] ?? 0, hf?.[k] ?? 0);
  const [raster, setRaster] = useState<{source: string | null; view: View; model: ElevationModel | null | undefined; mask:Uint8Array; climate:ReturnType<typeof simulateAtlasClimate>|null; image: string} | null>(null);
  const img = raster && raster.source === map.image_path && raster.view === view && raster.model===displayModel && raster.mask===mask && raster.climate===climate ? raster.image : null;
  const maximum = useMemo(() => hf?.reduce((a, b) => Math.max(a, b), 0) ?? 0, [hf]);
  const requestedStep = contourInterval === "auto" ? automaticContourInterval(maximum) : Number(contourInterval);
  const step = Math.max(requestedStep, Math.ceil(maximum / 100 / requestedStep) * requestedStep);
  const contours = useMemo(() => active && !terrainReadError && !terrainLoading && view === "elevation" && displayModel && showContours && (!preview || (manual&&previewRelief)) && hf && mask ? contourPaths(hf, mask, gw, gh, step) : null, [active, terrainReadError, terrainLoading, view, displayModel, showContours, preview, manual, previewRelief, hf, mask, gw, gh, step]);
  useEffect(() => {
    if (!hf || !mask || !active || terrainReadError || terrainLoading) { setRaster(null); return; }
    if (view === "water" || view === "planning") { setRaster(null); return; }
    if (view !== "elevation") {
      if (!climate) { setRaster(null); return; }
      const px = new Uint8ClampedArray(gw * gh * 4);
      for (let k = 0; k < gw * gh; k++) {
        if (!mask[k]) continue;
        const c = view === "temperature" ? elevColorAny(climate.temp[k], TEMP_RAMP) : hex(biomeAt(k).color);
        px[k * 4] = c[0]; px[k * 4 + 1] = c[1]; px[k * 4 + 2] = c[2]; px[k * 4 + 3] = 255;
      }
      const cv = document.createElement("canvas"); cv.width = gw; cv.height = gh;
      const ctx = cv.getContext("2d"); if (!ctx) return;
      ctx.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, gw, gh), 0, 0);
      setRaster({source:map.image_path,view,model:displayModel,mask,climate,image:cv.toDataURL("image/png")}); return;
    }
    if (!displayModel) { setRaster(null); return; }
    const cellM = ((spanKm ?? 3000) * 1000) / gw;
    const tokens = getComputedStyle(document.documentElement);
    const heights = [0, 300, 900, 1800, 3000, 6000];
    const names = ["low", "mid", "rise", "high", "peak", "summit"];
    const swatch = document.createElement("canvas"); swatch.width = 1; swatch.height = 1;
    const swatchContext = swatch.getContext("2d", { willReadFrequently: true });
    if (!swatchContext) return;
    const ramp: ElevationRamp = names.map((name, i) => {
      // The CSS compiler may serialize rgb tokens as hex; let the browser resolve any CSS color.
      swatchContext.fillStyle = tokens.getPropertyValue(`--terrain-${name}`).trim();
      swatchContext.fillRect(0, 0, 1, 1);
      const values = swatchContext.getImageData(0, 0, 1, 1).data;
      return [heights[i], [values[0], values[1], values[2]]];
    });
    const px = reliefImage(hf, mask, gw, gh, cellM, ramp);
    const cv = document.createElement("canvas"); cv.width = gw; cv.height = gh;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, gw, gh), 0, 0);
    setRaster({source:map.image_path,view,model:displayModel,mask,climate,image:cv.toDataURL("image/png")});
  }, [hf, mask, active, terrainReadError, terrainLoading, spanKm, gw, gh, view, climate, displayModel, worldPlan, fertileField, map.image_path]); // eslint-disable-line react-hooks/exhaustive-deps

  async function verifyTerrain(next: ElevationModel, basis:string|null) {
    const { data: current, error } = await supabase.from("maps").select("image_path,visual_artwork").eq("id", map.id).eq("project_id", map.project_id).single();
    if (error || !current || current.image_path !== next.sourceImagePath) {
      throw new Error("Atlas could not confirm this artwork is current. Reload before saving elevation.");
    }
    if (estimateBasis.current && (estimateBasis.current !== estimatePath ||
      estimateBasis.current !== activeVisual({...map, ...current})?.path)) {
      throw new Error("The rendered surface changed. Discard this estimate and review the current map.");
    }
    const latest=await loadElevation(path);
    if(basis===null||JSON.stringify(latest)!==basis)throw new Error("Saved elevation changed while this draft was open. Discard the draft and reload before editing.");
  }
  async function saveModel(next:ElevationModel, basis=draftBasis.current) {
    await verifyTerrain(next,basis);
    // Cache the canonical representation returned by loadElevation.
    next=cleanModel(next);
    const saved = await supabase.storage.from("project-files").upload(path, new Blob([JSON.stringify(next)], { type: "application/json" }), { upsert: true, contentType: "application/json" });
    if (saved.error) throw new Error("Couldn't save the elevation.");
    qc.setQueryData(["elevation", path], next);
    invalidatePhysical();
    return next;
  }
  function invalidatePhysical(){
    void qc.invalidateQueries({queryKey:["journey-physical",map.project_id,map.id]});
    void qc.invalidateQueries({queryKey:["detail-physical",map.project_id,map.id]});
    void qc.invalidateQueries({queryKey:["parent-visual-physical",map.id]});
  }

  async function restorePlannedElevation() {
    if (!worldPlan || !mask || !canEdit || terrainReadError || terrainLoading) return;
    setBusy(true);
    try {
      const planned=cleanModel({ ...worldPlan.elevation, sourceImagePath: map.image_path ?? undefined });
      const checked=validateElevationLand(planned,mask,gw,gh);
      beginDraft(checked);
      toast.info("Review the planned terrain against this artwork before saving.");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runSpark() {
    const sourceImagePath = map.image_path;
    if (!sourceImagePath || !estimatePath || !mask || !canEdit || terrainReadError || terrainLoading) return;
    setBusy(true);
    try {
      const src=await signedUrl(estimatePath);
      const [imageDataUrl,gridImageDataUrl]=await Promise.all([downscale(src,1536),annotateMap(src,1536,{grid:mapGrid(map.width,map.height)})]);
      if (latestEstimate.current !== estimatePath) throw Error("The map changed. Reopen it before estimating elevation.");
      const r = await analyze({ data: { mapId: map.id, sourceImagePath, imageDataUrl,gridImageDataUrl } });
      if (!r.ok) { toast.error(r.error); return; }
      if (r.sourceImagePath !== sourceImagePath || latestEstimate.current !== estimatePath) throw Error("The map changed during estimation. The draft was discarded.");
      const next = validateElevationLand(cleanModel({ ...r.model, ...(model?.sculpt?{sculpt:model.sculpt}:{}),sourceImagePath }), mask, gw, gh);
      if (!next.peaks.length && !next.ridges.length && !next.plateaus.length) {
        toast.error("Spark found no clear terrain features on this artwork.");
        return;
      }
      beginDraft(next,true);estimateBasis.current = surface ? estimatePath : null;setPreviewRelief(true);
      if(r.rejected)toast.info(r.rejected+" inconsistent terrain shapes were omitted. Review the proposed relief before saving.");
    } catch (error) { toast.error((error as Error).message || "Spark couldn't read the terrain."); } finally { setBusy(false); }
  }

  async function acceptDraft() {
    if (!preview || !canEdit || busy || terrainReadError || terrainLoading || action || (manual&&manualWarnings.length&&!reviewed)) return;
    setBusy(true);
    try {
      await saveModel(preview);
      resetDraft(); setProbe(null);
      toast.success("Elevation saved for this map");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    if(!canEdit||busy||terrainReadError)return;
    const removed = await supabase.storage.from("project-files").remove([path]);
    if (removed.error) { toast.error("Couldn't remove the saved elevation."); return; }
    qc.setQueryData(["elevation", path], null); setProbe(null);
  }

  const survey = useSurvey(JSON.stringify([latPath,map.image_path]), { mask, climate, width: gw, height: gh, heights: hf }, y => latAt(lat,y), angle => windAt(angle, lat.wind), active && (view === "temperature" || view === "biomes"));
  useEffect(()=>setProbe(null),[map.image_path,view,model,lat.north,lat.south,lat.wind]);
  function tap(p: Pt) {
    if (!active || !mask || terrainReadError || terrainLoading || (view !== "elevation" && !climate)) return;
    p=[Math.max(0,Math.min(1,p[0])),Math.max(0,Math.min(1,p[1]))];
    const i = Math.min(gw - 1, Math.floor(p[0] * gw)), j = Math.min(gh - 1, Math.floor(p[1] * gh)), k = j * gw + i;
    const la = latAt(lat, p[1]);
    const m = mask[k] && model ? heightAt(model, p[0], p[1], gw / gh) : 0;
    setProbe({ p, m, lat: la, wind: windAt(la,lat.wind).belt, ...(climate && mask[k] ? { t: climate.temp[k], rain: climate.rain[k], biome: biomeAt(k).label } : {}) });
  }

  const eq = equatorY(lat);
  const terrainRaster: ReactNode = active && !terrainReadError && !terrainLoading && (img || contours || view !== "elevation") ? <div className="pointer-events-none absolute inset-0 select-none" data-terrain-overlay>
    {view !== "elevation" && latKnown && !terrainReadError && !terrainLoading && <svg aria-label="Latitude lines" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
      {[-60, -30, 30, 60].filter((v) => v < lat.north && v > lat.south).map((v) => { const y = ((lat.north - v) / (lat.north - lat.south)) * 100; return <line key={v} x1="0" x2="100" y1={y} y2={y} stroke="white" strokeOpacity="0.45" strokeDasharray="1 1.5" strokeWidth="1" vectorEffect="non-scaling-stroke" />; })}
      {eq !== null && <line x1="0" x2="100" y1={eq * 100} y2={eq * 100} stroke="#f5b54a" strokeWidth="2" vectorEffect="non-scaling-stroke" data-equator />}
    </svg>}
    {view !== "elevation" && climate && survey.overlay}
    {img && (view === "elevation" ? showRelief : !!climate) && <img src={img} alt="" width={W} height={H} style={{ opacity: (view === "elevation" ? strength : survey.opacity) / 100 }} className="absolute inset-0 h-full w-full max-w-none" />}
    {contours && (contours.major || contours.minor) && <svg aria-label="Elevation contour lines" viewBox={`0 0 ${gw} ${gh}`} preserveAspectRatio="none" className={`absolute inset-0 h-full w-full terrain-contours ${showRelief ? "terrain-contours-over-relief" : ""}`}>
      {!showRelief && <path d={contours.major} className="terrain-contour-case" strokeWidth="2" vectorEffect="non-scaling-stroke" opacity={0.6} />}
      <path d={contours.minor} strokeWidth="0.65" vectorEffect="non-scaling-stroke" opacity={showRelief ? 0.44 : 0.72} />
      <path d={contours.major} strokeWidth="1.25" vectorEffect="non-scaling-stroke" opacity={showRelief ? 0.8 : 0.98} />

    </svg>}
  </div> : null;
  const under:ReactNode=view==="planning"?planning.overlay:view==="water"?water.overlay:active&&!terrainReadError&&!terrainLoading&&view==="elevation"&&preview?<>{manual&&previewRelief&&terrainRaster}<TerrainDraftOverlay draft={preview} selection={selection} action={action} points={points} aspect={W/H}/></>:terrainRaster;
  const highest = !model?.sculpt?model?.peaks.reduce((a, b) => (b.m > (a?.m ?? -1) ? b : a), null as ElevationModel["peaks"][number] | null):null;
  const sculptProblem=(!allowSculpt||!canEdit)?"Switch to an editable map with visible terrain.":
    terrainReadError||physicalWaterQuery.isError||(!hasCoast&&!surface&&maskQuery.isError)?"Could not read the saved terrain or water. Return to the map and retry.":
    !map.image_path||(!url&&!surface&&!hasCoast&&!terrainLoading)?"Open the map artwork before sculpting.":
    mask&&!mask.includes(1)?"No visible land to sculpt. Draw land or show its layer first.":"";
  function openSculpt(entry:"brush"|"river"|"lake"="brush"){
    if(!allowSculpt||!canEdit||busy||preview||water.hasDraft)return;
    onEnterSculpt?.();
    setSculptEntry(entry);
  }
  const sculptSource=useMemo<SculptSource|null>(()=>{
    if(!sculpting||sculptProblem||!mask||!map.image_path||terrainLoading||physicalWaterQuery.isPending)return null;
    let land:Uint8Array=mask;
    if(!hasCoast&&acceptedWater?.lakes.length){
      const lakes=plannedLandMask({landmasses:acceptedWater.lakes.map(l=>l.pts),lakes:[]},gw,gh);
      land=mask.map((v,i)=>lakes[i]?0:v);
    }
    const rings=new Set(surface?.landmasses.map(layerRevision));
    const features=drawnAreas?.filter(f=>f.map_id===map.id&&f.project_id===map.project_id&&!f.is_secret&&rings.has(layerRevision(f.geometry)))??[];
    return {land,width:gw,height:gh,spanKm,features,rivers:acceptedWater?.rivers??[],lakes:acceptedWater?.lakes??[],
      model:manualTerrainDraft(model??worldPlan?.elevation,map.image_path),basis:JSON.stringify(savedModel??null),
      waterBasis:layerRevision([savedWater??null,savedPlan??null])};
  },[sculpting,sculptProblem,mask,map.image_path,map.id,map.project_id,terrainLoading,physicalWaterQuery.isPending,hasCoast,acceptedWater,drawnAreas,surface,gw,gh,spanKm,model,worldPlan,savedModel,savedWater,savedPlan]);
  async function saveSculpt(next:ElevationModel,source:SculptSource,added:Hydrology["rivers"]=[],terrainChanged=true,addedLakes:Hydrology["lakes"]=[]){
    if(!canEdit||!allowSculpt||busy||!sculptSource||preview||water.hasDraft)throw Error("Finish the current map edit before saving.");
    setBusy(true);
    try{
      const [latestWater,latestPlan,latestAreas,latestLayers]=await Promise.all([
        loadWater(waterPath),loadWorldPlan(planPath),
        source.features.length?qc.fetchQuery({...featuresQuery(map.id),staleTime:0}):null,
        source.features.length?qc.fetchQuery({...layersQuery(map.project_id),staleTime:0}):null,
      ]);
      if(latestAreas&&latestLayers){
        const ids=new Set(source.features.map(f=>f.id));
        const visible=new Set(latestLayers.filter(l=>l.visible&&l.category==="landmass").map(l=>l.id));
        const current=latestAreas.filter(f=>ids.has(f.id)&&f.layer_id&&visible.has(f.layer_id)&&!f.is_secret);
        if(drawingBasis(current)!==drawingBasis([...source.features]))throw Error("Drawn land changed while you were sculpting. Reopen the terrain before saving.");
      }
      if(layerRevision([latestWater,latestPlan])!==source.waterBasis)throw Error("The coastline or water changed. Reopen the terrain before saving.");
      // Validate the entire water file before writing either layer. A water-only
      // save must never write the synthetic flat elevation used for the preview.
      const channels=added.length||addedLakes.length?hydrologySchema.parse({
        version:1,sourceImagePath:source.model.sourceImagePath,
        rivers:[...source.rivers,...added],lakes:[...(source.lakes??[]),...addedLakes],
      }):null;
      const savedTerrain=terrainChanged?await saveModel(next,source.basis):null;
      if(!terrainChanged)await verifyTerrain(next,source.basis);
      setShowRelief(true);setProbe(null);
      if(channels){
        try{
          if(savedTerrain){
            const [freshWater,freshPlan]=await Promise.all([loadWater(waterPath),loadWorldPlan(planPath)]);
            if(layerRevision([freshWater,freshPlan])!==source.waterBasis)throw Error("Water or coastline changed. Reopen the map to review it.");
          }
          const data=new Blob([JSON.stringify(channels)],{type:"application/json"});
          const saved=await supabase.storage.from("project-files").upload(waterPath,data,{upsert:true,contentType:"application/json"});
          if(saved.error)throw Error("Could not save water. Your draft is still open. Try again.");
        }catch(e){
          // The two existing private files are independent. If the terrain
          // succeeded, advance its basis and leave only the water pending.
          if(savedTerrain)return {savedTerrain,message:e instanceof Error?e.message:"Try saving the water again."};
          throw e;
        }
        qc.setQueryData(["hydrology",waterPath],channels);
        invalidatePhysical();
        if(active)setView("water");
        toast.success((addedLakes.length?"Water":added.length===1?"River":"Rivers")+(savedTerrain?" and terrain":"")+" saved. "+(surface?"Use Draw to update the artwork when ready.":""));
        return;
      }
      toast.success(surface?"Elevation saved. Use Draw to render the new relief when ready.":"Elevation saved. Review existing rivers against the new slopes.");
    }finally{setBusy(false);}
  }
  const sculptor=sculpting?<TerrainSculptor surface={sculptSurface} startWater={sculptEntry==="lake"} startRiver={sculptEntry==="river"} name={map.name} source={sculptSource} problem={sculptProblem} onSave={saveSculpt} onClose={()=>setSculptEntry(null)}/>:null;

  const panel: ReactNode = active ? (
    <div className="w-full min-w-0 text-sm">
      <p className="eyebrow mb-2 inline-flex items-center gap-1.5"><Mountain className="h-3.5 w-3.5" />Climate & land</p>
      <p className="mb-2 text-xs text-muted-foreground">{view==="elevation"?"Elevation · relief and contours":view==="temperature"?"Climate · estimated temperatures":view==="biomes"?"Natural biome zones":view==="planning"?"Geography Planning":"Rivers & lakes · drainage review"}</p>
      {terrainReadError && <div role="alert" className="mb-3 rounded border border-destructive/40 p-2 text-xs"><p>Saved terrain could not be read. No saved data has been replaced.</p><Button size="sm" variant="outline" onClick={()=>{if (drawing === "error") for (const queryKey of [qk.features(map.id), qk.layers(map.project_id), qk.lore(map.project_id)]) void qc.invalidateQueries({queryKey});void modelQuery.refetch();void latQuery.refetch();void planQuery.refetch();if(hasCoast)void physicalWaterQuery.refetch();if(readParent)void parentLatQuery.refetch();}}>Retry terrain reads</Button></div>}
      {staleTerrain && <p role="status" className="mb-2 rounded border p-2 text-xs">Older terrain belongs to different artwork and is not displayed. Re-read the current map to create matching elevation.</p>}
      {!hasCoast&&maskQuery.isError && <div role="alert" className="mb-2 text-xs">Map image could not be prepared. <button className="underline" onClick={()=>void maskQuery.refetch()}>Retry image</button></div>}
      {hasCoast&&<p className="mb-2 rounded border p-2 text-xs text-muted-foreground">{surface && !worldPlan?.landmasses?.length ? "Terrain follows your visible coastlines and saved lakes." : "Terrain follows the approved coastlines and saved lakes."}</p>}
      {layerReview&&layerReview.rows.some(r=>r.status==="review")&&<p role="status" className="mb-2 rounded border p-2 text-xs">Some physical layers have changed since the original approval. Review their dependencies in Map setup &amp; readiness. No existing features have been removed.</p>}
      {view==="planning"?(planningAllowed?planning.panel:<p className="text-xs">Geography Planning is available to world editors.</p>):view === "water" ? water.panel : view !== "elevation" ? <div className="space-y-2 text-xs">
        {worldPlan && <p className="text-muted-foreground">Natural zones from the accepted world plan · temperatures are estimates.</p>}
        {worldPlan?.climateFeedback&&<p className="text-muted-foreground">{climateFeedbackAvailable({geography,climateFeedback:worldPlan.climateFeedback},lat,wrapLongitude)?"Saved circulation-feedback climate model.":"Circulation feedback requires accepted pole-to-pole world geometry; showing the standard estimate."}</p>}
        <p className="font-medium">{latitudeSource}</p>
        {!latKnown && <p className="text-muted-foreground">Set a latitude band for this regional map to see climate estimates.</p>}
        <p className="text-muted-foreground">Map spans <b className="text-foreground">{fmtLat(lat.north)}</b> to <b className="text-foreground">{fmtLat(lat.south)}</b>{eq !== null ? " · equator in gold" : " · no equator on this map"}.</p>
        {canEdit && <>
          <Select disabled={latSaving||terrainLoading||terrainReadError} value={LAT_PRESETS.find((p) => p.north === lat.north && p.south === lat.south)?.id ?? "custom"} onValueChange={(id) => { const p = LAT_PRESETS.find((x) => x.id === id); if (p) void saveLat(cleanLatitudes(p)); }}>
            <SelectTrigger aria-label="Latitude preset" className="h-8 text-xs"><SelectValue placeholder="Custom" /></SelectTrigger>
            <SelectContent>{LAT_PRESETS.map((p) => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}<SelectItem value="custom" disabled>Custom</SelectItem></SelectContent>
          </Select>
          <div className="grid grid-cols-2 gap-2">
            <label>Top edge °<input aria-label="Top edge latitude" type="number" disabled={latSaving||terrainLoading||terrainReadError} min={-90} max={90} defaultValue={lat.north} key={`n${lat.north}`} onBlur={(e) => void saveLat(cleanLatitudes({ north: +e.target.value, south: lat.south }))} className="mt-0.5 w-full rounded border bg-background px-1.5 py-1" /></label>
            <label>Bottom edge °<input aria-label="Bottom edge latitude" type="number" disabled={latSaving||terrainLoading||terrainReadError} min={-90} max={90} defaultValue={lat.south} key={`s${lat.south}`} onBlur={(e) => void saveLat(cleanLatitudes({ north: lat.north, south: +e.target.value }))} className="mt-0.5 w-full rounded border bg-background px-1.5 py-1" /></label>
          </div>
          <p className="text-[10px] text-muted-foreground">Positive is north, negative south.</p>
        </>}
        {!model && <p className="text-muted-foreground">Sea-level climate estimate only. Read the terrain in Elevation view to include mountain cooling and rain shadows.</p>}
        {view === "temperature" && <><div className="h-1.5 rounded-sm" style={{ background: "linear-gradient(90deg,#465aaa,#78aadc,#96d2be,#e6dc78,#f0963c,#c83228)" }} /><div className="flex justify-between text-[10px] text-muted-foreground"><span>−25°C</span><span>5°C</span><span>30°C</span></div></>}
        {survey.panel}
        <label className="block">Prevailing wind<select disabled={!canEdit||latSaving||terrainLoading||terrainReadError} className="block w-full rounded border bg-background p-1" value={lat.wind ?? "auto"} onChange={e => void saveLat({...lat, wind:e.target.value as Latitudes["wind"]})}><option value="auto">By latitude</option><option value="west">From west → east</option><option value="east">From east → west</option></select></label>
        {view === "biomes" && <ul className="grid max-h-28 grid-cols-2 gap-x-2 gap-y-0.5 overflow-auto text-[10px]">{NATURAL_BIOMES.map((b) => <li key={b.id} className="flex min-w-0 items-center gap-1"><span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: b.color }} /><span className="truncate">{b.label}</span></li>)}</ul>}
        <p className="rounded bg-muted px-2 py-1">{probe ? <><b>{fmtLat(probe.lat)}</b> · {probe.wind}{probe.t !== undefined && <><br />{Math.round(probe.t)}°C<br /><b>{probe.biome}</b></>}</> : "Tap land to read its climate"}</p>
        {!mask && !maskQuery.isError && <p className="text-muted-foreground"><Loader2 className="mr-1 inline h-3 w-3 animate-spin" />Preparing terrain…</p>}
      </div> : preview ? <div className="space-y-2 text-xs">
        <p>Review proposed terrain marks on the current artwork before replacing the saved elevation.</p>
        <p className="text-muted-foreground">{preview.peaks.length} peaks · {preview.ridges.length} ranges · {preview.plateaus.length} plateaus</p>
        {manual&&canEdit?<TerrainDraftControls draft={preview} selection={selection} onSelection={setSelection} action={action} points={points} onAction={arm} onFinish={finishTerrain} onUndoPoint={()=>{setPoints(old=>old.slice(0,-1));setEditError("");}} onCommit={commitTerrain} onUndo={undoTerrain} onRedo={redoTerrain} canUndo={!!past.length} canRedo={!!future.length} busy={busy||terrainReadError||terrainLoading||!interactive} warnings={manualWarnings} reviewed={reviewed} onReviewed={setReviewed} relief={previewRelief} onRelief={setPreviewRelief} error={editError} onError={setEditError}/>:canEdit&&<Button size="sm" variant="outline" disabled={busy||terrainReadError||terrainLoading} onClick={beginManual}>Edit proposed terrain</Button>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy||terrainReadError||terrainLoading||!canEdit||!!action||(manual&&!!manualWarnings.length&&!reviewed)} onClick={() => void acceptDraft()}>Save terrain</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={resetDraft}>Discard draft</Button>
        </div>
      </div> : model ? <>
        <p className="hidden line-clamp-3 text-xs text-muted-foreground md:block">{model.notes || "Relief read from the map art."}</p>
        {model.sculpt&&hf&&<p className="mt-1 text-xs">Sculpted terrain · highest visible point {fmtAlt(hf.reduce((m,h)=>Math.max(m,h),0))}</p>}
        {highest && <p className="mt-1 text-xs">Highest: <b>{highest.name || "Unnamed peak"}</b> · {fmtAlt(highest.m)}</p>}
        <p className="mt-2 rounded bg-muted px-2 py-1 text-xs">{probe ? <>Altitude here: <b>{probe.m <= 0 ? "Sea level" : fmtAlt(probe.m)}</b></> : "Tap the map to read the altitude"}</p>
        <label className="mt-2 flex items-center justify-between text-xs">Heatmap relief <Switch aria-label="Heatmap relief" checked={showRelief} onCheckedChange={setShowRelief} /></label>
        <label className="mt-1 flex items-center justify-between text-xs">Contour lines <Switch aria-label="Contour lines" checked={showContours} onCheckedChange={setShowContours} /></label>
        {showRelief && <div className="mt-3 space-y-2">
          <div className="flex justify-between text-xs"><span>Intensity</span><span className="tabular-nums text-muted-foreground">{strength}%</span></div>
          <Slider aria-label="Relief intensity" min={10} max={100} step={5} value={[strength]} onValueChange={(v) => setStrength(v[0] ?? 70)} />
          <div className="terrain-ramp h-1.5 rounded-sm" />
          <div className="relative h-4 text-[10px] tabular-nums text-muted-foreground"><span className="absolute left-0">0 m</span><span className="absolute left-1/2 -translate-x-1/2">3,000 m</span><span className="absolute right-0">6,000+ m</span></div>
        </div>}
        {showContours && <label className="mt-2 block text-xs">Contour interval<Select value={contourInterval} onValueChange={setContourInterval}><SelectTrigger aria-label="Contour interval" className="mt-1 h-9"><SelectValue /></SelectTrigger><SelectContent>{["auto","100","250","500","1000"].map(v=><SelectItem key={v} value={v}>{v==="auto"?"Automatic":v+" m"}</SelectItem>)}</SelectContent></Select></label>}
        {showContours && contours && <p className="mt-2 text-[10px] text-muted-foreground">{contours.major || contours.minor
          ? `Contours every ${fmtAlt(step)} · bold lines every ${fmtAlt(step * 5)}`
          : "No contour crossings at this elevation interval."}</p>}
        {!mask && !maskQuery.isError && <p className="mt-1 text-xs text-muted-foreground"><Loader2 className="mr-1 inline h-3 w-3 animate-spin" />Preparing terrain…</p>}
      </> : <p className="text-xs text-muted-foreground">{modelPending ? "Loading elevation…" : worldPlan
        ? "The accepted world plan already has elevation data. Review and restore that data instead of estimating it again."
        : surface ? !hasCoast ? "Draw land or show the landmass layer to see elevation here." : estimatePath ? "Place terrain manually or estimate heights from the rendered land." : "Place peaks, ranges and plateaus on your drawing. Render the terrain to estimate heights from the artwork."
        : "No elevation yet. Spark can read the mountains on this map and estimate their heights."}</p>}
      {canEdit && view === "elevation" && !preview && <div className="mt-3 flex flex-wrap gap-2">
        {allowSculpt&&<Button size="sm" className="w-full min-h-11" disabled={busy||!mask||!!sculptProblem||water.hasDraft} onClick={()=>openSculpt()}>Sculpt terrain · Free</Button>}
        <Button size="sm" variant="outline" className="w-full min-h-10" disabled={busy||!mask||terrainReadError||terrainLoading} onClick={beginManual}>{model?"Edit terrain manually":"Create terrain manually"} · Free</Button>
        {!modelPending && !model && worldPlan && <Button size="sm" variant="outline" disabled={busy||!mask||terrainReadError||terrainLoading} onClick={() => void restorePlannedElevation()}>Review planned elevation</Button>}
        {estimatePath&&!worldPlan&&!model&&<SparkButton actions={["text"]} size="sm" variant="spark" className="flex-1" disabled={busy || !url || !mask || terrainReadError || terrainLoading} onClick={() => void runSpark()}>{surface?"Estimate rendered terrain":"Estimate imported terrain"}</SparkButton>}
        {estimatePath&&(model||worldPlan)&&<details className="w-full rounded border p-2"><summary className="cursor-pointer text-xs">{surface?"Estimate from rendering":"Import / recovery options"}</summary><p className="mt-1 text-xs text-muted-foreground">{surface?"Review estimated heights before replacing your saved elevation.":"Use this to recover terrain from an imported illustration. Review the draft before saving."}</p><SparkButton actions={["text"]} size="sm" variant="outline" className="mt-2 min-h-11" disabled={busy||!url||!mask||terrainReadError||terrainLoading} onClick={()=>{if(window.confirm("Estimate a separate terrain draft from artwork? The saved model is unchanged until you approve."))void runSpark();}}>Estimate terrain from image</SparkButton></details>}
        {model && <details className="w-full"><summary className="cursor-pointer text-xs text-muted-foreground">Reset elevation data</summary><Button size="sm" variant="outline" aria-label="Remove elevation" disabled={busy||terrainReadError} onClick={()=>{if(window.confirm("Remove the saved elevation model? Climate, routes and drainage may need review."))void clear();}}><Trash2 className="h-4 w-4"/>Remove elevation model</Button></details>}
      </div>}
    </div>
  ) : null;

  return { canShowRelief, placementWaterUnder, placementUnder: placement?.under ?? null, placementHeight: placement?.sample ?? noPlacementHeight, under, panel, sculptor,openSculpt,view, setView, openRoutePlanning:(request?:RoutePlanningRequest)=>{setView("planning");planning.startRoute(request);}, drafts:{elevation:!!preview||sculpting,water:water.hasDraft}, tap, editTap:(point:Pt)=>planning.tap(point)||water.tap(point)||editTap(point), editActive:editActive||water.editActive||planning.active, editHint:planning.hint??water.hint??editHint, surveyTap: survey.tap, model, lat, latKnown, geography, borderRivers:terrainReadError||terrainLoading?undefined:acceptedWater?.rivers, seasonalClimate:worldPlan?.seasonalClimate, climateFeedback:worldPlan?.climateFeedback, layerReview, terrainLoading, terrainReadError, staleTerrain, colorsActive: active && view!=="water" && view!=="planning" && !terrainReadError && !terrainLoading && (!(preview && view === "elevation") || (manual&&previewRelief)) && !!img && (showRelief || view !== "elevation") };

}
