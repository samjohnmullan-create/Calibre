import {marineZoneMasks} from "@/lib/ek/atlas-brush-presets";
import {useBlueprint,readBlueprint,saveBlueprint,blueprintKey} from "@/lib/ek/atlas-blueprint-store";
import {blueprintPrompt,summarizeRenderZones,cropZones,resolveZone,emptyBlueprint,zoneGuideRings,zoneSignature,type RenderZone} from "@/lib/ek/atlas-render-blueprint";
import {blendScopedZoneArtwork,captureZoneContext} from "@/lib/ek/atlas-zone-blend";
import {protectZoneArtwork,compareZoneArtwork} from "@/lib/ek/atlas-zone-artwork";
import type {RenderTarget} from "@/lib/ek/atlas-render-hierarchy";
import {childTargetFeatures,entryRenderScale} from "@/lib/ek/atlas-render-hierarchy";
import {RenderModelPicker} from "@/components/ek/atlas/RenderModelPicker";
import {isGptAtlasRenderer,renderModels, DEFAULT_RENDER_QUALITY, type RenderQuality} from "@/lib/ek/atlas-render-model";
import { mapCoinActions } from "@/lib/ek/coins";
import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon as Sparkles } from "@/components/ek/SparkIcon";
import { useEffect, useMemo, useState, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { X, RefreshCw, Check, Castle, Download, Layers, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createEntry, createRelationship, qk, uploadMapImage, useLoreIndex, useLayers, useFeatures, signedUrl, type Feature, type MapRow, type Property, useMaps } from "@/lib/ek/api";
import { markerLink } from "@/lib/ek/marker-library";
import { coverageFromAffine, rectToAffine, type Rect } from "@/lib/ek/geometry";
import { DEFAULT_STYLE_REF } from "@/lib/ek/map-styles";
import {planDetailedSettlement,ECONOMIES,WATER_SETTINGS,settlementLoreDefaults,type SettlementPlanningInput} from "@/lib/ek/settlement";
import {loadDetailPhysical} from "@/lib/ek/atlas-detail-files";
import {cropDetailPhysical,localGeography,detailContext,clippedDetailFeatures,type LocalGeography} from "@/lib/ek/atlas-detail-context";
import {canUseDetailLand} from "@/lib/ek/atlas-detail-land";
import {nextScale} from "@/lib/ek/atlas-zoom";
import {activeVisual,displayArtworkPath} from "@/lib/ek/atlas-visual-revisions";
import {isBlankWorld} from "@/lib/ek/atlas-blank";
import {readDrawing,previousDrawingRing} from "@/lib/ek/atlas-drawing-store";
import {landDigest} from "@/lib/ek/atlas-drawing";
import {DRAW_LAND_FILL} from "@/lib/ek/ai/atlas-draw-palette";
import {isWorldMaskFeature,worldMasks,worldMaskCoast} from "@/lib/ek/atlas-world-masks";
import {applySandyCoast,hasSandyCoast} from "@/lib/ek/atlas-shoreline";
import {blendParchment} from "@/lib/ek/atlas-parchment-wash";
import {regionArtworkIssue,saveRegionArtwork} from "@/lib/ek/atlas-repaint";
import {TerrainPaintPreview,useTerrainPaint} from "../atlas/TerrainPaintPreview";
import {bbox} from "@/lib/ek/geometry";
import {featuresQuery,layersQuery} from "@/lib/ek/api";
import {mapDetailLevel,kmPerPixel,cropSpanKm} from "@/lib/ek/atlas-map-scale";
import {ancestorOcean,detailCoast,detailGeometryGuide,detailLandPercent,preserveDetailOcean,worldOceanReference,projectRegisteredCoast} from "@/lib/ek/atlas-detail-ocean";
import {fmtDist,spanOf} from "@/lib/ek/distance";
import {worldPlanPath} from "@/lib/ek/world-plan";
import {hydrologyPath} from "@/lib/ek/hydrology";
import {climatePath} from "@/lib/ek/climate";
import {isCanonical} from "@/lib/ek/canon-status";
import { MAP_SCALES } from "@/lib/ek/lore-types";
import {BackgroundEdits} from "@/components/ek/atlas/BackgroundEdits";
import { carryOver, drawRegionCrop, cropRegion, dataUrlToFile, generateMap, sizeForAspect, useStyles,SIZE_OPTIONS,reviewDetailArtwork,type AreaReview,previewRegion,loadImage } from "@/lib/ek/ai/map-gen-client";
import { StylePicker } from "./StylePicker";
import {AtlasAreaFrame} from "../atlas/AtlasAreaFrame";
import {DetailRenderOverlay,type DetailOverlaySnapshot} from "../atlas/DetailRenderOverlay";
import type {AtlasRenderReceipt} from "@/lib/ek/atlas-render-receipt";
import {byRenderId,changedRenderInputs,renderBasis} from "@/lib/ek/atlas-render-review";
import { cleanModel, elevationPath, matchesMapArtwork, resampleElevation } from "@/lib/ek/elevation";
import { EntryPicker } from "../EntryPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const prop = (props: unknown, key: string) => (Array.isArray(props) ? (props as Property[]) : []).find((p) => p.key.toLowerCase() === key.toLowerCase())?.value ?? "";

export function DetailRegionPanel({ projectId, parent, parentUrl, rect, features, presetEntryId, quick, onCreated, onClose, onRectChange, onMinimizedChange, initialRepaint=false, target, zoneId, zoneIds }: {
  target?:RenderTarget;
  zoneId?:string;zoneIds?:string[];
  initialRepaint?:boolean;
  projectId: string; parent: MapRow; parentUrl: string | null; quick?: {name:string;scale:string}; onCreated?:(child:MapRow,drawn:[number,number][])=>void|Promise<void>; rect: Rect; onRectChange:(r:Rect)=>void; features: Feature[]; presetEntryId?: string | null; onClose: () => void; onMinimizedChange?: (minimized:boolean)=>void;
}) {
  const selectedZoneIds=zoneIds?.length?zoneIds:zoneId?[zoneId]:[];
  const scopedZones=selectedZoneIds.length>0;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const loreQuery=useLoreIndex(projectId),{data:lore=[]}=loreQuery;
  const layerQuery=useLayers(projectId),{data:layers=[]}=layerQuery;
  const authoritativeFeatures=useFeatures(parent.id);
  const isWorld=parent.scale==="world",coastPending=isWorld&&(authoritativeFeatures.isPending||layerQuery.isPending),coastReadError=isWorld&&(authoritativeFeatures.isError||layerQuery.isError);
  const allWorldFeatures=useMemo(()=>byRenderId(authoritativeFeatures.data??[]),[authoritativeFeatures.data]);
  const orderedFeatures=useMemo(()=>byRenderId(features),[features]);
  const { data: styles = [] } = useStyles(projectId);
  const mapQuery=useMaps(projectId),{data:maps=[]}=mapQuery;
  const spanKm=spanOf(parent.id,maps);

  const [entryId, setEntryId] = useState<string | null>(presetEntryId ?? null);
  const [repaint,setRepaint]=useState(initialRepaint);
  const entry = repaint?undefined:lore.find((e) => e.id === entryId);
  const [name, setName] = useState(quick?.name ?? "");
  const [picking, setPicking] = useState(false);
  const [childScale, setScale] = useState(quick?.scale ?? nextScale[parent.scale] ?? "region");
  const scale=repaint?parent.scale:childScale;
  const [styleRef, setStyleRef] = useState(parent.style_ref ?? DEFAULT_STYLE_REF);
  const parchment=styleRef==="builtin:parchment";
  const satellite=styleRef==="builtin:satellite";
  const [renderModel,setRenderModel]=useState("");
  const [quality,setQuality]=useState<RenderQuality>(DEFAULT_RENDER_QUALITY);
  const [minimized,setMinimized]=useState(false);
  const [rendering,setRendering]=useState(false);
  function minimize(value:boolean){setMinimized(value);onMinimizedChange?.(value);}
  const gptDraft=isGptAtlasRenderer(renderModel)&&quality==="draft";
  const [brief, setBrief] = useState("");
  const blueprint=useBlueprint(parent),[inheritBrief,setInheritBrief]=useState(true);
  const inheritOcean=styleRef==="builtin:satellite"&&!isWorld&&parent.generated&&!!parent.parent_map_id;
  const physical=useQuery({
    queryKey:["detail-physical",projectId,parent.id,parent.image_path,spanKm,inheritOcean?maps.map(m=>[m.id,m.updated_at]):null],
    queryFn:async()=>{
      const data=await loadDetailPhysical(parent,spanKm);
      const inherited=inheritOcean&&!data.plan?.landmasses?.length?await ancestorOcean(parent,maps):null;
      return {...data,inherited};
    },staleTime:0,retry:1,
  });
  const widthKm=cropSpanKm(spanKm??parent.span_km,rect.x1-rect.x0);
  const level=mapDetailLevel(scale,widthKm);
  const isTown = entry?.type==="settlement"&&level==="local";
  const population=entry?.type==="settlement"?settlementLoreDefaults(entry.properties).population:null;
  const [household,setHousehold]=useState(5),[householdsPerBuilding,setHouseholdsPerBuilding]=useState(1);
  const [economy,setEconomy]=useState<SettlementPlanningInput["economy"]>("mixed"),[waterSetting,setWaterSetting]=useState<SettlementPlanningInput["water"]|"auto">("auto"),[defences,setDefences]=useState<SettlementPlanningInput["defences"]>("unknown");
  const [highRes,setHighRes]=useState(false),[guidePreview,setGuidePreview]=useState<string|null>(null),[showGuide,setShowGuide]=useState(false),[reviewed,setReviewed]=useState(false),[basis,setBasis]=useState<string|null>(null),[artReview,setArtReview]=useState<AreaReview|null>(null);
  const [expanded,setExpanded]=useState(false);
  const [zoneChange,setZoneChange]=useState<{id:string;changed:number|null}[]>([]);
  const [receipt,setReceipt]=useState<AtlasRenderReceipt|null>(null);
  const [overlay,setOverlay]=useState<DetailOverlaySnapshot|null>(null),[showMasks,setShowMasks]=useState(false),[maskOpacity,setMaskOpacity]=useState(.85);
  const importRef=useRef<HTMLInputElement>(null);
  const unblendedDraft=useRef<string|null>(null);
  const [renderedSettings,setRenderedSettings]=useState<{styleRef:string;brief:string;inheritBrief:boolean;highRes:boolean;renderModel:string;quality:RenderQuality;name:string;childScale:string;entryId:string|null;household:number;householdsPerBuilding:number;economy:typeof economy;waterSetting:typeof waterSetting;defences:typeof defences}|null>(null);
  const [busy, setBusy] = useState(false);
  const [img, setImg] = useState<string | null>(null); const [final, setFinal] = useState(false);
  const [crop, setCrop] = useState<string | null>(null);
  const [fade, setFade] = useState(1);
  const [confirmedWater,setConfirmedWater]=useState<string|null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { if (entry) { setName(entry.name); if(!target&&entry.type!=="settlement"){const inferred=entryRenderScale(entry);if(inferred)setScale(inferred);} if(entry.type!=="settlement" && scale==="settlement")setScale("district"); if (entry.type === "settlement") {const defaults=settlementLoreDefaults(entry.properties);setScale("settlement");setHousehold(defaults.peoplePerHousehold);setHouseholdsPerBuilding(defaults.householdsPerBuilding);setEconomy(defaults.economy);setDefences(defaults.defences);setWaterSetting("auto");} } }, [entry?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const standardSize = sizeForAspect(((rect.x1 - rect.x0) * (parent.width ?? 1)) / ((rect.y1 - rect.y0) * (parent.height ?? 1)));
  const sz=highRes&&!gptDraft?(SIZE_OPTIONS.find(s=>s.aspect===standardSize.aspect&&s.label.includes("High res"))??standardSize):standardSize;
  const [outW, outH] = sz.size.split("x").map(Number);
  const unsavedArtLand=isBlankWorld(parent)?allWorldFeatures.filter(f=>!f.is_secret&&f.valid_from==null&&f.valid_to==null).flatMap(f=>readDrawing(f)??[]).filter(d=>activeVisual(parent)?.terrain?.[d.id]!==landDigest(d)):[];
  const resolution=kmPerPixel(widthKm,outW);
  const covered:Record<string,string>={};
  let repaintIssue=repaint?regionArtworkIssue(parent,rect):null;
  if(repaint){
    for(const land of unsavedArtLand){
      const feature=allWorldFeatures.find(f=>f.id===land.id);
      const prior=feature?previousDrawingRing(feature,activeVisual(parent)?.terrain?.[land.id]):null;
      const b=bbox([...land.ring,...(prior??[])]);
      if(b.x1<=rect.x0||b.x0>=rect.x1||b.y1<=rect.y0||b.y0>=rect.y1)continue;
      if(b.x0<rect.x0||b.y0<rect.y0||b.x1>rect.x1||b.y1>rect.y1){
        repaintIssue="Include the full changed coastline in the frame or render that land first.";
        break;
      }
      covered[land.id]=landDigest(land);
    }
  }
  const priorCoasts=unsavedArtLand.flatMap(land=>{
    const feature=allWorldFeatures.find(f=>f.id===land.id);
    const ring=feature&&previousDrawingRing(feature,activeVisual(parent)?.terrain?.[land.id]);
    return ring?[ring]:[];
  });
  const basisLand=JSON.stringify([unsavedArtLand.map(d=>[d.id,landDigest(d)]),priorCoasts]);
  const source=useQuery({
    queryKey:["detail-drawn-reference",parent.id,parentUrl,basisLand],enabled:!!parentUrl&&unsavedArtLand.length>0,
    queryFn:async()=>{
      const im=await loadImage(parentUrl!);
      const c=document.createElement("canvas");c.width=im.naturalWidth;c.height=im.naturalHeight;
      try{
        const g=c.getContext("2d")!;
        g.drawImage(im,0,0);
        const path=(ring:Feature["geometry"])=>{
          g.beginPath();
          ring.forEach(([x,y],i)=>i?g.lineTo(x*c.width,y*c.height):g.moveTo(x*c.width,y*c.height));
          g.closePath();
        };
        // Retire the previous shoreline in the preview as well as in the render.
        if(priorCoasts.length&&parent.image_path){
          const ocean=await loadImage(await signedUrl(parent.image_path));
          for(const ring of priorCoasts){
            g.save();path(ring);g.clip();g.drawImage(ocean,0,0,c.width,c.height);g.restore();
          }
        }
        for(const d of unsavedArtLand){path(d.ring);g.fillStyle=DRAW_LAND_FILL;g.fill();}
        return c.toDataURL("image/png");
      }finally{c.width=1;}
    },staleTime:60_000,gcTime:60_000,
  });
  const sourceUrl=unsavedArtLand.length?source.data??null:parentUrl;
  const areaKey=JSON.stringify([displayArtworkPath(parent),rect,basisLand]);
  const sourcePreview=useQuery({queryKey:["atlas-area-preview",parent.id,areaKey,sz.aspect],enabled:!!sourceUrl,queryFn:()=>previewRegion(sourceUrl!,rect,sz.aspect),staleTime:60_000,gcTime:60_000,retry:1});
  const pop = Number(population);
  const m = rectToAffine(rect);
  const safeFeatures=useMemo(()=>orderedFeatures.filter(f=>!isWorldMaskFeature(f)&&!f.is_secret&&(!f.lore_entry_id||lore.some(e=>e.id===f.lore_entry_id&&!e.is_secret&&isCanonical(e.properties)))),[orderedFeatures,lore]);
  const clipped=useMemo(()=>{try{return {features:clippedDetailFeatures(safeFeatures,m),error:null};}catch(e){return {features:[],error:e instanceof Error?e.message:"Could not clip features"};}},[safeFeatures,rect]); // eslint-disable-line react-hooks/exhaustive-deps
  const inside=clipped.features;
  const registeredCoast=useMemo(()=>{
    if(!physical.data)return {source:null,coast:null,guide:null,error:null};
    try{
      const data=physical.data;
      if(isWorld&&coastPending)return {source:null,coast:null,guide:null,error:null};
      if(coastReadError)throw Error("Could not read the registered world coastline. Reopen this area.");
      const source=isWorld?worldMaskCoast(parent,allWorldFeatures,layers,data.plan,data.water):detailCoast(parent,orderedFeatures,data.inherited??data.plan,undefined,data.water);
      if(isWorld&&!source?.landmasses?.length)throw Error("Register the world coastline before generating detail.");
      const tf=rectToAffine(rect);
      const coast=source?projectRegisteredCoast(source,tf):null;
      return {source,coast,guide:detailGeometryGuide(coast,data.water??data.plan,tf),error:null};
    }catch(e){return {source:null,coast:null,guide:null,error:e instanceof Error?e.message:"Could not register coastline."};}
  },[physical.data,parent,orderedFeatures,rect,isWorld,coastPending,coastReadError,allWorldFeatures,layers]);
  const landPercent=useMemo(()=>detailLandPercent(registeredCoast.coast),[registeredCoast.coast]);
  const mostlyWater=landPercent!==null?landPercent<15:sourcePreview.data?.artworkLand!=null&&sourcePreview.data.artworkLand<8;
  const waterConfirmed=!mostlyWater||confirmedWater===areaKey;
  function changeFrame(next:Rect){
    if(busy||target||scopedZones)return;
    if(img&&!window.confirm("Changing the frame clears this preview. Download the draft first if you want to keep it. Change frame?"))return;
    setOverlay(null);setShowMasks(false);setRenderedSettings(null);setReceipt(null);
    setImg(null);setCrop(null);setGuidePreview(null);setArtReview(null);setZoneChange([]);setFinal(false);setReviewed(false);setBasis(null);setErr(null);setConfirmedWater(null);setShowGuide(false);
    onRectChange(next);
  }
  const registered=useMemo(()=>{try{return physical.data?cropDetailPhysical(physical.data,rect,registeredCoast.source?.landmasses):{plan:null,warning:"Accepted physical data not available."};}catch(e){return {plan:null,warning:e instanceof Error?e.message:"Could not register physical data."};}},[physical.data,rect,registeredCoast.source]);
  const emptyGeo:LocalGeography={setting:"unknown",elevationM:null,latitude:null,meanTemperatureC:null,coastKm:null,riverKm:null,lakeKm:null};
  const subjectPoint=safeFeatures.find(f=>!!entry&&f.lore_entry_id===entry.id&&f.kind==="marker"&&f.geometry[0]&&f.geometry[0][0]>=rect.x0&&f.geometry[0][0]<=rect.x1&&f.geometry[0][1]>=rect.y0&&f.geometry[0][1]<=rect.y1)?.geometry[0]??[(rect.x0+rect.x1)/2,(rect.y0+rect.y1)/2] as [number,number];
  const geography=physical.data?localGeography(subjectPoint,physical.data,rect):emptyGeo;
  const plan=isTown&&Number.isInteger(pop)&&pop>0&&pop<=100000000?planDetailedSettlement({population:pop,peoplePerHousehold:household,householdsPerBuilding,economy,water:waterSetting==="auto"?geography.setting:waterSetting,defences}):null;
  // Keep intersecting geometry for inheritance. Do not send names or facts
  // of partially clipped areas/routes whose subjects extend out of view.
  const localIds=new Set(safeFeatures.filter(f=>f.geometry.every(([x,y])=>x>=rect.x0&&x<=rect.x1&&y>=rect.y0&&y<=rect.y1)).map(f=>f.id));
  const context=detailContext(inside.filter(f=>localIds.has(f.id.replace(/:\d+$/,""))),lore,entry,geography,!!registeredCoast.guide,scale,widthKm,outW);
  const town=context.context.anchors.find(a=>a.type==="settlement"&&a.code===context.context.focus?.code);
  const townProblem=repaint?repaintIssue:entry?.type==="settlement"&&!town?.artwork
    ? inside.some(f=>f.kind==="marker"&&f.lore_entry_id===entry.id)
      ? "This pin needs a recorded size, population or tier and at least one pixel of map width. Edit the lore or select a smaller area."
      : "Place this town on the map inside the selected area before generating."
    : scale==="settlement"&&entry?.type!=="settlement"?"Choose a town already placed in this area or select a different map scale.":"";
  const placed= new Set(inside.filter(f=>f.kind==="marker").map(f=>f.lore_entry_id));
  const masks=isWorld?worldMasks(allWorldFeatures,layers,parent.width??1,parent.height??1).filter(mask=>!mask.loreId||lore.some(e=>e.id===mask.loreId&&!e.is_secret&&isCanonical(e.properties)&&(!parent.realm_id||!e.realm_id||parent.realm_id===e.realm_id))):[];
  const guide=useTerrainPaint(masks,registeredCoast.source,rect,parent.width??1,parent.height??1,parchment,satellite);
  const paintSignature=guide.paint?.signature??"empty";
  // The quick comparison uses only the existing crop and registered
  // geography. It never enters the generation or artwork approval flow.
  const [showCoast,setShowCoast]=useState(false);
  const canPreviewCoast=satellite&&!!sourcePreview.data&&!!registeredCoast.coast?.landmasses?.length&&!guide.error;
  const resolvedZones=(blueprint.data?.zones??[]).map(z=>resolveZone(z,safeFeatures,lore,parent,spanKm)).filter((z):z is RenderZone=>!!z);
  const zoneWater=marineZoneMasks(scopedZones?resolvedZones.filter(z=>selectedZoneIds.includes(z.id)):resolvedZones);
  const oceanView={
    scale,spanKm:repaint?(spanKm??parent.span_km):widthKm,crop:rect,masks:[...masks,...zoneWater],
    polarSettings:isWorld?physical.data?.plan?.polarSettings:undefined,
    repaintWidth:repaint?(activeVisual(parent)?.width??parent.width??outW):undefined,
    rivers:registeredCoast.guide?.rivers,
  };
  const coastalPreview=useQuery({
    queryKey:["atlas-coastal-preview",projectId,parent.id,areaKey,scale,repaint,sz.aspect,paintSignature,zoneWater,
      physical.dataUpdatedAt,authoritativeFeatures.dataUpdatedAt,sourcePreview.dataUpdatedAt,oceanView.spanKm],
    enabled:showCoast&&canPreviewCoast&&!busy&&!img,retry:false,staleTime:60_000,gcTime:60_000,
    queryFn:async()=>{
      const original=sourcePreview.data!.url;
      const sea=await preserveDetailOcean(original,original,registeredCoast.coast,undefined,false,{...oceanView,generatedWater:true,shoreOnly:true});
      return isWorld&&registeredCoast.source?applySandyCoast(sea,masks,registeredCoast.source,{
        crop:rect,spanKm:spanKm??parent.span_km,satellite:true,
      }):sea;
    },
  });
  const comparison=showCoast&&canPreviewCoast?coastalPreview.data:null;
  const featuresBasis=(list:Feature[])=>JSON.stringify(list.map(f=>[f.id,f.updated_at]).sort());
  const layersBasis=(list:typeof layers)=>JSON.stringify(list.map(l=>[l.id,l.category,l.visible]).sort());
  const renderKind=plan?"settlement":"region";
  const compatible=!renderModel||renderModels(renderKind,sz.size).some(m=>m.id===renderModel);
  const protectedZones=(blueprint.data?.zones??[]).filter(z=>z.locked||z.kind==="protected").map(z=>resolvedZones.find(r=>r.id===z.id)??z);
  const selectedZones=resolvedZones.filter(z=>selectedZoneIds.includes(z.id));
  let croppedZones:RenderZone[]=[];let croppedProtected:RenderZone[]=[];let zoneClipError=false;try{croppedZones=cropZones([...resolvedZones.filter(z=>!z.locked&&z.kind!=="protected"),...protectedZones],rect);croppedProtected=croppedZones.filter(z=>z.locked||z.kind==="protected");}catch{zoneClipError=true;}
  const promptZones=scopedZones?croppedZones.filter(z=>selectedZoneIds.includes(z.id)):croppedZones;
  const inheritedBrief=(repaint||inheritBrief&&blueprint.data?.inherit)?blueprint.data?.brief??"":"";
  const zoneSummary=summarizeRenderZones(promptZones,lore);
  const zoneBrief=blueprintPrompt([inheritedBrief,brief].filter(Boolean).join("\n"),promptZones,scale,widthKm,lore,outH/outW,scopedZones&&repaint);
  const zoneReady=!zoneClipError&&!blueprint.isPending&&!blueprint.isError&&!!blueprint.data&&zoneBrief.length<=12000&&(repaint||croppedZones.length<=40&&croppedZones.every(z=>z.geometry.length<=128))&&(!scopedZones||selectedZones.length===selectedZoneIds.length&&selectedZoneIds.every(id=>promptZones.some(z=>z.id===id))&&selectedZones.every(z=>!z.locked&&z.kind!=="protected"&&z.geometry.every(([x,y])=>x>=rect.x0-1e-9&&x<=rect.x1+1e-9&&y>=rect.y0-1e-9&&y<=rect.y1+1e-9)));
  const currentBasis=renderBasis({
    frame:{repaint,artwork:displayArtworkPath(parent),parentImage:parent.image_path,rect,width:parent.width,height:parent.height},
    subject:{entryId,scale,styleRef,zoneIds:selectedZoneIds},settings:{size:sz.size},
    instructions:{brief,inheritBrief,blueprint:blueprint.data,zoneBrief},
    placements:{plan,context:context.context,geometry:byRenderId(inside).map(f=>[f.id,f.updated_at,f.geometry])},
    paint:{paintSignature,maskBasis:(isWorld?allWorldFeatures:orderedFeatures).filter(isWorldMaskFeature).map(f=>[f.id,f.updated_at])},
    geography:{basisLand,physical:registered.plan,guide:registeredCoast.guide},
  });
  const basisChanges=basis===currentBasis?[]:changedRenderInputs(basis,currentBasis);
  const canRecheckDraft=!basisChanges.includes("Map frame or artwork")&&!basisChanges.includes("Map identity or scale");
  // Model and free display name apply to the next request/save; neither can
  // invalidate an image that has already been returned by the provider.
  useEffect(()=>{setReviewed(false);},[currentBasis]);
  const originalOnly=artReview?.recovery?.originalOnly;
  // A recovered original is useful as a linked close-up. It cannot fulfil
  // a town render or mark a pending land edit as newly rendered.
  const originalBlocked=originalOnly&&(repaint||!!plan||!!target);
  const safeReview=!!artReview?.aspectMatches&&canUseDetailLand(artReview)&&!originalBlocked;
  const duplicateTarget=!!target&&maps.some(m=>m.parent_map_id===parent.id&&!!m.image_path&&(target.entryId?m.lore_entry_id===target.entryId:!m.lore_entry_id&&m.name===target.name&&m.scale===target.scale)&&(m.style_ref??DEFAULT_STYLE_REF)===styleRef);
  const inputQueries=[loreQuery,mapQuery,authoritativeFeatures,layerQuery];
  const inputsReady=inputQueries.every(q=>!q.isPending&&!q.isError);
  // The same checks that lock Generate supply the visible reason. Never
  // leave a disabled action unexplained (especially above a mobile footer).
  const inputError=inputQueries.some(q=>q.isError);
  const townReady=!isTown||!!plan&&plan.assumptions.water!=="offshore"||!population&&entry?.type==="settlement"&&geography.setting!=="offshore";
  const generationBlockers=[
    !inputsReady&&(inputError?"Could not read map data. Retry the map inputs.":"Loading map and lore data…"),
    physical.isError&&(physical.error instanceof Error?physical.error.message:"Could not read physical layers."),
    !physical.isError&&physical.isPending&&"Loading registered coastline and physical layers…",
    coastReadError&&"Could not read the world coastline.",
    coastPending&&"Loading world coastline…",
    registeredCoast.error,
    clipped.error,
    !zoneReady&&(blueprint.isError?"Could not read saved render instructions.":blueprint.isPending?"Loading render instructions…":zoneClipError?"An instruction zone cannot fit this crop.":zoneBrief.length>12000?"Shorten the render instructions.":"Review the instruction zones for this crop (size, geometry or locked zones)."),
    duplicateTarget&&"This area already has a map in this style. Open its saved map to refresh it.",
    !compatible&&"Choose a render model compatible with the output size.",
    townProblem,
    guide.error,
    !parentUrl&&"Waiting for parent artwork…",
    !sourcePreview.data&&(sourcePreview.isError||source.isError?"Could not load the source crop.":"Preparing the source crop…"),
    !waterConfirmed&&"Confirm the water-heavy crop above to continue.",
    !(repaint||(!entryId||!!entry)&&!!name.trim())&&"Choose a valid area name or lore entry.",
    !townReady&&"Review the town population and water access.",
    !!entry&&(entry.is_secret||!isCanonical(entry.properties))&&"Choose a public canonical lore entry.",
  ].filter((value):value is string=>typeof value==="string"&&!!value);
  const readyToGenerate=!busy&&generationBlockers.length===0;
  const canRetryInputs=inputError||physical.isError||blueprint.isError||sourcePreview.isError||source.isError;
  function retryRenderInputs(){
    inputQueries.filter(q=>q.isError).forEach(q=>void q.refetch());
    if(physical.isError)void physical.refetch();
    if(blueprint.isError)void blueprint.refetch();
    if(source.isError)void source.refetch();
    else if(sourcePreview.isError)void sourcePreview.refetch();
  }
  const nameOf = (f: Feature) => lore.find((e) => e.id === f.lore_entry_id)?.name ?? f.label ?? "";

  async function verifyParentArtwork() {
    const latest = await supabase.from("maps").select("id,project_id,image_path,width,height,visual_artwork")
      .eq("project_id",projectId).eq("id",parent.id).single();
    if (latest.error || !latest.data || latest.data.image_path!==parent.image_path || latest.data.width!==parent.width || latest.data.height!==parent.height ||
      displayArtworkPath(latest.data)!==displayArtworkPath(parent)) {
      throw Error("The parent artwork changed or could not be checked. Reopen the area to continue.");
    }
  }

  function restoreRenderSettings(){
    if(!renderedSettings||busy)return;
    const v=renderedSettings;setEntryId(v.entryId);setName(v.name);setScale(v.childScale);setStyleRef(v.styleRef);setBrief(v.brief);setInheritBrief(v.inheritBrief);setHighRes(v.highRes);setRenderModel(v.renderModel);setQuality(v.quality);setHousehold(v.household);setHouseholdsPerBuilding(v.householdsPerBuilding);setEconomy(v.economy);setWaterSetting(v.waterSetting);setDefences(v.defences);setReviewed(false);setErr(null);
  }
  async function downloadDraft(){
    if(!img)return;
    try{const blob=await(await fetch(img)).blob();if(!blob.size)throw Error("The draft image is unavailable.");const ext=blob.type==='image/webp'?'webp':blob.type==='image/jpeg'?'jpg':'png';const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`${name.trim().replace(/[^a-z0-9_-]+/gi,'-')||'atlas'}-draft.${ext}`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}catch(e){toast.error((e as Error).message);}
  }
  const [background,setBackground]=useState(false);
  async function generate(imported?:File,resumeId?:string) {
    if(!readyToGenerate||!sourceUrl)return;
    // Keep the preceding render until a replacement completes successfully.
    setBusy(true);setRendering(true);setErr(null);setReviewed(false);
    let importedUrl:string|null=null;
    let renderReceipt:AtlasRenderReceipt|null=null;
    const renderSnapshot:DetailOverlaySnapshot={plan:registeredCoast.guide??registered.plan,anchors:context.guides.filter(g=>g.anchor.artwork),zones:[...zoneGuideRings(promptZones),...croppedProtected.map((z,i)=>({code:`Lock ${i+1}`,geometry:z.geometry}))],paint:guide.paint};
    const settings={styleRef,brief,inheritBrief,highRes,renderModel,quality,name,childScale,entryId,household,householdsPerBuilding,economy,waterSetting,defences};
    try {
      await verifyParentArtwork();
      if(renderBasis(await readBlueprint(parent))!==renderBasis(blueprint.data))throw Error("Render instructions changed. Reopen this area.");
      const coast=registeredCoast.coast;
      // Keep a lossless reference to real surrounding artwork before the
      // provider call. A private image URL can expire during generation.
      const originalContext=scopedZones&&repaint&&parentUrl?await captureZoneContext(parentUrl,rect,outW,outH):null;
      if(scopedZones&&repaint&&!originalContext)throw Error("Reopen the active map.");
      // A previous AI world revision may already contain phantom land.
      // Rebuild its water from the immutable original before taking the
      // crop, and use the same clean reference to constrain the result.
      let cleanSource=sourceUrl,sourceRect=rect;
      if(isWorld&&registeredCoast.source&&parent.image_path){
        const water=await worldOceanReference(await signedUrl(parent.image_path),registeredCoast.source,guide.paint?.visible??[],rect);
        // Isolate both sources before interpolation or compositing. In
        // particular, the edge of a neighbouring island must not enter the guide.
        const cut=document.createElement("canvas");
        cut.width=outW;cut.height=outH;
        try{
          const g=cut.getContext("2d");if(!g)throw Error("Could not prepare the selected frame.");
          drawRegionCrop(await loadImage(sourceUrl),rect,g,outW,outH);
          cleanSource=await preserveDetailOcean(cut.toDataURL("image/png"),water,coast);
          sourceRect={x0:0,y0:0,x1:1,y1:1};
        }finally{cut.width=1;}
      }
      if(satellite&&isWorld&&registeredCoast.source&&hasSandyCoast(masks)){
        cleanSource=await applySandyCoast(cleanSource,masks,registeredCoast.source,{
          crop:rect,spanKm:spanKm??parent.span_km,satellite:true,
        });
      }
      const {file,preview,guidePreview}=await cropRegion(cleanSource,sourceRect,outW,outH,[],{plan:registeredCoast.guide??registered.plan,anchors:context.guides.filter(g=>g.anchor.artwork),zones:zoneGuideRings(promptZones)});
      if(!img){setCrop(preview);setGuidePreview(guidePreview);}
      const form = new FormData();
      form.set("project_id", projectId);form.set("render_receipt","1"); form.set("kind",renderKind); if(renderModel)form.set("render_model",renderModel);if(isGptAtlasRenderer(renderModel))form.set("render_quality",quality); form.set("style_ref", styleRef); form.set("size", sz.size);
      form.set("map_id",parent.id);form.set("crop",JSON.stringify(rect));if(isWorld){form.set("world_masks","1");form.set("paint_signature",paintSignature);}
      form.set("brief","");
      if(zoneBrief)form.set("zone_brief",zoneBrief);
      if(scopedZones&&repaint)form.set("scoped_zones","1");
      form.set("detail_context",JSON.stringify(context.context));
      if (plan) { form.set("population", String(plan.population)); form.set("settlement_type", (prop(entry?.properties, "Settlement type") || prop(entry?.properties, "Settlement tier"))); form.set("terrain", entry?.summary ?? "");form.set("settlement_planning",JSON.stringify(plan.assumptions)); }
      form.append("image", file);
      let finalUrl:string|null=null;
      if(imported){
        if(!["image/png","image/jpeg","image/webp"].includes(imported.type)||imported.size>40*1024*1024)throw Error("Choose a PNG, JPEG or WebP under 40 MB.");
        importedUrl=URL.createObjectURL(imported);const bitmap=await loadImage(importedUrl);
        if(Math.max(bitmap.naturalWidth,bitmap.naturalHeight)>8192||bitmap.naturalWidth*bitmap.naturalHeight>16777216||Math.abs(Math.log((bitmap.naturalWidth/bitmap.naturalHeight)/sz.aspect))>=.04)throw Error("The image must match this frame’s aspect ratio and be no larger than 16 megapixels.");
        finalUrl=importedUrl;
      }else if((background||resumeId)&&isGptAtlasRenderer(renderModel)){
        finalUrl=await (await import("@/lib/ek/ai/atlas-edit-client")).runAtlasEdit(form,{id:resumeId,label:name||parent.name,basis:currentBasis});
        if(!finalUrl){
          toast.success("Area queued. You can leave and check Spark Activity.");
          void qc.invalidateQueries({queryKey:["spark-atlas-map-jobs"]});
          return;
        }
      }else await generateMap(form, (src, isFinal) => { if(isFinal)finalUrl=src; },value=>{renderReceipt=value;});
      if(!finalUrl)throw Error("No finished map was returned.");
      // A replacement returns to the original map's scale. A child receives
      // its own physical span and detail at the new raster resolution.
      let protectedArt=styleRef==="builtin:satellite"&&coast
        ?await preserveDetailOcean(finalUrl,preview,coast,undefined,false,{...oceanView,generatedWater:!imported})
        :await preserveDetailOcean(finalUrl,preview,coast);
      if(parchment&&coast?.landmasses?.length){
        // The guide projects river points. Recorded widths are relative to
        // the parent height and must also be converted into crop coordinates.
        const rivers=registeredCoast.guide?.rivers.map(r=>"width" in r&&typeof r.width==="number"
          ?{...r,width:r.width/(rect.y1-rect.y0)}:r);
        protectedArt=await blendParchment(protectedArt,{...coast,rivers},{inset:repaint,amount:.7});
      }
      let updated=isWorld&&registeredCoast.source?await applySandyCoast(protectedArt,masks,registeredCoast.source,{
        crop:rect,spanKm:spanKm??parent.span_km,satellite,
        destinationWidth:repaint?(activeVisual(parent)?.width??parent.width??undefined):outW,
      }):protectedArt;
      // The model edits the tight target crop, but pixels outside the zones
      // are never committed. Blend the selected areas into the active artwork
      // before review, so the user approves the result that will be saved.
      let reviewReference=preview,rawDraft:string|null=null;
      if(scopedZones&&repaint){
        if(!originalContext)throw Error("Reopen the active map.");
        rawDraft=updated;
        if(rawDraft===importedUrl){const reader=new FileReader();rawDraft=await new Promise<string>((res,rej)=>{reader.onload=()=>res(String(reader.result));reader.onerror=()=>rej(Error("Could not preserve the imported image."));reader.readAsDataURL(imported!);});}
        updated=await blendScopedZoneArtwork(rawDraft,originalContext,promptZones);
        reviewReference=originalContext;
      }
      updated=await protectZoneArtwork(updated,reviewReference,croppedProtected.map(z=>z.geometry));
      // A recovered draft must pass the same geography and approval checks.
      let review=await reviewDetailArtwork(updated,coast??registered.plan,sz.aspect,reviewReference,true);
      let result=review.recovery?.url?await protectZoneArtwork(review.recovery.url,reviewReference,croppedProtected.map(z=>z.geometry)):updated;
      if(scopedZones&&repaint&&review.recovery&&originalContext){
        // Geography recovery may restore pixels outside the selection. Restrict
        // it to the write mask without applying feather twice, and recheck.
        result=await blendScopedZoneArtwork(result,originalContext,promptZones.map(z=>({...z,feather:0})));
        result=await protectZoneArtwork(result,reviewReference,croppedProtected.map(z=>z.geometry));
        const post=await reviewDetailArtwork(result,coast??registered.plan,sz.aspect,reviewReference);
        review={...review,...post,recovery:{...review.recovery,url:result}};
      }
      // Some paths retain the imported blob URL; keep an independent data URL
      // before revoking the browser's source object URL.
      let resultUrl=result;
      if(result===importedUrl){const reader=new FileReader();resultUrl=await new Promise<string>((res,rej)=>{reader.onload=()=>res(String(reader.result));reader.onerror=()=>rej(Error("Could not preserve the imported image."));reader.readAsDataURL(imported!);});}
      // An unchanged candidate can still match the coastline perfectly. Check
      // the requested polygons separately before review (not semantic proof).
      let change:{id:string;changed:number|null}[]=[];
      try{change=await compareZoneArtwork(resultUrl,reviewReference,promptZones.filter(z=>!z.locked&&z.kind!=="protected"));}catch{/* Geometry review is still available. */}
      setZoneChange(change);
      // Commit image, comparison and all frozen inputs together, even if the
      // live editor refetched while Spark was working.
      unblendedDraft.current=rawDraft;setCrop(reviewReference);setGuidePreview(guidePreview);setArtReview(review);setBasis(currentBasis);setOverlay(renderSnapshot);setReceipt(renderReceipt);setRenderedSettings(settings);setExpanded(false);setShowMasks(false);
      const safeLand=canUseDetailLand(review);
      setFade(safeLand?1:0);setShowGuide(false);
      if(!safeLand)setErr("Atlas could not verify all the land in this draft. Showing the original crop. Fit the landmass or choose a different model before trying again.");
      setImg(resultUrl);setFinal(true);
    } catch (e) { setErr((e as Error).message); } finally { if(importedUrl)URL.revokeObjectURL(importedUrl);setBusy(false);setRendering(false); }
  }

  async function accept() {
    if (!img || !final || (!repaint&&!name.trim())||!reviewed||basis!==currentBasis||!safeReview||!inputsReady||busy) return;
    setBusy(true);
    try {
      // Validate all carried markers before saving the new map or any related lore.
      await verifyParentArtwork();
      if(renderBasis(await readBlueprint(parent))!==renderBasis(blueprint.data))throw Error("Render instructions changed. Generate again.");
      const [fresh,visibleLayers]=await Promise.all([qc.fetchQuery({...featuresQuery(parent.id),staleTime:0}),qc.fetchQuery({...layersQuery(projectId),staleTime:0})]);
      if(featuresBasis(fresh)!==featuresBasis(allWorldFeatures)||layersBasis(visibleLayers)!==layersBasis(layers))throw Error("The area’s geometry or layers changed. Your draft is preserved; inspect the updated inputs before saving.");
      if(target){
        const existing=await supabase.from("maps").select("id,lore_entry_id,name,scale,style_ref,image_path").eq("project_id",projectId).eq("parent_map_id",parent.id);
        if(existing.error||existing.data?.some(m=>m.image_path&&(target.entryId?m.lore_entry_id===target.entryId:!m.lore_entry_id&&m.name===target.name&&m.scale===target.scale)&&(m.style_ref??DEFAULT_STYLE_REF)===styleRef))throw Error("An independent render already exists for this area and style. Open it to refresh.");
      }
      if(repaint){
        if(!parentUrl||repaintIssue)throw Error(repaintIssue??"Reopen the active map.");
        await saveRegionArtwork(parent,parentUrl,img,rect,scopedZones?undefined:covered,selectedZones[0]?.geometry,protectedZones.map(z=>z.geometry),selectedZones.slice(1).map(z=>z.geometry));
        if(blueprint.data&&scopedZones){const prior=blueprint.data;try{await saveBlueprint(parent,{...prior,zones:prior.zones.map(z=>{const selected=selectedZones.find(v=>v.id===z.id);return selected&&!zoneChange.some(c=>c.id===z.id&&c.changed!==null&&c.changed<3)?{...z,rendered:zoneSignature(selected)}:z;})},prior);await qc.invalidateQueries({queryKey:blueprintKey(parent)});}catch{toast.warning("Artwork saved, but zone status could not be updated. Check the saved instructions.");}}
        await qc.invalidateQueries({queryKey:qk.maps(projectId)});
        toast.success("Area updated. The previous map is in artwork history.");
        onClose();
        return;
      }
      const carriedPreview = carryOver(childTargetFeatures(safeFeatures,target).filter((f) => !entryId || f.lore_entry_id !== entryId || entry?.type==="settlement"&&f.kind==="marker").map(f => ({...f,style:{...f.style,inherited_from:f.id}})), m, "preview", null).map((f) => {
        const linked = lore.find((e) => e.id === f.lore_entry_id);
        return f.kind === "marker" && linked ? { ...f, ...markerLink(f, linked, layers) } : f;
      });
      let eid = entryId;
      if (!eid && !quick && scale!=="settlement") {
        const typ = scale === "kingdom" ? "kingdom" : scale === "continent" ? "continent" : "region";
        const e = await createEntry({ project_id: projectId, name: name.trim(), type: typ, realm_id: parent.realm_id });
        eid = e.id;
        if (parent.lore_entry_id) await createRelationship({ project_id: projectId, source_id: e.id, target_id: parent.lore_entry_id, rel_type: "located_within" });
      }
      const { data: row, error } = await supabase.from("maps").insert({
        project_id: projectId, name: name.trim(), scale, realm_id: parent.realm_id, parent_map_id: parent.id, lore_entry_id: eid,
        transform: m as never, coverage: coverageFromAffine(m) as never, calibration_status: target?"calibrated":"approximate", calibration_error: null,
        style_ref: styleRef, generated: true, description: entry?.summary ?? null,
      }).select("id").single();
      if (error) throw error;
      let childPath: string;
      try { childPath = (await uploadMapImage(projectId, row.id, await dataUrlToFile(img, `${name}.png`))).path; }
      catch (e) { await supabase.from("maps").delete().eq("id", row.id); throw e; }
      if(registered.plan){
        const p={...registered.plan,sourceImagePath:childPath,elevation:{...registered.plan.elevation,sourceImagePath:childPath}};
        const saveJson=(path:string,value:unknown)=>supabase.storage.from("project-files").upload(path,new Blob([JSON.stringify(value)],{type:"application/json"}),{upsert:false,contentType:"application/json"});
        const saved=await Promise.all([saveJson(worldPlanPath(projectId,row.id),p),saveJson(elevationPath(projectId,row.id),p.elevation),saveJson(hydrologyPath(projectId,row.id),{version:1,sourceImagePath:childPath,rivers:p.rivers,lakes:p.lakes}),saveJson(climatePath(projectId,row.id),p.latitudes)]);
        if(saved.some(s=>s.error))toast.warning("Child map saved, but some inherited physical files could not be written. Check its terrain before using it.");
      }else await carryElevation(row.id, childPath);
      if(brief.trim()||inheritedBrief||croppedZones.length){
        const newMap={...parent,id:row.id,image_path:childPath};
        const initial=emptyBlueprint(childPath);
        const zones=croppedZones.filter(z=>z.loreId!==entryId||z.kind!=="settlement").map(z=>{const next={...z,id:crypto.randomUUID(),rendered:undefined};return {...next,rendered:zoneSignature(next)};});
        try{await saveBlueprint(newMap,{...initial,brief:[inheritedBrief,brief].filter(Boolean).join("\n"),zones,inherit:inheritBrief},initial);}
        catch{toast.warning("Child artwork saved, but render instructions could not be retained. Reopen its instructions before updating.");}
      }
      const style = styles.find((s) => s.ref === styleRef);
      await supabase.from("map_generations").insert({ project_id: projectId, map_id: row.id, kind: plan ? "settlement" : "region", style_ref: styleRef, style_version: style?.version ?? 1, brief: brief || null, settlement_plan: (plan as never) ?? null });
      const carried = carriedPreview.filter((f) => !eid || f.lore_entry_id !== eid || entry?.type==="settlement"&&f.kind==="marker").map((f) => ({ ...f, map_id: row.id, geometry: f.geometry as never, style: f.style as never }));
      if (carried.length) { const { error: ce } = await supabase.from("map_features").insert(carried as never); if (ce) toast.error(`Map saved, but existing places couldn't be copied: ${ce.message}`); }
      if (onCreated) {
        try {
          const child = await supabase.from("maps").select("*").eq("id",row.id).eq("project_id",projectId).single();
          if (child.error || !child.data) throw Error("Map unavailable.");
          await onCreated(child.data,context.context.anchors.filter(a=>a.artwork&&a.kind==="marker").map(a=>a.point));
        } catch { toast.warning("Map saved. Check the new map’s lore changes before the next artwork update."); }
      }
      qc.invalidateQueries({ queryKey: qk.maps(projectId) }); qc.invalidateQueries({ queryKey: qk.lore(projectId) });
      toast.success(`${name} map created${carried.length ? ` with ${carried.length} existing place${carried.length > 1 ? "s" : ""}` : ""}`);
      navigate({ to: "/p/$projectId/atlas/$mapId", params: { projectId, mapId: row.id }, search: { focus: undefined } });
    } catch (e) { toast.error((e as Error).message); setBusy(false); }
  }

  /** The child opens with the parent's terrain for this region, so its Physical view is never flat. */
  async function carryElevation(childId: string, childPath: string) {
    try {
      const { data: blob } = await supabase.storage.from("project-files").download(elevationPath(projectId, parent.id));
      if (!blob) return;
      const saved = cleanModel(JSON.parse(await blob.text()));
      if (!matchesMapArtwork(saved, parent.image_path)) return;
      const child = resampleElevation(saved, m, childPath); if (!child) return;
      const path = elevationPath(projectId, childId);
      const up = await supabase.storage.from("project-files").upload(path, new Blob([JSON.stringify(child)], { type: "application/json" }), { upsert: true, contentType: "application/json" });
      if (!up.error) qc.setQueryData(["elevation", path], child);
    } catch { /* the parent has no terrain yet; the child can still read its own */ }
  }

  if(minimized)return <div role="status" className="fixed bottom-20 right-4 z-40 max-w-[calc(100vw-2rem)] rounded-lg border bg-popover p-3 shadow-lg"><p className="text-sm font-medium">{busy?"Rendering "+(name||"selected area")+"…":err?"Render needs attention":img?"Map ready for review":"Area render"}</p><p className="text-xs text-muted-foreground">Keep this map open to retain the preview.</p><Button variant="outline" className="mt-2 w-full min-h-10" onClick={()=>minimize(false)}>Return to area render</Button></div>;
  return (
    <div className="atlas-detail-sheet fixed inset-x-0 bottom-0 z-40 flex max-h-[85dvh] flex-col overflow-hidden rounded-t-2xl border bg-background shadow-panel md:absolute md:inset-x-auto md:bottom-3 md:right-3 md:top-3 md:max-h-none md:w-[26rem] md:rounded-xl">
      <div className="flex shrink-0 items-center gap-2 border-b px-4 py-3">
        <Sparkles className="h-4 w-4 text-primary" /><span className="eyebrow flex-1">Generate this area</span>
        {rendering&&<Button size="sm" variant="outline" onClick={()=>minimize(true)}>Minimise</Button>}
        <button aria-label="Close" onClick={onClose} disabled={busy} className="grid h-8 w-8 place-items-center rounded hover:bg-accent"><X className="h-4 w-4" /></button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
        {!img&&!busy&&<div className="space-y-2">
          <div role="group" aria-label="Generation destination" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
            {[false,true].map(value=><button key={String(value)} type="button" aria-pressed={repaint===value}
              className={cn("min-h-11 rounded-md px-2 text-sm font-medium",repaint===value?"bg-background shadow-sm":"text-muted-foreground")}
              disabled={!!target&&value||scopedZones&&!value} onClick={()=>{setRepaint(value);setReviewed(false);setErr(null);setBasis(null);}}>
              {value?"Update this map":"New detailed map"}
            </button>)}
          </div>
          <p className="text-xs text-muted-foreground">{repaint?scopedZones?"Only the outlined zones will change. Enhance the existing image and add requested features, with soft inward edges.":"The frame fits inside your selection. Check its edges before rendering. Earlier artwork stays in history.":"Create a separate close-up linked to this map."}</p>
        </div>}
        {parentUrl&&!img&&!busy&&<section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
            <span className="font-medium">{scopedZones?"Selected zone crop":"Area to generate"}</span><span className="text-muted-foreground">{MAP_SCALES.find(s=>s.key===scale)?.label} · {outW} × {outH}</span>
          </div>
          <div className="grid min-h-24 place-items-center overflow-hidden rounded-md border bg-canvas">
            {sourcePreview.data?<div className="relative" style={{aspectRatio:sz.aspect,width:`min(100%, ${28*sz.aspect}dvh)`}}><img src={comparison??sourcePreview.data.url} alt={comparison?"Satellite coastline preview":"Current map crop"} className="absolute inset-0 h-full w-full object-fill" draggable={false}/>{scopedZones&&<svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label="Editable zone outlines; everything outside is context">{promptZones.map((z,i)=><polygon key={z.id+":"+i} points={z.geometry.map(([x,y])=>`${x*1000},${y*1000}`).join(" ")} stroke="#f0abfc" strokeWidth={2} vectorEffect="non-scaling-stroke" fill="#d946ef" fillOpacity={.07}/>)}</svg>}</div>
            :<p role="status" className="p-3 text-xs text-muted-foreground">{sourcePreview.isError||source.isError?"The source crop could not be loaded.":"Preparing source crop…"}</p>}
          </div>
          {canPreviewCoast&&<div className="flex flex-wrap items-center gap-2 text-xs">
            <Button type="button" variant="outline" className="min-h-10" aria-pressed={showCoast}
              onClick={()=>setShowCoast(v=>!v)}>{showCoast?"Show current crop":"Preview coastline · free"}</Button>
            {showCoast&&<span className="text-muted-foreground">{coastalPreview.isError?"Preview unavailable. Showing the current crop.":comparison?"Local preview · no changes saved":"Blending the coastline…"}</span>}
          </div>}
          {(sourcePreview.isError||source.isError)&&<Button type="button" variant="outline" size="sm" onClick={()=>source.isError?void source.refetch():void sourcePreview.refetch()}>Retry source preview</Button>}
          <p className="text-xs text-muted-foreground">{widthKm?fmtDist(widthKm)+" wide · ":""}{resolution?Number(resolution.toPrecision(3))+" km/px · ":""}{scale==="world"?(parchment?"World terrain":"Orbital terrain"):level==="wide"?"Continental terrain":level==="regional"?"Regional terrain":"Local detail"}{landPercent!==null?" · "+landPercent+"% registered land":""}</p>
          {scopedZones&&<p className="text-xs text-muted-foreground">Magenta outlines mark the editable footprint. Everything outside the outlines is kept unchanged.</p>}
          {isWorld&&registeredCoast.source&&<TerrainPaintPreview {...guide}/>}
          {!scopedZones&&<AtlasAreaFrame url={sourceUrl??parentUrl} rect={rect} w={parent.width??1} h={parent.height??1} landmasses={registeredCoast.source?.landmasses??[]} onChange={changeFrame} disabled={!!target||busy}/>}
          {mostlyWater&&<div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-xs space-y-2">
            <p>This crop is mostly water. {isWorld&&landPercent?"Atlas will guide the model to the islands in this frame. ":""}For more land detail, choose Fit nearby landmass above.</p>
            <label className="flex min-h-9 items-center gap-2"><input type="checkbox" checked={confirmedWater===areaKey} onChange={e=>setConfirmedWater(e.target.checked?areaKey:null)}/>I intentionally want this water-heavy area.</label>
          </div>}
        </section>}
        <RenderModelPicker kind={renderKind} size={sz.size} value={renderModel} onChange={setRenderModel} quality={quality} onQualityChange={setQuality} disabled={busy}/>
        {!repaint&&<div className="space-y-1.5"><Label>Name</Label>
          {target?<p className="rounded border p-2 text-sm">{target.name} · full saved outline</p>:entry ? <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"><span>{entry.name} <span className="text-muted-foreground">· linked lore</span></span><button onClick={() => setEntryId(null)} className="text-xs text-muted-foreground hover:text-foreground">Unlink</button></div>
            : <><Input placeholder="e.g. Graymarch" value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
              <button type="button" onClick={() => setPicking(!picking)} className="text-xs text-muted-foreground underline">{picking ? "Cancel" : "Or link existing lore"}</button>
              {picking && <EntryPicker entries={lore.filter(e=>e.type!=="settlement"||placed.has(e.id))} onPick={(e) => { setEntryId(e.id); setPicking(false); }} />}</>}
        </div>}
        {duplicateTarget&&<p role="alert" className="text-xs text-amber-600">This area already has a map in this style. Open it to refresh, or choose another style.</p>}{townProblem&&<p role="alert" className="text-xs text-destructive">{townProblem}</p>}
        {!parentUrl && <p role="status" className="text-sm">Waiting for the current artwork…</p>}
        {!repaint && quick && !entry && <p className="text-xs text-muted-foreground">This close-up stays linked to its parent map without adding a new lore entry.</p>}
        <details open={target&&duplicateTarget?true:undefined} className="space-y-3 rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Advanced settings
          </summary>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label>Scale</Label><Select value={scale} disabled={repaint||!!target} onValueChange={setScale}><SelectTrigger className="h-11"><SelectValue /></SelectTrigger><SelectContent>{MAP_SCALES.map((s) => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1.5"><Label>Output</Label><p className="flex h-11 items-center text-sm text-muted-foreground">{sz.label}</p><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={highRes&&!gptDraft} disabled={busy||gptDraft} onChange={e=>setHighRes(e.target.checked)}/>High resolution{gptDraft?" (unavailable for Draft)":""}</label></div>
        </div>
        <div className="space-y-1.5"><Label>Style</Label><StylePicker projectId={projectId} value={styleRef} onChange={setStyleRef} parent={parent} parentUrl={parentUrl} /></div>
        </details>
        <section className="space-y-1 rounded border p-3 text-xs"><p className="font-medium">Geography &amp; locations</p>
        <p className="text-muted-foreground">Only placed towns with a visible footprint are included. Smaller towns stay as pins.</p>{physical.isPending?<p>Reading parent physical layers…</p>:physical.isError?<p role="alert">Parent data could not be read. <button className="underline" onClick={()=>void physical.refetch()}>Retry</button></p>:<>{context.context.anchors.some(a=>a.artwork)&&<p className="line-clamp-3">Draw into the map · {context.context.anchors.filter(a=>a.artwork).map(a=>a.name).join(", ")}</p>}
          <details><summary className="cursor-pointer py-2">Review {context.context.anchors.length} placements and terrain</summary><p>{registered.warning}</p><p>Setting: {geography.setting} · {geography.elevationM===null?"Elevation unknown":geography.elevationM+" m"}{geography.coastKm!==null?" · coast ~"+geography.coastKm+" km":""}{geography.riverKm!==null?" · river ~"+geography.riverKm+" km":""}</p><p>{context.context.anchors.length} registered artwork/context anchors{context.context.omitted?" · "+context.context.omitted+" omitted from bounded prompt":""}. Private or draft lore is not sent automatically.</p>{context.context.anchors.map(a=><p key={a.code}>{a.code} · {a.name} · {a.artwork?"Render once":a.type==="settlement"?"Pin only":"Context / overlay"}{a.footprint?" · "+a.footprint.diameterKm+" km across from "+a.footprint.source+(a.footprint.pixels?" · "+a.footprint.pixels+" px":""):""}</p>)}</details></>}{clipped.error&&<p role="alert" className="text-destructive">{clipped.error}</p>}{registeredCoast.error&&<p role="alert" className="text-destructive">{registeredCoast.error}</p>}</section>
        {isTown && !townProblem && (
          <div className="space-y-2 rounded-lg border p-3">
            <p className="flex items-center gap-1.5 text-sm font-medium"><Castle className="h-4 w-4" />Settlement layout</p>
            <p className="text-xs">{population?"Population "+population.toLocaleString()+" · ":""}{town?.footprint?.diameterKm} km across from {town?.footprint?.source}. Edit the town’s lore to change its size.</p>
            {(!plan&&geography.setting==="offshore"||plan?.assumptions.water==="offshore")&&<p className="text-xs text-destructive">The pin appears offshore. Move it or check the water setting below.</p>}
            <details className="space-y-2"><summary className="cursor-pointer py-2 text-xs">Settlement planning</summary>
            <p className="text-xs text-muted-foreground">Population and size come from the linked lore. Water access comes from Atlas; unknown defences remain unspecified. Review these editable assumptions before drawing.</p><div className="grid grid-cols-2 gap-2 text-xs"><label>People per household<Input type="number" min={1} max={30} value={household} onChange={e=>setHousehold(Math.max(1,Math.min(30,Number(e.target.value)||1)))}/></label><label>Households per building<Input type="number" min={1} max={100} value={householdsPerBuilding} onChange={e=>setHouseholdsPerBuilding(Math.max(1,Math.min(100,Number(e.target.value)||1)))}/></label><label>Economy<select className="block min-h-10 w-full rounded border bg-background" value={economy} onChange={e=>setEconomy(e.target.value as SettlementPlanningInput["economy"])}>{ECONOMIES.map(x=><option key={x}>{x}</option>)}</select></label><label>Water access<select className="block min-h-10 w-full rounded border bg-background" value={waterSetting} onChange={e=>setWaterSetting(e.target.value as typeof waterSetting)}><option value="auto">Atlas · {geography.setting}</option>{WATER_SETTINGS.map(x=><option key={x}>{x}</option>)}</select></label><label>Defences<select className="block min-h-10 w-full rounded border bg-background" value={defences} onChange={e=>setDefences(e.target.value as SettlementPlanningInput["defences"])}><option value="unknown">Not specified</option><option value="none">Unwalled</option><option value="fortified">Fortified</option></select></label></div>
            {plan ? <div className="text-xs text-muted-foreground"><p><span className="capitalize">{plan.tier}</span> · {plan.households.toLocaleString()} households · {plan.summary}</p><p>{plan.features.join("; ")}</p><p className="mt-1">Editable planning estimates, not exact AI building counts. {plan.assumptions.water==="offshore"?"The pin is offshore. Confirm a suitable setting or move it before generating.":""}</p></div>
              : <p className="text-xs text-muted-foreground">Add a population to the lore for household and district estimates.</p>}
            </details>
          </div>
        )}
        {zoneClipError&&<p role="alert" className="text-xs text-destructive">A zone cannot be represented in this crop. Adjust its boundary before rendering.</p>}
        {blueprint.isError&&<p role="alert" className="text-xs text-destructive">Could not read saved render instructions. Reopen the area to retry.</p>}
        {zoneBrief.length>12000&&<p role="alert" className="text-xs text-destructive">Instructions exceed the render limit. Choose a smaller area or shorten the instructions.</p>}
        {zoneSummary.length>0&&<details className="rounded border p-2 text-xs"><summary className="cursor-pointer font-medium">{zoneSummary.reduce((n,z)=>n+z.count,0)} instruction zones · {zoneSummary.length} materials</summary><ul className="mt-2 max-h-[min(12rem,28dvh)] space-y-2 overflow-y-auto overscroll-contain pr-1">{zoneSummary.map((z,i)=><li key={i} className="break-words border-b pb-1.5 last:border-0"><span className="font-medium">{z.label}{z.count>1?" ×"+z.count:""} · {z.density}% coverage</span><p className="text-muted-foreground">{z.brief}</p></li>)}</ul></details>}
        <div className="space-y-1.5"><Label>Render instructions <span className="text-muted-foreground">(saved with new child)</span></Label>{!repaint&&blueprint.data?.inherit&&!!blueprint.data.brief&&<label className="text-xs flex gap-2"><input type="checkbox" checked={inheritBrief} onChange={e=>setInheritBrief(e.target.checked)}/>Inherit parent map instructions</label>}<Textarea rows={3} maxLength={900} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="e.g. misty river valleys, old watchtowers on the ridges" /></div>
        {!repaint&&inside.some((f) => f.lore_entry_id !== entryId) && <details className="text-xs text-muted-foreground"><summary className="cursor-pointer py-2">Inherited placements</summary>{inside.filter((f) => f.lore_entry_id !== entryId).map(nameOf).filter(Boolean).join(", ")}</details>}
        {img&&final&&basis===currentBasis&&zoneChange.some(c=>c.changed!==null&&c.changed<3)&&<div role="status" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-xs"><b>Little or no visible change in {new Set(zoneChange.filter(c=>c.changed!==null&&c.changed<3).map(c=>c.id)).size} requested zone(s).</b> The model may have kept the old terrain or geography recovery may have restored it. Check the New image and registered guide. Retry with another model if needed. Unchanged zones will remain awaiting render even if you save this image.</div>}
        {artReview?.recovery&&basis===currentBasis&&<div role="status" className="space-y-1 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <p className="font-medium">{originalOnly?"Original land retained":"Missing land restored"}</p>
          <p className="text-xs">{originalOnly
            ? "Spark returned too little land detail. Atlas kept the original terrain. "+(originalBlocked?"Fit the landmass or change models to generate new terrain.":"You can keep it as a close-up or fit the landmass for a new render.")
            : "Atlas restored missing terrain from the original crop and kept the new detail elsewhere. Check the shoreline before saving."}</p>
        </div>}
        {img&&final&&parentUrl&&!busy&&!scopedZones&&<AtlasAreaFrame url={sourceUrl??parentUrl} rect={rect} w={parent.width??1} h={parent.height??1} landmasses={registeredCoast.source?.landmasses??[]} onChange={changeFrame} disabled={!!target||scopedZones||busy}/>}
        {(crop || img || busy) && (
          <div className="space-y-2">
            <div className="relative mx-auto overflow-hidden rounded-lg border bg-canvas" style={{ aspectRatio: `${outW}/${outH}`, width: final&&!expanded?`min(100%, ${39*sz.aspect}dvh)`:"100%" }}>
              {crop ? <img src={showGuide&&guidePreview?guidePreview:crop} alt={showGuide?"Registered geography and anchors":"Original region"} className="absolute inset-0 h-full w-full object-cover" />
                : sourcePreview.data&&<img src={sourcePreview.data.url} alt="Original region while preparing" className="absolute inset-0 h-full w-full object-cover" draggable={false} />}
              {img && <img src={img} alt={artReview?.recovery?"Map with restored land":"Generated map"} style={{ opacity: final ? fade : 1 }} className={cn("absolute inset-0 h-full w-full object-cover transition-[filter]", final ? "blur-0" : "blur-2xl")} />}
              {overlay&&showMasks&&<DetailRenderOverlay snapshot={overlay} opacity={maskOpacity}/>}
              {busy && <p className="absolute inset-0 grid animate-pulse place-items-center text-sm text-muted-foreground">Drawing the region…</p>}
            </div>
            {img&&final&&<div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="ghost" aria-pressed={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?"Fit preview":"Enlarge preview"}</Button><Button type="button" size="sm" variant="outline" onClick={downloadDraft}><Download className="mr-1.5 h-4 w-4"/>Download draft</Button>{overlay&&<Button type="button" size="sm" variant={showMasks?"secondary":"outline"} aria-pressed={showMasks} onClick={()=>{setShowMasks(v=>!v);setShowGuide(false);setFade(1);}}><Layers className="mr-1.5 h-4 w-4"/>{showMasks?"Hide masks":"Show masks"}</Button>}</div>}
            {showMasks&&overlay&&<div className="space-y-2 text-xs"><div className="flex flex-wrap gap-x-3 gap-y-1"><span className="text-cyan-400">● Coast & water</span><span className="text-pink-400">● Anchors</span><span className="text-fuchsia-400">● Instruction / locked zones</span>{overlay.paint&&<span>Coloured areas · terrain paint</span>}</div><div className="flex items-center gap-3"><span>Mask opacity</span><Slider aria-label="Mask opacity" value={[maskOpacity]} min={.1} max={1} step={.05} onValueChange={([v])=>setMaskOpacity(v)}/></div><p className="text-muted-foreground">Inputs used for this draft. The overlay is not saved into the image.</p></div>}
            {receipt&&<details className="rounded-lg border p-2 text-xs"><summary className="cursor-pointer font-medium">Render inputs sent · {receipt.visibleMasks} terrain masks</summary><div className="space-y-2 pt-2"><p>Model: {receipt.model}</p><p>{receipt.writtenMaskRecords} of {receipt.visibleMasks} visible masks had individual written records. The registered raster guide contains the painted footprint; colours are not output instructions. Child-map instruction zones are listed separately in the prompt.</p><ol className="list-decimal pl-5 space-y-1">{receipt.references.map((ref,i)=><li key={i}>{ref.label}</li>)}</ol><div className="flex items-center justify-between"><span className="font-medium">Exact render prompt ({receipt.prompt.length.toLocaleString()} characters)</span><Button size="sm" variant="ghost" onClick={()=>void navigator.clipboard.writeText(receipt.prompt).then(()=>toast.success("Render prompt copied")).catch(()=>toast.error("Could not copy the prompt."))}>Copy</Button></div><pre className="max-h-52 overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-2 text-[11px]">{receipt.prompt}</pre><p className="text-muted-foreground">These are the inputs sent to the renderer, not a guarantee of how faithfully the model followed them.</p></div></details>}
            {guidePreview&&<Button size="sm" variant="outline" onClick={()=>{setShowGuide(v=>!v);setShowMasks(false);setFade(showGuide?1:0);}}>{showGuide?"Show result":"Show registered guide"}</Button>}{img && final && <><div className="flex items-center gap-3 text-xs text-muted-foreground"><span>Original</span><Slider value={[fade]} min={0} max={1} step={0.01} onValueChange={([v]) => setFade(v)} /><span>{artReview?.recovery?"Restored":"New"}</span></div>{artReview&&<p className="text-xs">{artReview.aspectMatches?"Output aspect matches.":"Output aspect differs; regenerate before saving."} {artReview.coastAgreement===null?"Coastline comparison not conclusive.":"Approximate land/water agreement: "+artReview.coastAgreement+"%. Colour-based check; inspect the overlay."}{artReview.landRetention!=null?" Registered land retained: "+artReview.landRetention+"%.":""}</p>}{basis!==currentBasis&&<div className="space-y-2 rounded-md border border-amber-500/50 p-3 text-xs"><p className="font-medium">Draft preserved — {basisChanges.join(', ')} changed.</p><p className="text-muted-foreground">Restore the original render settings to use this draft if its registered geography is unchanged. Otherwise download it, or review the saved image against the current frame without spending coins.</p>{renderedSettings&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={restoreRenderSettings}>Restore render settings</Button>}</div>}{safeReview&&basis===currentBasis&&<label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-4 shrink-0" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>{originalOnly?"I reviewed this close-up and want to keep the original terrain.":target?"I confirm the complete outline and anchor alignment match the saved parent geography.":"I reviewed the crop, anchor placement and geographic alignment."}</label>}</>}
          </div>
        )}
        {isGptAtlasRenderer(renderModel)&&<BackgroundEdits key={parent.id} land={false} projectId={projectId} mapId={parent.id} enabled={background} onEnable={setBackground} disabled={busy}
          onFrame={target||scopedZones?undefined:info=>{if(info.crop)changeFrame(info.crop);}} onReview={id=>{if(readyToGenerate)void generate(undefined,id);else toast.error("Resolve the frame warnings before reviewing.");}}/>}
        <input ref={importRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void generate(file);}}/>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={!readyToGenerate} onClick={()=>importRef.current?.click()}><Upload className="mr-1.5 h-4 w-4"/>Review saved image</Button>
          {img&&final&&!originalBlocked&&canRecheckDraft&&basis!==currentBasis&&<Button type="button" variant="outline" size="sm" disabled={!readyToGenerate} onClick={async()=>{if(!window.confirm("Recheck this draft against the current map inputs? Coast and protected artwork may be restored to match the registered map. No AI generation will be charged."))return;try{const blob=await(await fetch(unblendedDraft.current??img)).blob();await generate(new File([blob],"atlas-draft",{type:blob.type}));}catch(e){toast.error((e as Error).message);}}}>Recheck this draft</Button>}
        </div>
        <p className="text-xs text-muted-foreground">Review an existing image for this exact frame without another AI render. Atlas checks alignment and retains protected areas; confirm the masks and placements before saving.</p>
        <p className="text-xs text-muted-foreground">{repaint?scopedZones?"Preview includes feathered zone edges. Apply to map saves only the selected zones.":"Only pixels inside the selected frame change when you choose “Apply to map”.":target?"Saving creates an independent, registered area map. The parent remains unchanged until you approve a synchronisation.":"Saving creates a linked map. Its position is approximate until calibrated."}</p>
      </div>
        <div className="shrink-0 space-y-2 border-t bg-background px-4 pt-2 pb-[calc(.5rem+env(safe-area-inset-bottom))]">
          {err && <p role="alert" className="max-h-[20dvh] overflow-y-auto rounded-md border border-destructive/40 p-2 text-xs text-destructive break-words">{err}</p>}
          {!busy&&generationBlockers.length>0&&<div role="status" className="max-h-[24dvh] overflow-y-auto rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs space-y-1">
            <p className="font-medium">Cannot generate yet</p>
            <p>{generationBlockers[0]}</p>
            {generationBlockers.length>1&&<details><summary className="cursor-pointer">{generationBlockers.length-1} more {generationBlockers.length===2?"check":"checks"}</summary><ul className="list-disc pl-4">{generationBlockers.slice(1).map((reason,i)=><li key={i}>{reason}</li>)}</ul></details>}
            {canRetryInputs&&<Button type="button" size="sm" variant="outline" onClick={retryRenderInputs}>Retry map data</Button>}
          </div>}
          <div className="flex gap-2">
          {img && final ? <>
            <SparkButton actions={mapCoinActions(sz.size)} variant="outline" className="h-11" disabled={!readyToGenerate} onClick={()=>void generate()}><RefreshCw className="mr-1.5 h-4 w-4" />Again</SparkButton>
            <Button className="h-11 flex-1" disabled={busy||!inputsReady||!name.trim()&&!repaint||!reviewed||basis!==currentBasis||!safeReview} onClick={accept}><Check className="mr-1.5 h-4 w-4" />{repaint?"Apply to map":originalOnly&&!originalBlocked?"Use close-up":"Use this map"}</Button>
          </> : <SparkButton actions={mapCoinActions(sz.size)} variant="spark" className="h-11 w-full" disabled={!readyToGenerate} onClick={()=>void generate()}><Sparkles className="mr-1.5 h-4 w-4" />{busy ? "Generating…" : background&&isGptAtlasRenderer(renderModel)?"Queue area":repaint?"Re-render this area":"Generate detailed map"}</SparkButton>}
          </div>
        </div>

    </div>
  );
}
