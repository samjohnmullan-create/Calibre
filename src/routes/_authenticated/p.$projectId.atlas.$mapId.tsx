import {AtlasZoneComposer,newZoneDraft,type ZoneDraft} from "@/components/ek/atlas/AtlasZoneComposer";
import {zoneBrushRings} from "@/lib/ek/atlas-zone-brush";
import {AtlasAreaCard,AtlasAreaList} from "@/components/ek/atlas/AtlasAreaNavigator";
import {atlasAreas,areasAt,doubleTapArea,preferredAreaMap,type AtlasArea} from "@/lib/ek/atlas-area-navigation";
import {useLiveGlobeArtwork} from "@/lib/ek/atlas-live-artwork";
import {artworkShadingVisible,paintedWaterVisible,unchartedVisible} from "@/lib/ek/map-view";
import {RenderBlueprintEditor,BlueprintOutlines} from "@/components/ek/atlas/RenderBlueprintEditor";
import {useBlueprint,blueprintPath,blueprintKey,saveBlueprint} from "@/lib/ek/atlas-blueprint-store";
import {settlementZone,resolveZone,shapeRing,renderZoneSchema,zoneLoreCompatible,type RenderZone} from "@/lib/ek/atlas-render-blueprint";
import {childArtworkFingerprint} from "@/lib/ek/atlas-visual-revisions";
import {AtlasLayerReadiness} from "@/components/ek/atlas/AtlasLayerReadiness";
import {useProjectChronology} from "@/lib/ek/use-project-chronology";
import {atlasMapRealm,atlasDestinationYear,referenceClock,projectRecordsToClock,projectRelationshipDates} from "@/lib/ek/chronology-context";
import {calendarForRealm} from "@/lib/ek/chronology";
import {formatYear,parseCalendarYear} from "@/lib/ek/calendar";
import {CrossMapJourneys} from "@/components/ek/atlas/CrossMapJourneys";
import {HabitatPlacement} from "@/components/ek/atlas/HabitatPlacement";
import {isCanonical} from "@/lib/ek/canon-status";
import {isGeographicLore,resolveGeographicRealms} from "@/lib/ek/geographic-realm";
import {liveWorldPlaceReview} from "@/lib/ek/atlas-live-place-review";
import {AtlasTaskMenu,AtlasSetup} from "@/components/ek/atlas/AtlasTaskMenu";
import {atlasSetupStatus,type AtlasTaskAction,type SurveyTab} from "@/lib/ek/atlas-tasks";
import {atlasYear,featureYearAllowed,validMapTransform} from "@/lib/ek/atlas-integrity";
import {AtlasSurvey} from "@/components/ek/atlas/AtlasSurvey";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon as Sparkles } from "@/components/ek/SparkIcon";
import { featuresQuery, layersQuery, loreIndexQuery, mapsQuery, relationshipsQuery } from "@/lib/ek/api";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpLeft, ChevronDown, Globe2, Mountain, Route as RouteIcon, MousePointer2, MapPin, Hexagon, Spline, Type, PenTool, Undo2, Redo2, Layers, Settings2, Plus, Minus, Maximize, Minimize, ChevronRight, Check, X, CalendarRange, Eye, PencilRuler, ScanSearch, Map as MapIcon, Scissors } from "lucide-react";
import { ROUTE_TYPES, routeStroke, routeType } from "@/lib/ek/routes";
import { splitPolygon } from "@/lib/ek/landmass";
import {placeAtlasAreaLabels} from "@/lib/ek/atlas-area-labels";
import { GenericTokenSvg, TokenArtworkSvg } from "@/components/ek/LoreToken";
import { canSlice, archetype, inLens, isRevealed, layerForTool, lensOf, symbolOf, toolAllowed, type DrawTool } from "@/lib/ek/lenses";
import { resourcesOf } from "@/lib/ek/economy";
import { AUTO_FOUND_NOTE, MULTI_PLACE_TYPES, PLACE_PRESETS, anchorOf, enclosingEntries, foundInChanges, nearestMarker, presetOf } from "@/lib/ek/placement";
import { isRealm, realmColor } from "@/lib/ek/realm";
import { bannerPath } from "@/lib/ek/banner";
import { captureCamera, centreCamera, type CameraCentre } from "@/lib/ek/atlas-camera";
import { LinkedStampArtwork, StampArtwork } from "@/components/ek/atlas/StampArtwork";
import { AtlasStampStudio } from "@/components/ek/atlas/AtlasStampStudio";
import { saveMapStamps } from "@/lib/ek/atlas-stamp-store";
import { stampSize, stampInfo, type StampPlacement, type StampProjection } from "@/lib/ek/atlas-stamps";
import { tokenPath, TOKEN_DISPLAY_RADIUS } from "@/lib/ek/token";
import { nestedRegionFeature, territoryGroup, withRegionBoundaries } from "@/lib/ek/territories";
import { createEntry } from "@/lib/ek/api";
import type { Property } from "@/lib/ek/api";
import { MapLegend } from "@/components/ek/atlas/MapLegend";
import { ElevationReadout, type HeightProbe } from "@/components/ek/atlas/ElevationReadout";
import { ScaleBar, WorldSize } from "@/components/ek/atlas/Scale";
import { spanOf } from "@/lib/ek/distance";
import { traceRoute } from "@/lib/ek/ai/maps-ai.functions";
import { downscale } from "@/lib/ek/ai/map-gen-client";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { qk } from "@/lib/ek/api";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useFeatures, useLayers, useLoreIndex, useMaps, useMyRole, useRelationships, useSignedUrl, type Feature, type MapRow } from "@/lib/ek/api";
import { FieldGuideButton } from "@/components/ek/FieldGuide";
import { projectIntoChild, projectIntoParent, bbox, centroid, invertAffine, pointInPolygon, rectToAspect, aspectInsideSelection, type Pt, type Rect } from "@/lib/ek/geometry";
import { childrenOf, coverageOf, mapChain, transformOf } from "@/lib/ek/maps";
import {placementOverlapIssue,recordedPlacementPeriod,singleLocationType} from "@/lib/ek/atlas-placement-history";
import {activeVisual,displayArtworkPath} from "@/lib/ek/atlas-visual-revisions";
import {RenderManager} from "@/components/ek/atlas/RenderManager";
import {divideMapLabel,mapBorderKind} from "@/lib/ek/atlas-border-planner";
import {renderTargets,descendantFrames,zoneContextFrame,type RenderTarget} from "@/lib/ek/atlas-render-hierarchy";
import {ParentArtworkReview} from "@/components/ek/atlas/ParentArtworkReview";
import { childCoverage, overlapsRenderedLand, showChildArtworkOnParent, viewportMapRect } from "@/lib/ek/atlas-zoom";
import { settlementFootprint } from "@/lib/ek/atlas-map-scale";
import { canDrawContinents, isBlankWorld } from "@/lib/ek/atlas-blank";
import { drawnSurface } from "@/lib/ek/atlas-drawn-surface";
import { isDrawn, readDrawing } from "@/lib/ek/atlas-drawing-store";
import { BorderPlanner } from "@/components/ek/atlas/BorderPlanner";
import { WorldMaskStudio } from "@/components/ek/atlas/WorldMaskStudio";
import { SandyCoastPreview } from "@/components/ek/atlas/SandyCoastPreview";
import { WorldMaskOverlay } from "@/components/ek/atlas/WorldMaskOverlay";
import { WORLD_MASK_GROUPS, worldMasks, isWorldMaskFeature, worldMaskCoast, type WorldMaskGroup } from "@/lib/ek/atlas-world-masks";
import { AtlasBuildToolbar } from "@/components/ek/atlas/AtlasBuildToolbar";
import { DrawWorld, ChartedLand } from "@/components/ek/atlas/DrawWorld";
import { CommitLore, rememberGeneratedSites } from "@/components/ek/atlas/CommitLore";
import { AtlasZoomActions } from "@/components/ek/atlas/AtlasZoomActions";
import { DetailRegionPanel } from "@/components/ek/ai/DetailRegionPanel";
import { PlaceSuggestionsPanel, usePlaceSuggestions, type MapDraftContext } from "@/components/ek/ai/PlaceSuggestions";
import { newLandOutlines } from "@/lib/ek/lore-drafts";
import {missingAcceptedOutlines} from "@/lib/ek/atlas-workspace-tools";
import {reviewInheritedFeatures,copyInheritedFeature} from "@/lib/ek/atlas-inheritance";
import { cellRef, liftPoint, mapGrid, parentGridOnChild, refRange, type MapGrid } from "@/lib/ek/map-grid";
import { GridOverlay, ParentGridOverlay } from "@/components/ek/atlas/GridOverlay";
import { MapMeasureTools, MeasureReadout, MeasureOverlay, MetricGridOverlay } from "@/components/ek/atlas/MapMeasure";
import { gridStepKm, measureLength, metricGridPlan, nextMeasurePoints, validMeasurePoint, type MeasureMode } from "@/lib/ek/atlas-measure";
import { GlobePreview, type GlobePlace, type GlobeRegion,type GlobePanel } from "@/components/ek/atlas/GlobePreview";
import type {PlannedRoute} from "@/lib/ek/geography-planning";
import {editableOutline,insertOutlinePoint,removeOutlinePoint,outlineError} from "@/lib/ek/atlas-outline-edit";
import { AtlasViewBar } from "@/components/ek/atlas/AtlasViewBar";
import { atlasViewFor, atlasViewTarget, type AtlasView } from "@/lib/ek/atlas-view";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { SkyLayer } from "@/components/ek/atlas/SkyLayer";
import { ViewOptions, ArtworkDisplayOptions, UnchartedBackground, usePrefersReducedMotion } from "@/components/ek/atlas/ViewOptions";
import { useMapView } from "@/lib/ek/prefs";
import { hydrologyPath } from "@/lib/ek/hydrology";
import { loadWorldPlan, loadWater, useMapLatitudes } from "@/lib/ek/map-files";
import { planBiomeZones, worldPlanPath } from "@/lib/ek/world-plan";
import { matchesMapArtwork } from "@/lib/ek/elevation";
import { seedOf, skyRegions, spanForScale } from "@/lib/ek/weather";
import {buildAtmosphere,type Atmosphere} from "@/lib/ek/globe-weather";
import {plannedLandMask} from "@/lib/ek/world-geography";
import { sizeForAspect } from "@/lib/ek/ai/map-gen-client";
import { useElevation } from "@/components/ek/atlas/Elevation";
import { biomeColorOf, biomeFact, biomeKindOf } from "@/lib/ek/climate";
import { MapViewport, useViewport, type View, type ViewportApi } from "@/components/ek/atlas/MapViewport";
import {AtlasWorkspaceDock,workspaceFor} from "@/components/ek/atlas/AtlasWorkspaceDock";
import { ContentBrowser } from "@/components/ek/atlas/ContentBrowser";
import { MAP_CONTENT, initialContentNavigation, permittedContent, type NavigationEntry } from "@/lib/ek/map-navigation";
import { libraryLayer, libraryMarker, markerLayers, markerLink } from "@/lib/ek/marker-library";
import { PinMapDetails } from "@/components/ek/atlas/PinMapDetails";
import { MarkerToolbar } from "@/components/ek/atlas/MarkerToolbar";
import { canEditMarker, duplicateMarker, markerScale, stampRotation, movedMarker } from "@/lib/ek/marker-editing";
import { FeaturePanel } from "@/components/ek/atlas/FeaturePanel";
import { LayerPanel } from "@/components/ek/atlas/LayerPanel";
import {usePersonalAtlasLayers} from "@/components/ek/atlas/usePersonalAtlasLayers";
import {ATLAS_CHILD_OVERLAY,ATLAS_PARENT_OVERLAY,ATLAS_UNLAYERED_OVERLAY,displayLayerGroup,personalLayerVisible,orderedDisplayLayers,type AtlasVisibilityItem} from "@/lib/ek/atlas-display";
import { AiSeedPanel } from "@/components/ek/atlas/AiSeedPanel";
import { hitTest, hitTestAll, useFeatureStore, type Op } from "@/components/ek/atlas/features";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/p/$projectId/atlas/$mapId")({
  // Start reads early (also on link hover/tap) without blocking the page.
  loader: ({ context, params }) => { void context.queryClient.prefetchQuery(mapsQuery(params.projectId)); void context.queryClient.prefetchQuery(featuresQuery(params.mapId)); void context.queryClient.prefetchQuery(loreIndexQuery(params.projectId)); void context.queryClient.prefetchQuery(relationshipsQuery(params.projectId)); void context.queryClient.prefetchQuery(layersQuery(params.projectId)); },
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  staticData: { sitemap: false },
  validateSearch: (s: Record<string, unknown>): { focus?: string; seed?: boolean; terrain?: boolean; year?: number;placeLore?:string;flat?:boolean;draw?:boolean;refreshArt?:boolean } => ({ ...(s.refreshArt===true||s.refreshArt==="true"?{refreshArt:true}:{}), ...(s.draw===true||s.draw==="true"?{draw:true}:{}), ...(s.flat===true||s.flat==="true"?{flat:true}:{}), year:atlasYear(s.year), ...(typeof s.placeLore==="string"&&/^[0-9a-f-]{36}$/i.test(s.placeLore)?{placeLore:s.placeLore}:{}), ...(typeof s.focus === "string" ? { focus: s.focus } : {}), ...(s.seed === true || s.seed === "true" ? { seed: true } : {}), ...(s.terrain === true || s.terrain === "true" ? { terrain: true } : {}) }),
  head: () => ({ meta: [{ title: "Map viewer — Forge & Ink Atlas" }, { name: "description", content: "Explore layered world maps, group banners, territories and connected lore." }, { property: "og:title", content: "Map viewer — Forge & Ink Atlas" }, { property: "og:description", content: "Explore your world's territories, heraldry and connected lore." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: MapPage,
});

type Tool = "select" | "marker" | "area" | "region" | "line" | "label" | "edit" | "slice" | "ai" | "detail" | "measure";
const borderDash = (b?: string) => (b === "dashed" ? "7 5" : b === "dotted" ? "0.5 5" : undefined);
const polyArea = (g: Pt[]) => Math.abs(g.reduce((a, p, i) => { const q = g[(i + 1) % g.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const isDraw = (t: Tool): t is DrawTool => t === "marker" || t === "area" || t === "line" || t === "label";

type Group = "select" | "place" | "territory" | "route" | "terrain" | "spark";
/** Tool groups: pick what you're doing, then only that task's smaller tools appear. */
const GROUPS: { key: Group; label: string; icon: React.ComponentType<{ className?: string }>; tools: Tool[] }[] = [
  { key: "select", label: "Explore", icon: MousePointer2, tools: ["select", "edit", "measure"] },
  { key: "place", label: "Lore", icon: MapPin, tools: ["marker", "label"] },
  { key: "territory", label: "Borders", icon: Hexagon, tools: ["area", "region", "edit", "slice"] },
  { key: "route", label: "Roads & Routes", icon: RouteIcon, tools: ["line"] },
  { key: "terrain", label: "World", icon: Mountain, tools: [] },
  { key: "spark", label: "Spark", icon: Sparkles, tools: ["ai", "detail"] },
];
const groupOfTool = (t: Tool, current: Group): Group => (GROUPS.find((g) => g.key === current)?.tools.includes(t) ? current : GROUPS.find((g) => g.tools.includes(t))?.key ?? "select");

function MapPage() {
  const { projectId, mapId } = Route.useParams();
  const { data: maps = [], isLoading } = useMaps(projectId);
  const map = maps.find((m) => m.id === mapId);
  const { data: role } = useMyRole(projectId);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [askDelete, setAskDelete] = useState(false);
  async function deleteEmpty() {
    if (!map) return;
    const { data, error } = await supabase.from("maps").delete().eq("id", map.id).select("id");
    if (error || !data?.length) { toast.error(error?.message ?? "You can't delete this map."); return; }
    await qc.invalidateQueries({ queryKey: qk.maps(projectId) });
    toast.success(`${map.name} deleted`);
    navigate({ to: "/p/$projectId/atlas", params: { projectId } });
  }
  if (isLoading) return <div className="grid h-full place-items-center text-sm text-muted-foreground">Loading map…</div>;
  if (!map) return <div className="p-10 text-sm">Map not found. <Link to="/p/$projectId/atlas" params={{ projectId }} className="text-primary">Back to atlas</Link></div>;
  if (!map.image_path || !map.width || !map.height) return (
    <div className="grid h-full place-items-center p-6">
      <div className="max-w-sm space-y-3 rounded-lg border border-border bg-card p-6 text-center">
        <h1 className="font-display text-2xl">{map.name}</h1>
        <p className="text-sm text-muted-foreground">This map has no artwork yet. Upload a map image to start placing markers, territories and routes.</p>
        <div className="flex flex-col gap-2">
          <Link to="/p/$projectId/atlas/import" params={{ projectId }} search={{ mapId: map.id }} className="rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground">Upload map image</Link>
          <Link to="/p/$projectId/atlas" params={{ projectId }} className="py-2 text-sm text-muted-foreground underline-offset-4 hover:underline">Back to atlas</Link>
          {(role === "owner" || role === "editor") && <button type="button" onClick={() => setAskDelete(true)} className="py-2 text-sm text-destructive underline-offset-4 hover:underline">Delete this map</button>}
        </div>
        <AlertDialog open={askDelete} onOpenChange={setAskDelete}>
          <AlertDialogContent>
            <AlertDialogHeader><AlertDialogTitle>Delete {map.name}?</AlertDialogTitle>
              <AlertDialogDescription>This empty map will be removed. Your lore entries stay. This can't be undone.</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={deleteEmpty} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete map</AlertDialogAction></AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
  return <MapEditor key={map.id} projectId={projectId} map={map} maps={maps} />;
}

const viewKey = (id: string) => `ek-view-${id}`;
function loadView(id: string): View | null { try { const s = sessionStorage.getItem(viewKey(id)); return s ? JSON.parse(s) : null; } catch { return null; } }

function MapEditor({ projectId, map, maps }: { projectId: string; map: MapRow; maps: MapRow[] }) {
  const navigate = useNavigate();
  const { focus, seed, terrain,year:routeYear,placeLore,flat,draw,refreshArt } = Route.useSearch();
  const blank=isBlankWorld(map),continentDrawing=canDrawContinents(map);
  const [stampSession,setStampSession]=useState<{original:MapRow;image:string;camera:CameraCentre|null}|null>(null);
  const [worldMaskOpen,setWorldMaskOpen]=useState<{group:WorldMaskGroup;camera:CameraCentre|null}|null>(null);
  const [showWorldMasks,setShowWorldMasks]=useState(false);
  const [drawOpen,setDrawOpen]=useState<boolean|"paint">(!!draw&&continentDrawing);
  const [drawMinimized,setDrawMinimized]=useState(false);
  const [commitOpen,setCommitOpen]=useState(false);
  const [borderOpen,setBorderOpen]=useState(false);
  function closeDrawing(){
    setDrawMinimized(false);
    setDrawOpen(false);
    if(draw)void navigate({to:"/p/$projectId/atlas/$mapId",params:{projectId,mapId:map.id},search:prev=>({...prev,draw:undefined,flat:true}),replace:true});
  }
  const { data: url, isError: imageError } = useSignedUrl(map.image_path);
  const visual=useMemo(()=>activeVisual(map),[map]),{data:visualUrl}=useSignedUrl(visual?.path);
  const [globeOpen, setGlobeOpen] = useState(() => map.scale === "world" && !focus && !seed && !terrain && !placeLore && !flat && !blank);
  const [parentReviewOpen,setParentReviewOpen]=useState(false);
  const [renderManagerOpen,setRenderManagerOpen]=useState(false);
  const [blueprintOpen,setBlueprintOpen]=useState(false),[showBlueprint,setShowBlueprint]=useState(false),[childOpacity,setChildOpacity]=useState(1);
  const [inheritReviewOpen,setInheritReviewOpen]=useState(false),[inheritChosen,setInheritChosen]=useState<string[]>([]),[inheritBusy,setInheritBusy]=useState(false);
  const [artworkReviewOpen,setArtworkReviewOpen]=useState(!!refreshArt);
  const [zoneTool,setZoneTool]=useState<ZoneDraft|null>(null),[zoneBusy,setZoneBusy]=useState(false),[zoneError,setZoneError]=useState("");
  const resumeTownZone=useRef<ZoneDraft|null>(null);
  const zoneDrag=useRef<{start:Pt;points:Pt[];overflow?:boolean}|null>(null);
  const [areaBrowserOpen,setAreaBrowserOpen]=useState(false),[areaSelection,setAreaSelection]=useState<{id:string;choices:string[];point?:Pt;objects:string[]}|null>(null),[blendChildId,setBlendChildId]=useState<string|null>(null),[areaFocus,setAreaFocus]=useState<{id:string;point:Pt}|null>(null);
  const [displayOpen,setDisplayOpen]=useState(false),[displayTab,setDisplayTab]=useState<"layers"|"personal"|"legend">("layers");
  const [surveyOpen,setSurveyOpen]=useState(false),[surveyTab,setSurveyTab]=useState<SurveyTab>("places"),[setupOpen,setSetupOpen]=useState(false),[habitatOpen,setHabitatOpen]=useState(false),[globePanel,setGlobePanel]=useState<GlobePanel>(null);
  const [globeDisplayHost,setGlobeDisplayHost]=useState<HTMLDivElement|null>(null);
  const { data: savedFeatures = [], isLoading: featsLoading, isError: featsError } = useFeatures(map.id);
  const features = useMemo(() => withRegionBoundaries(savedFeatures), [savedFeatures]);
  const { data: layers = [], isLoading: layersLoading, isError: layersError } = useLayers(projectId);
  const { data: lore = [], isLoading: loreLoading, isError: loreError } = useLoreIndex(projectId);
  const { data: relationships = [] } = useRelationships(projectId);
  const store = useFeatureStore(map.id);
  const api = useRef<ViewportApi>(null);
  const W = map.width ?? 1, H = map.height ?? 1;

  const [tool, setToolRaw] = useState<Tool>("select");
  const [measureMode,setMeasureMode]=useState<MeasureMode>("ruler");
  const [measurePoints,setMeasurePoints]=useState<Pt[]>([]);
  const [measureHover,setMeasureHover]=useState<Pt|null>(null);
  const [fixedGridKm,setFixedGridKm]=useState<number|null>(null);
  useEffect(()=>{if(tool!=="measure"){setMeasurePoints([]);setMeasureHover(null);}},[tool]);
  const [repaintSelection, setRepaintSelection] = useState(false);
  const [regionParentId, setRegionParentId] = useState<string | null>(null);
  const [newLoreType, setNewLoreType] = useState<string | null>(null);
  const [group, setGroup] = useState<Group>(terrain ? "terrain" : "select");
  const [commandsOpen, setCommandsOpen] = useState(!!terrain);
  const [mapFocusMode,setMapFocusMode]=useState(false);
  const [contentNavigation, setContentNavigation] = useState(initialContentNavigation);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const previousContext = useRef<{ group: Group; open: boolean; preset: string | null } | null>(null);
  const setTool = (t: Tool) => { setAreaSelection(null);setRepaintSelection(false); if (t !== "region") setRegionParentId(null); setToolRaw(t); setGroup((g) => (t === "select" && g !== "terrain" ? "select" : groupOfTool(t, g))); };
  const [presetId, setPresetId] = useState<string | null>(null);
  const [mode, setMode] = useState<"view" | "edit">("edit");
  const { data: myRole } = useMyRole(projectId);
  const canReadSecrets = myRole === "owner" || myRole === "editor";
  const [libraryId, setLibraryId] = useState<string | null>(null);
  const [hoverPoint, setHoverPoint] = useState<Pt | null>(null);
  const [townCandidate,setTownCandidate]=useState<Pt|null>(null);
  const [placing, setPlacing] = useState(false);
  const placementBusy = useRef(false);
  const [placedCount, setPlacedCount] = useState(0);
  const permittedLore = useMemo(() => permittedContent(lore, projectId, canReadSecrets), [lore, projectId, canReadSecrets]);
  const libraryEntry = permittedLore.find((e) => e.id === libraryId);
  const libraryPlacing = !!libraryEntry && tool === "marker" && mode === "edit" && canReadSecrets;
  const contentSection = MAP_CONTENT.find((c) => c.id === contentNavigation.category)?.sections.find((s) => s.id === contentNavigation.section);
  useEffect(() => { if (myRole === "viewer") setMode("view"); }, [myRole]);
  const [picker, setPicker] = useState<{ items: Feature[]; at: Pt } | null>(null);
  const [layerId, setLayerId] = useState<string>("");
  const [routeKind, setRouteKind] = useState<string>("road");
  const [lensId, setLensId] = useState<string>(terrain ? "physical" : "all");
  const lens = lensOf(lensId);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Pt[]>([]);
  const [selected, setSelected] = useState<string | null>(focus ?? null);
  const [markerPreview, setMarkerPreview] = useState<Feature | null>(null);
  const [markerBusy, setMarkerBusy] = useState(false);
  const markerSaving = useRef(false);
  const markerDrag = useRef<{ feature: Feature; start: Pt } | null>(null);
  const [newId, setNewId] = useState<string | null>(null);
  const [claim, setClaim] = useState<string[] | null>(null);
  const [newRealm, setNewRealm] = useState("");
  const [reuseRegion, setReuseRegion] = useState(false);
  const [year,setYearRaw]=useState<number|null>(routeYear??null);
  useEffect(()=>setYearRaw(routeYear??null),[routeYear]);
  const chronology=useProjectChronology(projectId);
  const realmIds=useMemo(()=>chronology.data?.realms.map(r=>r.id)??[],[chronology.data]);
  const mapRealm=atlasMapRealm(map,maps,permittedLore,realmIds);
  const mapCal=calendarForRealm(chronology.data?.calendars??[],mapRealm);
  const mapRealmName=chronology.data?.realms.find(r=>r.id===mapRealm)?.name;
  const chronologyReady=!!chronology.data&&(realmIds.length<=1||!!mapRealm);
  const clock=useMemo(()=>referenceClock(realmIds,chronology.data?.anchors??[],year,mapRealm),[realmIds,chronology.data,year,mapRealm]);
  const projectedLore=useMemo(()=>chronologyReady?projectRecordsToClock(permittedLore,clock):permittedLore.filter(e=>e.start_year==null&&e.end_year==null),[permittedLore,clock,chronologyReady]);
  const historicalLore=year===null?permittedLore:projectedLore;
  const historicalRelationships=useMemo(()=>year===null?relationships:chronologyReady?projectRelationshipDates(relationships,permittedLore,clock):relationships.filter(r=>r.valid_from==null&&r.valid_to==null),[relationships,permittedLore,clock,chronologyReady,year]);
  function featureAtDate(f:Parameters<typeof featureYearAllowed>[0],allow=canReadSecrets){
    if(year!==null&&!chronologyReady&&(f.valid_from!=null||f.valid_to!=null))return false;
    return featureYearAllowed(f,historicalLore,year,allow);
  }
  const sameMapRealm=(m:MapRow)=>{const target=atlasMapRealm(m,maps,permittedLore,realmIds);return realmIds.length<=1?!(m.realm_id&&map.realm_id&&m.realm_id!==map.realm_id):!!mapRealm&&target===mapRealm;};
  const destinationYear=(m:MapRow)=>m.id===map.id?year??undefined:chronologyReady?atlasDestinationYear(clock,atlasMapRealm(m,maps,permittedLore,realmIds)):undefined;
  const [yearText,setYearText]=useState("");
  useEffect(()=>setYearText(year===null?"":mapCal?.year_format==="gregorian"?formatYear(year,mapCal):String(year)),[year,mapCal?.year_format]);
  function applyYearText(){
    if(!yearText.trim()){setYear(null);shareYear(null);return;}
    const parsed=parseCalendarYear(yearText,mapCal);
    if(!chronologyReady||parsed===null||atlasYear(parsed)===undefined){toast.error("Choose a map calendar and enter a valid whole local year.");return;}
    setYear(parsed);shareYear(parsed);
  }
  function setYear(value:number|null){if(value!==null&&!chronologyReady)return;const checked=value===null?null:atlasYear(value);if(checked===undefined)return;setYearRaw(checked);}
  function shareYear(value:number|null){void navigate({to:"/p/$projectId/atlas/$mapId",params:{projectId,mapId:map.id},search:prev=>({...prev,year:value??undefined}),replace:true});}
  const {hidden:personalHidden,select:selectPersonalLayers,reveal:revealPersonalLayer}=usePersonalAtlasLayers(map.id);
  const hiddenLayers=useMemo(()=>new Set(personalHidden),[personalHidden]);
  const showChildren=!hiddenLayers.has(ATLAS_CHILD_OVERLAY);
  const [view, setView] = useState<View | null>(null);
  const [childHint, setChildHint] = useState<MapRow | null>(null);
  const [past, setPast] = useState<Op[]>([]); const [future, setFuture] = useState<Op[]>([]);
  const [editGeom, setEditGeom] = useState<Pt[] | null>(null);
  const [editVertex,setEditVertex]=useState<number|null>(null);
  const [showOriginalOutline,setShowOriginalOutline]=useState(false);
  const [shapeSaving,setShapeSaving]=useState(false);
  useEffect(()=>{setEditVertex(null);setShowOriginalOutline(false);},[selected,tool]);
  const [initialView] = useState(() => (focus ? null : loadView(map.id)));
  type DetailDraft={ rect: Rect; entryId: string | null; repaint?: boolean; quick?: {name:string;scale:string};target?:RenderTarget;zoneId?:string;zoneIds?:string[] };
  const [detail, setDetailState] = useState<DetailDraft | null>(null);
  const [detailMinimized,setDetailMinimized]=useState(false);
  function setDetail(next:DetailDraft|null|((prior:DetailDraft|null)=>DetailDraft|null)){
    if(detailMinimized&&next!==null&&typeof next!=="function"){
      toast.info("Review or close the current area render first.");return;
    }
    if(next===null)setDetailMinimized(false);
    setDetailState(next);
  }
  const [animating, setAnimating] = useState(false);
  const placeable = ["continent", "settlement", "landmark", "region", "kingdom", "territory", "biome", "fauna", "flora"];
  const geographicRealms=useMemo(()=>resolveGeographicRealms(lore,relationships),[lore,relationships]);
  const livePlaces=useMemo(()=>map.scale==="world"?liveWorldPlaceReview(lore,relationships,savedFeatures,map.lore_entry_id,mapRealm):null,[map.scale,map.lore_entry_id,mapRealm,lore,relationships,savedFeatures]);
  const eligibleDraftLore=historicalLore.filter(e=>!e.is_secret&&isCanonical(e.properties)&&featureAtDate({lore_entry_id:e.id},false)&&(!mapRealm||!lore.find(x=>x.id===e.id)?.realm_id||lore.find(x=>x.id===e.id)?.realm_id===mapRealm)&&(!(map.scale==="world"&&mapRealm&&isGeographicLore(e.type))||geographicRealms.get(e.id)?.realmId===mapRealm));
  const eligibleDraftIds=new Set(eligibleDraftLore.map(e=>e.id));
  const eligibleDraftFeatures=features.filter(f=>!f.is_secret&&featureAtDate(f,false)&&(!f.lore_entry_id||eligibleDraftIds.has(f.lore_entry_id))&&(!f.layer_id||layers.some(l=>l.id===f.layer_id&&l.visible&&l.category!=="fog")));
  const unplaced = eligibleDraftLore.filter((e) => placeable.includes(e.type) && e.id !== map.lore_entry_id && !features.some((f) => f.lore_entry_id === e.id)&&!livePlaces?.needsHome.some(p=>p.id===e.id)).map((e) => e.id);
  const sugg = usePlaceSuggestions(map, url ?? undefined, eligibleDraftFeatures.map((f) => (f.lore_entry_id ? lore.find((e) => e.id === f.lore_entry_id)?.name : f.label) ?? "").filter(Boolean), unplaced);

  // Reviewable lore drafts: areas carry their name, lore type and biome kind so habitats can match them.
  const draftEntries = eligibleDraftLore.map((e) => ({ id: e.id, name: e.name, type: e.type, properties: ((e.properties as unknown as Property[]) ?? []).map((p) => ({ key: p.key, value: String(p.value ?? "") })) }));
  const draftAreas = eligibleDraftFeatures.filter((f) => f.kind === "area").map((f) => { const e = f.lore_entry_id ? lore.find((x) => x.id === f.lore_entry_id) : undefined; return { id: f.id, geometry: f.geometry as Pt[], lore_entry_id: f.lore_entry_id, layer: layers.find((l) => l.id === f.layer_id)?.category ?? "", text: [f.label, e?.name, e?.type, biomeKindOf((e?.properties as unknown as Property[]) ?? []), biomeFact((e?.properties as unknown as Property[]) ?? [], "analogue")].filter(Boolean).join(" ") }; });
  const placedIds = new Set(features.map((f) => f.lore_entry_id).filter((x): x is string => !!x));
  const grid = useMemo(() => mapGrid(W, H), [W, H]);
  /** Everything the Spark review tools need to know about this map; read fresh on each run. */
  const draftContext = (): MapDraftContext => ({
    areas: draftAreas, entries: draftEntries, placed: placedIds, outline: outlineLand,
    planZones: async () => {
      const path = worldPlanPath(projectId, map.id);
      const plan = await qc.fetchQuery({ queryKey: ["world-plan", path], queryFn: () => loadWorldPlan(path), staleTime: 5 * 60_000 });
      return matchesMapArtwork(plan, map.image_path) ? planBiomeZones(plan) : [];
    },
    anchors: eligibleDraftFeatures.flatMap((f) => { const e = f.lore_entry_id ? lore.find((x) => x.id === f.lore_entry_id) : undefined; const name = e?.name ?? f.label; const cells = refRange(grid, f.geometry);
      return name && cells ? [{ name, type: e?.type ?? (f.kind === "line" ? "route" : f.kind), cells }] : []; }),
  });
  /** Landmasses already linked to a continent can be re-read by Spark when a link looks wrong. */
  const linkedContinents = draftAreas.filter((a) => a.layer === "landmass" && lore.find((e) => e.id === a.lore_entry_id)?.type === "continent").length;
  async function outlineLand() {
    if (blank) throw Error("Use Draw to add an outline to this blank world.");
    if (!url) throw new Error("This map has no image to trace.");
    if(!canReadSecrets||mode!=="edit")throw Error("Only world editors can restore outlines.");
    const have = features.filter(f=>f.kind==="area"&&layers.some(l=>l.id===f.layer_id&&l.category==="landmass")).map(f=>f.geometry);
    const plan=await loadWorldPlan(worldPlanPath(projectId,map.id));
    if(plan&&(!matchesMapArtwork(plan,map.image_path)||plan.elevation.sourceImagePath&&plan.elevation.sourceImagePath!==map.image_path))throw Error("The saved physical plan belongs to older artwork. Review map readiness rather than tracing over it.");
    let shapes:Pt[][];
    if(plan?.landmasses?.length)shapes=missingAcceptedOutlines(plan.landmasses,have);
    else{const {outlineLandmasses}=await import("@/lib/ek/ai/map-gen-client");shapes=newLandOutlines(await outlineLandmasses(await(await fetch(url)).blob()),have);}
    if (!shapes.length) throw new Error(have.length ? "No additional land outlines found." : "No clear land outlines were found on this map.");
    if(!window.confirm((plan?.landmasses?.length?"Restore ":"Trace ")+shapes.length+" missing land outlines? Existing boundaries are not replaced."))throw Error("Outline recovery cancelled.");
    let { data: layer } = await supabase.from("overlay_layers").select("id").eq("project_id", projectId).eq("category", "landmass").eq("locked",false).eq("visible",true).limit(1).maybeSingle();
    if(!layer&&layers.some(l=>l.category==="landmass"))throw Error("Make the existing Landmasses layer visible and unlocked first.");
    if (!layer) ({ data: layer } = await supabase.from("overlay_layers").insert({ project_id: projectId, name: "Landmasses", category: "landmass", color: "#a08c5b" }).select("id").single());
    if (!layer) throw new Error("The Landmasses layer could not be created.");
    const { data: rows, error } = await supabase.from("map_features").insert(shapes.map((g, i) => ({ project_id: projectId, map_id: map.id, layer_id: layer!.id, kind: "area", geometry: g as never, label: null, style: { fill: 0.08 } as never, sort: features.length + i }))).select("id, geometry, lore_entry_id");
    if (error) throw error;
    qc.invalidateQueries({ queryKey: qk.layers(projectId) }); qc.invalidateQueries({ queryKey: qk.features(map.id) });
    toast.success(`Outlined ${rows.length} landmass${rows.length === 1 ? "" : "es"}`);
    return rows.map((r) => ({ id: r.id, geometry: r.geometry as unknown as Pt[], lore_entry_id: r.lore_entry_id, text: "" }));
  }
  // Fresh from the Spark map maker (?seed): divide continents and place existing lore as one reviewable list, then clear the flag so refreshes don't re-run.
  const seeded = useRef(false);
  useEffect(() => {
    if (!seed || seeded.current || !url || featsLoading || loreLoading || layersLoading || loreError || !canReadSecrets) return;
    seeded.current = true;
    navigate({ to: "/p/$projectId/atlas/$mapId", params: { projectId, mapId: map.id }, search: { focus, terrain,year:year??undefined }, replace: true });
    void sugg.seedAll(draftContext());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, url, featsLoading, loreLoading, layersLoading, loreError, canReadSecrets]);
  const spanKm = spanOf(map.id, maps);
  const [mapView, setMapView] = useMapView();
  const reducedMotion = usePrefersReducedMotion();
  const skySpan=spanKm??spanForScale(map.scale),indoors=skySpan<0.4;
  const skyWanted=mapView.sky&&!reducedMotion&&!indoors&&(mapView.clouds||mapView.birds||mapView.weather);
  // Areas mapped as farmland or forest (by lore resources, biome or name) are ground truth for the climate views.
  const fertile = features.filter((f) => {
    const e = f.lore_entry_id ? lore.find((x) => x.id === f.lore_entry_id) : undefined;
    const ps = (e?.properties as unknown as Property[]) ?? [];
    const kind = biomeKindOf(ps).toLowerCase();
    return (f.kind === "area" || f.kind === "marker") && (resourcesOf(ps).some((r) => ["grain", "vineyard", "timber"].includes(r))
      || /forest|rainforest|taiga|grassland|savanna|scrub/.test(kind) || /farm|field|forest|wood|orchard|meadow|pasture|vineyard/i.test(`${e?.name ?? ""} ${f.label ?? ""}`));
  }).map((f) => ({ kind: f.kind as "area" | "marker", geometry: f.geometry }));
  const planningAnchors=features.filter(f=>f.kind==="marker"&&f.geometry[0]&&(!f.is_secret||canReadSecrets)&&(!f.layer_id||layers.some(l=>l.id===f.layer_id&&l.visible))&&featureAtDate(f)).flatMap(f=>{const e=permittedLore.find(e=>e.id===f.lore_entry_id);return e?[{id:f.id,name:e.name,point:f.geometry[0]}]:f.label?[{id:f.id,name:f.label,point:f.geometry[0]}]:[];});
  const planningResources=features.filter(f=>f.geometry.length&&(!f.is_secret||canReadSecrets)&&(!f.layer_id||layers.some(l=>l.id===f.layer_id&&l.visible))&&featureAtDate(f)&&resourcesOf(Array.isArray(permittedLore.find(e=>e.id===f.lore_entry_id)?.properties)?permittedLore.find(e=>e.id===f.lore_entry_id)!.properties as Property[]:[]).length).map(f=>anchorOf(f));
  const layerById = useMemo(() => new Map(layers.map((l) => [l.id, l])), [layers]);
  const fogLayers = layers.filter((l) => l.category === "fog" && l.visible && inLens(lens, l.category));
  const fogOn = fogLayers.length > 0;
  const charted=useMemo(()=>!continentDrawing?[]:features.filter(f=>isDrawn(f)&&!f.is_secret&&(!f.layer_id||(!hiddenLayers.has(f.layer_id)&&layerById.get(f.layer_id)?.visible))),[continentDrawing,features,hiddenLayers,layerById]);
  const drawing = useMemo(() => {
    if (!blank) return undefined;
    if (featsError || layersError || loreError) return "error";
    if (featsLoading || layersLoading || loreLoading) return "pending";
    const visibleLand = charted.filter(f =>
      f.layer_id && layerById.get(f.layer_id)?.category === "landmass" &&
      (year === null || chronologyReady || (f.valid_from == null && f.valid_to == null)) &&
      featureYearAllowed(f, historicalLore, year, false)
    );
    return drawnSurface(map, visibleLand, fogOn);
  }, [blank, featsError, layersError, loreError, featsLoading, layersLoading, loreLoading, charted, layerById, year, chronologyReady, historicalLore, map, fogOn]);
  const heightProbe = useRef<HeightProbe>(null);
  const paintedWater=paintedWaterVisible(mapView,blank,!!visual);
  const uncharted=unchartedVisible(mapView,blank,!!visual)&&!fogOn&&lensId!=="physical";
  const hasFinishedArtwork=!blank||!!visual;
  const showArtworkShading=artworkShadingVisible(mapView,hasFinishedArtwork);
  const placementGuideActive=!!drawOpen||!!worldMaskOpen||!!stampSession||libraryPlacing||tool==="marker"||tool==="area"||tool==="region";
  const showGround = mapView.relief && !fogOn && !globeOpen && lensId !== "physical";
  const elev = useElevation({ map,maps, url, drawing,drawnAreas:charted,placementRelief:showGround,placementWater:!fogOn&&!globeOpen&&lensId!=="physical"&&(paintedWater||!!drawOpen||!!worldMaskOpen),sculptSurface:{api,view,W,H},onEnterSculpt:()=>switchAtlasView("all"),allowSculpt:year===null&&!fogOn, spanKm: spanKm ?? null,planningAllowed:canReadSecrets,planningAnchors,planningResources,onPlanRoute:savePlannedRoute,onPlanSite:savePlannedSite,onPlanFocus:p=>api.current?.focus(p,2), active: lensId === "physical", readForGlobe: globeOpen||borderOpen||setupOpen||skyWanted&&(mapView.clouds||mapView.weather), interactive: group === "terrain" && tool === "select" && !globeOpen, canEdit: mode === "edit" && canReadSecrets, fertile });
  const savedShore=useMemo(()=>savedFeatures.some(f=>!f.is_secret&&(f.style as {atlas_world_mask?:{type?:string}})?.atlas_world_mask?.type==="coastal-sand"),[savedFeatures]);
  const showShore=showArtworkShading&&map.scale==="world"&&savedShore&&mode==="edit"&&canReadSecrets&&year===null&&!fogOn&&!globeOpen&&!worldMaskOpen&&!showWorldMasks&&lensId!=="physical";
  const maskCoastEnabled=map.scale==="world"&&(!!worldMaskOpen||showWorldMasks||showShore);
  const maskPlanPath=worldPlanPath(projectId,map.id),maskWaterPath=hydrologyPath(projectId,map.id);
  const maskPlanRead=useQuery({queryKey:["world-plan",maskPlanPath],queryFn:()=>loadWorldPlan(maskPlanPath),enabled:maskCoastEnabled,staleTime:0});
  const maskWaterRead=useQuery({queryKey:["hydrology",maskWaterPath],queryFn:()=>loadWater(maskWaterPath),enabled:maskCoastEnabled,staleTime:0});
  const maskCoastLoading=maskCoastEnabled&&(maskPlanRead.isPending||maskWaterRead.isPending||featsLoading||layersLoading);
  const maskCoastError=maskPlanRead.isError||maskWaterRead.isError||featsError||layersError;
  const maskCoast=useMemo(()=>{
   if(!maskCoastEnabled||maskCoastLoading||maskCoastError)return null;
   const p=maskPlanRead.data,w=maskWaterRead.data,plan=matchesMapArtwork(p,map.image_path)&&(!p?.elevation.sourceImagePath||p.elevation.sourceImagePath===map.image_path)?p:null;
   return worldMaskCoast(map,savedFeatures,layers,plan,matchesMapArtwork(w,map.image_path)?w:plan);
  },[maskCoastEnabled,maskCoastLoading,maskCoastError,map,savedFeatures,layers,maskPlanRead.data,maskWaterRead.data]);
  const sculpting=!!elev.sculptor;
  const globeTerrain = useMemo(() => ({
    elevation: elev.model ?? null,
    geography: elev.geography,
    seasonalClimate: elev.seasonalClimate,
    climateFeedback: elev.climateFeedback,
    latitudes: { version: 1 as const, north: elev.lat.north, south: elev.lat.south, wind: elev.lat.wind },
    spanKm: spanKm ?? spanForScale(map.scale),
    weatherSeed:seedOf(map.id),
  }), [elev.model,elev.geography,elev.seasonalClimate,elev.climateFeedback, elev.lat.north, elev.lat.south, elev.lat.wind, spanKm, map.scale,map.id]);
  const chain = mapChain(maps, map.id);
  const parent = chain.length > 1 ? chain[chain.length - 2] : null;
  const showInherited=!hiddenLayers.has(ATLAS_PARENT_OVERLAY);
  const setShowInherited=(show:boolean)=>selectPersonalLayers([ATLAS_PARENT_OVERLAY],show?[ATLAS_PARENT_OVERLAY]:[]);
  const { data: parentFeats = [] } = useQuery({ queryKey: qk.features(parent?.id ?? "none"), enabled: !!parent,
    queryFn: async () => { const { data, error } = await supabase.from("map_features").select("*").eq("map_id", parent!.id); if (error) throw error; return data as unknown as Feature[]; } });
  const tf = transformOf(map);
  // Personal viewing options are declared before terrain loading so the live sky can read saved physical layers.
  const rootMap = chain[0] ?? map;
  const rootGrid = useMemo(() => mapGrid(rootMap.width, rootMap.height), [rootMap.width, rootMap.height]);
  /** Child→parent transforms from this map up to the top map; empty on a top-level map. */
  const liftChain = chain.slice(1).reverse().map(transformOf);
  const worldRefOf = (pts: Pt[]) => {
    if (!parent) return null;
    const lifted = pts.map((p) => liftPoint(p, liftChain));
    return lifted.every((p): p is Pt => !!p) ? refRange(rootGrid, lifted) : null;
  };
  /** "D4", or on a zoomed-in map "B2 · Ashenreach D4": the local square and the square on the top map. */
  const gridRefOf = (pts: Pt[]) => { const here = refRange(grid, pts); const world = here ? worldRefOf(pts) : null; return here ? `${here}${world ? ` · ${rootMap.name} ${world}` : ""}` : null; };
  const parentGridLines = useMemo(() => (mapView.grid && mapView.parentGrid && parent && tf ? parentGridOnChild(mapGrid(parent.width, parent.height), tf) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mapView.grid, mapView.parentGrid, parent?.id, parent?.width, parent?.height, map.transform]);
  const coverage = coverageOf(map);
  const coverageRef = parent && coverage ? refRange(mapGrid(parent.width, parent.height), coverage) : null;
  const [gridCell, setGridCell] = useState<string | null>(null);
  const readCell = (p: Pt | null) => { const next = p && cellRef(grid, p) ? gridRefOf([p]) : null; setGridCell((cur) => (cur === next ? cur : next)); };
  const placedLore = new Set(features.map((f) => f.lore_entry_id).filter(Boolean));
  const inherited = useMemo(() => {
    if(!tf || !validMapTransform(tf) || !parent || !sameMapRealm(parent)) return [];
    const stampProjection = { width: parent.width, height: parent.height, matrix: invertAffine(tf)! };
    return projectIntoChild(tf, parentFeats.filter((f) => featureAtDate(f) && !(f.lore_entry_id && placedLore.has(f.lore_entry_id)) && f.kind !== "label"
      && !(f.layer_id && (layerById.get(f.layer_id)?.category === "fog" || !layerById.get(f.layer_id)?.visible))))
      .map(f => ({ ...f, stampProjection }));
  },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [parentFeats, features, map.transform, year, layers,historicalLore,canReadSecrets,chronologyReady,mapRealm,chronology.data,parent]);
  const inheritanceReview=useMemo(()=>parent&&inheritReviewOpen?reviewInheritedFeatures(parent,map,parentFeats.filter(f=>featureAtDate(f,false)),features,lore,layers):{error:null,items:[]},[parent,map,parentFeats,features,lore,layers,inheritReviewOpen,year]);
  async function adoptInherited(){
    if(!parent||!inheritChosen.length||inheritBusy||!canReadSecrets||mode!=="edit"||map.calibration_status!=="calibrated")return;
    setInheritBusy(true);
    try{
      const fresh=await supabase.from("maps").select("*").eq("project_id",projectId).in("id",[parent.id,map.id]);
      if(fresh.error||!fresh.data?.some(m=>m.id===map.id&&m.updated_at===map.updated_at)||!fresh.data?.some(m=>m.id===parent.id&&m.updated_at===parent.updated_at))throw Error("Map calibration changed. Reopen this review.");
      const [pf,cf,ls]=await Promise.all([supabase.from("map_features").select("*").eq("project_id",projectId).eq("map_id",parent.id).limit(1001),supabase.from("map_features").select("*").eq("project_id",projectId).eq("map_id",map.id).limit(1001),supabase.from("overlay_layers").select("*").eq("project_id",projectId).limit(1001)]);
      if(pf.error||cf.error||ls.error||!pf.data||!cf.data||!ls.data||[pf.data,cf.data,ls.data].some(rows=>rows.length>=1000))throw Error("Complete parent, child and layer records must be available before copying.");
      const freshReview=reviewInheritedFeatures(parent,map,(pf.data as unknown as Feature[]).filter(f=>featureAtDate(f,false)),cf.data as unknown as Feature[],lore,ls.data);
      const chosen=freshReview.items.filter(i=>inheritChosen.includes(i.key)&&i.status==="ready");
      const signature=(rows:typeof freshReview.items)=>JSON.stringify(rows.filter(i=>inheritChosen.includes(i.key)).sort((a,b)=>a.key.localeCompare(b.key)).map(i=>[i.key,i.source.updated_at,i.source.style,i.status,i.geometry]));
      if(freshReview.error||chosen.length!==inheritChosen.length||signature(freshReview.items)!==signature(inheritanceReview.items))throw Error("A feature or layer changed. Reopen the review.");
      const now=new Date().toISOString();
      const rows=chosen.map((item,i)=>copyInheritedFeature(item,map.id,crypto.randomUUID(),now,Math.max(-1,...(cf.data??[]).map(f=>f.sort))+1+i));
      const saved=await supabase.from("map_features").insert(rows.map(f=>({...f,geometry:f.geometry as never,style:f.style as never}))).select("id");
      if(saved.error||saved.data?.length!==rows.length)throw Error(saved.error?.message??"Copy not confirmed. Refresh before retrying.");
      await qc.invalidateQueries({predicate:q=>["features","entryFeatures","childFeatures","enclosingAreas","ingredient-placements","atlas-shared-context"].includes(String(q.queryKey[0]))});
      setInheritReviewOpen(false);setInheritChosen([]);toast.success(rows.length+" reviewed placements copied. Parent records remain unchanged.");
    }catch(e){toast.error((e as Error).message);}finally{setInheritBusy(false);}
  }
  const kids = childrenOf(maps, map.id).filter((c) => sameMapRealm(c)&&coverageOf(c)&&(!c.lore_entry_id||featureAtDate({lore_entry_id:c.lore_entry_id})));
  const projectedFrames=useMemo(()=>descendantFrames(map,maps.filter(c=>sameMapRealm(c)&&(!c.lore_entry_id||featureAtDate({lore_entry_id:c.lore_entry_id},false)))),[map,maps,mapRealm,realmIds,permittedLore,historicalLore,year,chronologyReady]);
  const kidIds=projectedFrames.map(c=>c.map.id).sort().join(",");
  const {data:kidFeats=[]}=useQuery({queryKey:["childFeatures",map.id,kidIds],enabled:showChildren&&projectedFrames.length>0,
    queryFn:async()=>{const rows:Feature[]=[]; // page each map separately through the canonical RLS query
      for(let i=0;i<projectedFrames.length;i+=5){const batch=await Promise.all(projectedFrames.slice(i,i+5).map(frame=>qc.fetchQuery({...featuresQuery(frame.map.id),staleTime:0})));for(const items of batch)rows.push(...items);}
      return rows;
    }});
  const fromChildren=useMemo(()=>{
    const used=new Set(placedLore);
    const sources=new Set(features.map(f=>f.id));
    return projectedFrames.flatMap(({map:c,transform:m})=>{
      const stampProjection={width:c.width,height:c.height,matrix:m};
      const projected=projectIntoParent(m,kidFeats.filter(f=>featureAtDate(f)&&f.map_id===c.id&&!(f.lore_entry_id&&used.has(f.lore_entry_id))&&!sources.has(String(f.style?.inherited_from??""))&&
       !(f.layer_id&&(layerById.get(f.layer_id)?.category==="fog"||!layerById.get(f.layer_id)?.visible))));
      for(const f of projected){if(f.lore_entry_id)used.add(f.lore_entry_id);sources.add(f.id);}
      return projected.map(f=>({...f,stampProjection}));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[kidFeats,kidIds,maps,features,year,layers,historicalLore,canReadSecrets,chronologyReady,mapRealm,chronology.data]);
  useEffect(() => { if (!layerId && layers.length) setLayerId((layers.find((l) => l.category === "settlements") ?? layers[0]).id); }, [layers, layerId]);

  const isFog = (f: Feature) => layerById.get(f.layer_id ?? "")?.category === "fog";
  const reveals = features.filter((f) => f.kind === "area" && isFog(f) && fogLayers.some((l) => l.id === f.layer_id) && featureAtDate(f)).map((f) => f.geometry);
  const visibleBeforePersonal = features.filter((f) => {
    if(!featureAtDate(f))return false;
    const l = f.layer_id ? layerById.get(f.layer_id) : undefined;
    if (l && (!l.visible || !inLens(lens, l.category))) return false;

    // View mode with fog: readers only see what has been revealed, and never the reveal shapes themselves.
    if (fogOn && mode === "view") return !isFog(f) && f.geometry.length>0 && isRevealed(f.kind === "area" ? centroid(f.geometry) : f.geometry[0], reveals);
    return true;
  });
  const personallyVisible=(f:Feature)=>personalLayerVisible(f.layer_id?layerById.get(f.layer_id):undefined,hiddenLayers);
  const mapPaint=(showShore||showWorldMasks)&&maskCoast?worldMasks(savedFeatures.filter(f=>!f.is_secret&&personallyVisible(f)&&featureAtDate(f,false)),layers,W,H).filter(m=>!m.loreId||eligibleDraftIds.has(m.loreId)):[];
  const visible=visibleBeforePersonal.filter(personallyVisible).filter(f=>!isWorldMaskFeature(f)&&(map.scale!=="world"||!stampInfo(f.style?.icon)));
  const editable = visible.filter((f) => { const l = f.layer_id ? layerById.get(f.layer_id) : undefined; return !l?.locked; });
  // Read accepted geography, never image colours or draft relief. A
  // small deterministic atmospheric model is shared with the globe.
  const skyAtmosphere=useMemo<Atmosphere|null>(()=>{
    if(!skyWanted||globeOpen||!(mapView.clouds||mapView.weather)||elev.terrainLoading||elev.terrainReadError||elev.staleTerrain||!globeTerrain.geography?.landmasses?.length||!globeTerrain.elevation)return null;
    try{
      const w=Math.max(2,Math.round(192*Math.min(1,W/H))),h=Math.max(2,Math.round(192*Math.min(1,H/W)));
      const wrap=map.scale==="world"&&Math.abs(W/H-2)<.02;
      return buildAtmosphere(plannedLandMask(globeTerrain.geography,w,h),w,h,globeTerrain,wrap);
    }catch{return null;}
  },[skyWanted,globeOpen,mapView.clouds,mapView.weather,elev.terrainLoading,elev.terrainReadError,elev.staleTerrain,globeTerrain,W,H,map.scale]);
  const latitudes = useMapLatitudes(map, skyWanted);
  const skyAreas = skyWanted && mapView.weather ? visibleBeforePersonal.filter((f) => f.kind === "area" && !isFog(f)).map((f) => {
    const e = f.lore_entry_id ? lore.find((x) => x.id === f.lore_entry_id) : undefined; const ps = (e?.properties as unknown as Property[]) ?? [];
    return { id: f.id, geometry: f.geometry, stamp: f.updated_at, facts: e ? { kind: biomeKindOf(ps), climate: biomeFact(ps, "climate"), hazards: biomeFact(ps, "hazard"), analogue: biomeFact(ps, "analogue"), ...(e.type === "biome" ? { name: e.name } : {}) } : null };
  }) : [];
  const skyKey = JSON.stringify(skyAreas.map((a) => [a.id, a.stamp, a.facts]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const weatherRegions = useMemo(() => skyRegions(skyAreas, skyAtmosphere?null:latitudes).filter(r=>!skyAtmosphere||r.kind!=="rain"&&r.kind!=="snow"), [skyKey, latitudes?.north, latitudes?.south,skyAtmosphere]);
  const skySeed = useMemo(() => seedOf(map.id), [map.id]);
  const lensLayers = layers.filter((l) => inLens(lens, l.category));
  const activeLayer = layerById.get(layerId);
  // Drawing or moving onto a personally hidden layer should never produce
  // an invisible edit. Only the local filter is changed.
  useEffect(()=>{if(mode==="edit"&&(isDraw(tool)||tool==="region")&&layerId&&hiddenLayers.has(layerId))revealPersonalLayer(layerId);},[mode,tool,layerId,hiddenLayers,revealPersonalLayer]);
  const activeArch = archetype(activeLayer?.category);
  /** Choosing a layer re-tools the toolbar: keep the tool if the layer allows it, else pick its first tool. */
  function chooseLayer(id: string) {
    setLayerId(id); const a = archetype(layerById.get(id)?.category);
    if (isDraw(tool) && !a.tools.includes(tool)) { setTool(a.tools[0] ?? "select"); setDraft([]); }
  }
  const resourcesFor = (f: Feature): string[] => {
    if (lensId !== "economy" || f.kind !== "marker" || !f.lore_entry_id) return [];
    return resourcesOf((lore.find((e) => e.id === f.lore_entry_id)?.properties as unknown as Property[]) ?? []);
  };
  const selectedF = visible.find((f) => f.id === selected) ?? null;
  const pinEntry=selectedF?.kind==="marker"&&selectedF.lore_entry_id?permittedLore.find(e=>e.id===selectedF.lore_entry_id):null;
  const regionParent = features.find((f) => f.id === regionParentId && f.kind === "area") ?? null;
  const markerEditable = !!selectedF && canEditMarker(selectedF, layers, canReadSecrets && mode === "edit");
  const inspectorVisible = !globeOpen && !!selectedF && tool === "select" && !picker && !inspectorCollapsed;
  useEffect(() => { setInspectorCollapsed(features.find(f => f.id === selected)?.kind === "marker" && newId !== selected); if (!selected || markerDrag.current?.feature.id !== selected) cancelMarkerEdit(); }, [selected]);
  const nameOf = (f: Feature) => (f.lore_entry_id ? lore.find((e) => e.id === f.lore_entry_id)?.name : null) ?? f.label ?? stampInfo(f.style?.icon)?.label ?? "";

  const yearsAll = [...features.filter(f=>featureYearAllowed(f,permittedLore,null,canReadSecrets)).flatMap(f=>[f.valid_from,f.valid_to]),...projectedLore.filter(e=>features.some(f=>f.lore_entry_id===e.id&&featureYearAllowed(f,permittedLore,null,canReadSecrets))).flatMap(e=>[e.start_year,e.end_year]),year].filter((y): y is number => typeof y==="number"&&Number.isFinite(y));
  const minY = yearsAll.length ? Math.max(-1000000000,Math.min(1000000000,Math.floor(Math.min(...yearsAll))-10)) : 0, maxY = yearsAll.length ? Math.max(-1000000000,Math.min(1000000000,Math.ceil(Math.max(...yearsAll))+10)) : 1000;

  const applyOp = useCallback(async (op: Op) => {
    if (op.t === "create" && op.f.kind === "marker" && op.f.lore_entry_id) {
      const loreId = op.f.lore_entry_id;
      const entry = permittedLore.find((e) => e.id === loreId);
      if (entry) op = { ...op, f: { ...op.f, ...markerLink(op.f, entry, layers) } };
    }
    await store.apply(op);
    if(op.t==="create")revealPersonalLayer(op.f.layer_id??ATLAS_UNLAYERED_OVERLAY);
    if(op.t==="update"&&"layer_id" in op.after)revealPersonalLayer(op.after.layer_id??ATLAS_UNLAYERED_OVERLAY);
    setPast((p) => [...p.slice(-49), op]); setFuture([]);
  }, [store, permittedLore, layers,revealPersonalLayer]);
  /** Keep "Found in" current: the nearest enclosing place becomes a located_within link on the lore. */
  async function syncFoundIn(f: Feature) {
    if (!f.lore_entry_id || f.kind === "label") return;
    const entry = lore.find((e) => e.id === f.lore_entry_id)
      ?? (await supabase.from("lore_entries").select("id, name, type").eq("id", f.lore_entry_id).maybeSingle()).data;
    if (!entry) return;
    if(year!==null||f.valid_from!=null||f.valid_to!=null||f.is_secret||!f.geometry.length)return; // Historical placements must not rewrite present-day undated relationships.
    const pt = anchorOf(f);
    let chain = enclosingEntries(pt, features.filter((x) => x.id !== f.id&&!x.is_secret&&x.valid_from==null&&x.valid_to==null&&featureAtDate(x,false)&&(!x.layer_id||layerById.get(x.layer_id)?.category!=="fog"&&layerById.get(x.layer_id)?.visible)), f.lore_entry_id);
    if (tf) chain = [...chain, ...enclosingEntries(projectIntoParent(tf, [{ kind: "marker", geometry: [pt] }], 0)[0]?.parentPt ?? pt, parentFeats.filter(x=>!x.is_secret&&x.valid_from==null&&x.valid_to==null), f.lore_entry_id)];
    if (map.lore_entry_id && map.lore_entry_id !== f.lore_entry_id) chain.push(map.lore_entry_id);
    const nearest = chain.find(id=>permittedLore.some(e=>e.id===id&&!e.is_secret&&isCanonical(e.properties)&&featureAtDate({lore_entry_id:id},false))) ?? null;
    const { add, remove } = foundInChanges(entry.id, nearest, relationships, MULTI_PLACE_TYPES.includes(entry.type));
    if (!add && !remove.length) return;
    if(!MULTI_PLACE_TYPES.includes(entry.type)&&relationships.some(r=>r.rel_type==="located_within"&&r.source_id===entry.id&&r.notes!==AUTO_FOUND_NOTE&&r.target_id!==nearest)){toast.info("Placement saved. Existing authored location differs; review the lore relationship.");return;}
    const removed = relationships.filter((r) => remove.includes(r.id));
    if(remove.length){toast.info("Mapped location differs from the previous automatic location link. Review Connections on the lore entry.");return;}
    let addedId: string | null = null;
    if (add) {
      const { data, error } = await supabase.from("entity_relationships").insert({ project_id: projectId, source_id: entry.id, target_id: add, rel_type: "located_within", notes: AUTO_FOUND_NOTE }).select("id").single();
      if (error) { toast.error(error.message); return; } addedId = data.id;
    }
    await qc.invalidateQueries({ queryKey: qk.rels(projectId) });
    const where = add ? lore.find((e) => e.id === add)?.name : null;
    if (where) toast.success(`${entry.name} placed in ${where} — lore updated`, { action: { label: "Undo", onClick: async () => {
      if (addedId) await supabase.from("entity_relationships").delete().eq("id", addedId);
      if (removed.length) await supabase.from("entity_relationships").insert(removed.map(({ project_id, source_id, target_id, rel_type, notes, valid_from, valid_to }) => ({ project_id, source_id, target_id, rel_type, notes, valid_from, valid_to })));
      await qc.invalidateQueries({ queryKey: qk.rels(projectId) });
    } } });
  }
  const run = async (op: Op) => {
    if (!canReadSecrets || mode !== 'edit' || markerSaving.current) throw new Error('Editing is unavailable right now.');
    if(op.t!=="create"&&features.some(f=>f.id===(op.t==="update"?op.id:op.f.id)&&isDrawn(f)))throw Error("Use Draw to edit a charted continent.");
    const source = op.t === 'update' ? features.find(f => f.id === op.id) : op.f;
    if (source?.layer_id && layerById.get(source.layer_id)?.locked) throw new Error('This layer is locked.');
    if (op.t === 'update' && op.after.layer_id && (layerById.get(op.after.layer_id)?.locked || !layerById.get(op.after.layer_id)?.visible)) throw new Error('Choose a visible, unlocked layer.');
    await applyOp(op);
    let after: Feature | null = null;
    if (op.t === "create") after = op.f;
    else if (op.t === "update" && ("geometry" in op.after || "lore_entry_id" in op.after)) { const cur = features.find((x) => x.id === op.id); after = cur ? ({ ...cur, ...op.after } as Feature) : null; }
    if (after) await syncFoundIn(after).catch(()=>toast.info("Placement saved; location relationship could not be reconciled."));
  };
  function historyAllowed(op: Op) {
    if (!canReadSecrets || mode !== 'edit' || markerSaving.current || markerPreview) return false;
    const f = op.t === 'update' ? features.find(f => f.id === op.id) : op.f;
    if (f?.layer_id && layerById.get(f.layer_id)?.locked) { toast.error('Unlock the layer before changing its history.'); return false; }
    if (op.t === 'update' && op.after.layer_id && layerById.get(op.after.layer_id)?.locked) { toast.error('The destination layer is locked.'); return false; }
    return true;
  }
  async function undo() { const op = past[past.length - 1]; if (!op || !historyAllowed(store.invert(op))) return; markerSaving.current = true; setMarkerBusy(true); try { await store.apply(store.invert(op)); setPast(past.slice(0, -1)); setFuture([op, ...future]); } catch (e) { toast.error((e as Error).message); } finally { markerSaving.current = false; setMarkerBusy(false); } }
  async function redo() { const op = future[0]; if (!op || !historyAllowed(op)) return; markerSaving.current = true; setMarkerBusy(true); try { await store.apply(op); setFuture(future.slice(1)); setPast([...past, op]); } catch (e) { toast.error((e as Error).message); } finally { markerSaving.current = false; setMarkerBusy(false); } }

  function cancelMarkerEdit() { markerDrag.current = null; setMarkerPreview(null); }
  async function saveMarker(op: Op, target = selectedF) {
    if (!target || !canEditMarker(target, layers, canReadSecrets && mode === "edit") || markerSaving.current) return;
    if (op.t === "update" && op.after.layer_id && !markerLayers(layers, lens).some(l => l.id === op.after.layer_id)) return;
    markerSaving.current = true; setMarkerBusy(true);
    try {
      // Feature-only history: automatic lore location reconciliation is deliberately deferred.
      await applyOp(op);
      if (op.t === "create") setSelected(op.f.id);
      if (op.t === "delete") setSelected(null);
    } catch (e) { toast.error(`Marker was not saved: ${(e as Error).message}`); }
    finally { markerSaving.current = false; setMarkerBusy(false); cancelMarkerEdit(); }
  }
  function savePosition(feature: Feature, point: Pt) {
    const current = visible.find(f => f.id === feature.id);
    if (!current || current.updated_at !== feature.updated_at || !canEditMarker(current, layers, canReadSecrets && mode === "edit")) {
      cancelMarkerEdit();
      toast.info("The marker changed or is locked. Move it again.");
      return;
    }
    const { inherited_from, ...localStyle } = current.style??{};
    void saveMarker({ t: "update", id: current.id, before: { geometry: current.geometry, ...(inherited_from?{style:current.style}:{}) },
      after: { geometry: [point], ...(inherited_from?{style:localStyle}:{}) } }, current);
  }
  function startMarkerDrag(p: Pt, held: boolean) {
    if (globeOpen || workspaceBlocked || picker || elev.editActive || markerSaving.current || tool !== "select") return false;
    const hits = hitTestAll(visible, p, W, H, api.current?.getView().k ?? 1);
    const feature = held ? hits.find(f => f.kind === "marker") : hits.find(f => f.id === selected && !inspectorVisible);
    if (!feature || !canEditMarker(feature, layers, canReadSecrets && mode === "edit")) return false;
    markerDrag.current = { feature, start: p };
    if (held) {
      setNewId(null);
      setSelected(feature.id);
      setInspectorCollapsed(true);
      setCommandsOpen(false);
      setMarkerPreview(feature);
    }
    return true;
  }
  function moveMarker(p: Pt) {
    const d = markerDrag.current; if (!d) return;
    setMarkerPreview({ ...d.feature, geometry: [movedMarker(d.feature.geometry[0], d.start, p)] });
  }
  function endMarkerDrag(p: Pt) {
    const d = markerDrag.current; if (!d) return;
    markerDrag.current = null;
    savePosition(d.feature, movedMarker(d.feature.geometry[0], d.start, p));
  }
  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (!globeOpen && e.key === "Escape") cancelMarkerEdit(); };
    window.addEventListener("keydown", escape); return () => window.removeEventListener("keydown", escape);
  }, [globeOpen]);

  // focus on a feature from search / "Locate on map"
  const focused = useRef(false);
  useEffect(() => {
    if (focused.current || !focus || !features.length) return;
    const f = features.find((x) => x.id === focus); if (!f) return;
    focused.current = true; setTimeout(() => api.current?.focus(centroid(f.geometry), f.kind === "area" ? 2 : 3), 50);
  }, [focus, features]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if(e.key==="Escape"&&zoneTool&&!e.defaultPrevented&&!(e.target as HTMLElement)?.closest('input,textarea,[contenteditable],[role="dialog"]')){closeZone();return;}
      if(e.key==="Escape"&&areaSelection&&!e.defaultPrevented&&!(e.target as HTMLElement)?.closest('input,textarea,[contenteditable],[role="dialog"]')){setAreaSelection(null);return;}
      if (globeOpen || sculpting || e.defaultPrevented || (e.target as HTMLElement)?.closest('input,textarea,[contenteditable],[role="dialog"]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if (e.key === "Escape") { resumeTownZone.current=null;setLibraryId(null); setHoverPoint(null); setDraft([]); setEditGeom(null); setTool("select"); setCommandsOpen(false); setSelected(null); setPicker(null); }
      if (e.key === "Enter" && draft.length) finishDraft();
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  });

  const navigatingZoom = useRef(false);
  function onViewChange(v: View) {
    heightProbe.current?.read(null,true);
    setView(v);
    if (navigatingZoom.current) return;
    setChildHint(null);
    try { sessionStorage.setItem(viewKey(map.id), JSON.stringify(v)); } catch { /* ignore */ }
  }

  async function deleteMap() {
    try {
      const { data: assets } = await supabase.from("map_assets").select("storage_path").eq("map_id", map.id);
      const { error } = await supabase.from("maps").delete().eq("id", map.id);
      if (error) throw error;
      const paths = [...(assets ?? []).map((a) => a.storage_path).filter(Boolean),blueprintPath(map)];
      if (paths.length) await supabase.storage.from("project-files").remove(paths);
      await qc.invalidateQueries({ queryKey: qk.maps(projectId) });
      toast.success(`${map.name} deleted`);
      navigate(parent ? { to: "/p/$projectId/atlas/$mapId", params: { projectId, mapId: parent.id }, search: { focus: undefined,year:destinationYear(parent) } } : { to: "/p/$projectId/atlas", params: { projectId } });
    } catch (e) { toast.error((e as Error).message); }
  }

  async function traceSelected(f: Feature) {
    if (!url) throw new Error("Map image not loaded yet.");
    const t = routeType(f.style.route);
    const r = await traceRoute({ data: { mapId: map.id, imageDataUrl: await downscale(url, 1024), points: f.geometry, routeHint: t ? `${t.label} — ${t.hint}` : "a road", water: !!t?.water } });
    if (!r.ok) { toast.error(r.error); return; }
    await run({ t: "update", id: f.id, before: { geometry: f.geometry }, after: { geometry: r.points } });
    toast.success("Route traced — undo if you prefer your line");
  }

  /** Roads belong on a routes layer (with route styles), not on borders. */
  const roadLayer = () => layers.find((l) => !l.locked && l.category === "infrastructure")?.id ?? layers.find((l) => !l.locked && archetype(l.category).routes)?.id ?? layerForTool(layers, "line", layerId, lens);
  const currentAtlasView=atlasViewFor(lensId,elev.view);
  function switchAtlasView(next:AtlasView){
    if(zoneTool||zoneBusy){toast.info("Save or close the instruction zone before switching views.");return;}
    if(next==="planning"&&!canReadSecrets){toast.info("Geography Planning is available to world editors.");return;}
    if(markerSaving.current||placing||markerPreview){toast.info("Finish the current marker edit first.");return;}
    if(draft.length||editGeom){toast.info("Finish or cancel the current shape before switching views.");return;}
    if((elev.drafts.elevation||elev.drafts.water)&&next!==currentAtlasView){toast.info("Save or discard the physical layer draft before switching views.");return;}
    if(libraryPlacing){toast.info("Finish or cancel marker placement first.");return;}
    if(claim||detail||sugg.drafts.length||sugg.busy){toast.info("Finish or close the current map review first.");return;}
    const target=atlasViewTarget(next);
    setGlobeOpen(false);setGlobePanel(null);setDisplayOpen(false);setAreaSelection(null);setAreaFocus(null);
    setLensId(target.lens);
    if(target.terrain)elev.setView(target.terrain);
    setGroup(target.group);setCommandsOpen(target.open);
    setToolRaw("select");setRegionParentId(null);setNewLoreType(null);setSelected(null);setNewId(null);setPicker(null);setChildHint(null);setInspectorCollapsed(false);setPresetId(null);setLibraryId(null);setHoverPoint(null);previousContext.current=null;
  }
  function chooseGroup(g: Group) {
    setAreaSelection(null);
    if (workspaceFor(g) === workspaceFor(group) && !inspectorVisible) { setCommandsOpen(!commandsOpen);if(globeOpen)setGlobePanel(null); return; }
    if (taskBlocked||libraryPlacing||elev.drafts.elevation||elev.drafts.water||zoneTool||zoneBusy) { toast.info("Finish or cancel the current edit before changing tools."); return; }
    setGlobePanel(null);
    if(globeOpen&&g!=="select"&&g!=="terrain"){setGlobeOpen(false);setLensId("all");}
    if(!globeOpen&&g!=="terrain"&&lensId==="physical")setLensId("all");
    setCommandsOpen(true); setSelected(null); setPicker(null); setInspectorCollapsed(false); previousContext.current = null;
    setGroup(g); setDraft([]); setEditGeom(null); setPresetId(null); setLibraryId(null); setHoverPoint(null);
    if (g === "terrain") { setToolRaw("select"); if(!globeOpen)setLensId("physical"); return; }
    if (g === "route") { setToolRaw("select"); setLayerId(roadLayer()); return; }
    if (g === "territory") { setToolRaw("select"); setLayerId(layerForTool(layers, "area", layerId, lens)); return; }
    if (g === "place") { setToolRaw("select"); return; }
    setToolRaw("select");
  }
  const taskBlocked=!!(shapeSaving||draft.length||editGeom||markerSaving.current||placing||markerPreview||claim||detail&&!detailMinimized||sugg.drafts.length||sugg.busy);
  const workspaceBlocked=taskBlocked||libraryPlacing||elev.drafts.elevation||elev.drafts.water||inheritBusy||!!zoneTool||zoneBusy;
  function toggleGlobe(){
    if(workspaceBlocked){toast.info("Save or cancel the current edit before changing map display.");return;}
    if(globeOpen){switchAtlasView("all");return;}
    setAreaSelection(null);setLensId("all");setToolRaw("select");setGroup("select");setCommandsOpen(false);setGlobePanel(null);setSelected(null);setNewId(null);setPicker(null);setInspectorCollapsed(false);setGlobeOpen(true);
  }
  function chooseGlobePanel(panel:GlobePanel){setAreaSelection(null);setGlobePanel(panel);setCommandsOpen(false);setDisplayOpen(false);}
  function showSurfaceSettings(){setDisplayTab("personal");setDisplayOpen(true);setCommandsOpen(false);}
  const surveyReady=!layersLoading&&!layersError&&!featsLoading&&!loreLoading&&!loreError;
  function openAtlasTask(action:AtlasTaskAction){
    if(workspaceBlocked){toast.info("Finish or cancel the current map edit or review first.");return;}
    if(action.kind==="habitat"){if(!canReadSecrets||mode!=="edit"||!surveyReady)return;setGlobeOpen(false);setGlobePanel(null);setCommandsOpen(false);setHabitatOpen(true);return;}
    if(action.kind==="view"){setSetupOpen(false);switchAtlasView(action.view);return;}
    if(action.kind==="setup"){setCommandsOpen(false);setSetupOpen(true);return;}
    if(action.kind==="globe"){setSetupOpen(false);if(map.scale==="world"&&!globeOpen)toggleGlobe();return;}
    if(action.kind==="survey"){if(!surveyReady){toast.info("Map and lore data must finish loading first.");return;}setSetupOpen(false);setCommandsOpen(false);setGlobePanel(null);setSurveyTab(action.tab);setSurveyOpen(true);return;}
    if(action.group!=="select"&&(!canReadSecrets||mode!=="edit")){toast.info("Switch to edit mode to use this tool.");return;}
    if(!groupAvailable(action.group)){toast.info("Add or unlock a suitable drawing layer first.");return;}
    setSetupOpen(false);setGlobeOpen(false);setGlobePanel(null);
    if(group===action.group&&!inspectorVisible){setToolRaw("select");setCommandsOpen(true);return;}
    chooseGroup(action.group);
  }
  const anyLayerAllows = (t: DrawTool) => layers.some((l) => !l.locked && archetype(l.category).tools.includes(t));
  const groupAvailable = (g: Group) => g === "place" ? anyLayerAllows("marker") : g === "territory" ? anyLayerAllows("area") : g === "route" ? anyLayerAllows("line") : true;
  /** Smart toolbar: only the tools the active layer and current selection can use. */
  const selLayerCat = selectedF?.layer_id ? layerById.get(selectedF.layer_id)?.category : undefined;
  const showTool = (k: Tool) => {
    if (mode !== "edit") return k === "select";
    if (isDraw(k)) return activeArch.tools.includes(k);
    if (k === "edit") return activeArch.tools.includes("area") || activeArch.tools.includes("line") || (!!selectedF && selectedF.kind !== "marker" && selectedF.kind !== "label");
    if (k === "slice") return canSlice(activeArch.category, "area") || (!!selectedF && canSlice(selLayerCat, selectedF.kind));
    if (k === "ai" || k === "detail") return activeArch.category !== "fog" && activeArch.category !== "notes";
    return true;
  };
  function startNestedRegion(parent?: Feature) {
    const layer = layers.find((l) => l.id === layerId && l.category === "political" && l.visible && !l.locked)
      ?? layers.find((l) => l.category === "political" && l.visible && !l.locked);
    if (!layer) { toast.error("Make a Political borders layer visible and unlock it first."); return; }
    if (!inLens(lens, "political")) setLensId("political");
    setLayerId(layer.id); setRegionParentId(parent?.id ?? null); setSelected(null); setNewId(null); setNewLoreType(null);
    setPicker(null); setClaim(null); setDraft([]); setEditGeom(null); setPresetId(null); setLibraryId(null);
    setToolRaw("region"); setGroup("territory"); setCommandsOpen(false);
  }
  const realms = lore.filter((e) => isRealm(e.type));
  const regions = lore.filter((e) => e.type === "region");
  const regionShapes = features.filter((f) => f.kind === "area" && !f.style.region_feature_id &&
    (lore.find((e) => e.id === f.lore_entry_id)?.type === "region" || ["landmass", "natural", "biomes"].includes(layerById.get(f.layer_id ?? "")?.category ?? "")));
  async function reuseRegionBoundary(source: Feature) {
    if (activeLayer?.locked || activeLayer?.category !== "political") return;
    const now = new Date().toISOString();
    const f: Feature = { ...source, id: crypto.randomUUID(), layer_id: layerId, style: { fill: 0.15, region_feature_id: source.id }, sort: features.length, created_at: now, updated_at: now };
    try { await run({ t: "create", f }); setReuseRegion(false); setSelected(f.id); setNewId(f.id); setTool("select"); }
    catch (e) { toast.error((e as Error).message); }
  }
  const groupOf = (f: Feature) => territoryGroup(f.lore_entry_id, historicalLore, historicalRelationships, year);
  async function assignRealm(fid: string, realmId: string) {
    const f = features.find((x) => x.id === fid);
    if (!f) return;
    await run({ t: "update", id: fid, before: { lore_entry_id: f.lore_entry_id, label: f.label }, after: { lore_entry_id: realmId, label: null } });
    setClaim((c) => (c && c.length > 1 ? c.slice(1) : null));
  }
  async function claimWithNew(fid: string) {
    const name = newRealm.trim(); if (!name) return;
    try { const e = await createEntry({ project_id: projectId, name, type: features.find((x) => x.id === fid)?.label?.startsWith("Region ") ? "region" : "kingdom" }); await qc.invalidateQueries({ queryKey: qk.lore(projectId) }); setNewRealm(""); await assignRealm(fid, e.id); }
    catch (e) { toast.error((e as Error).message); }
  }
  async function sliceSelected(a: Pt, b: Pt) {
    const f = selectedF; setDraft([]);
    if (!f) return;
    const parts = splitPolygon(f.geometry, a, b);
    if (!parts) return toast.error("The cut must cross the shape once, edge to edge. Try a straighter line.");
    // The whole shape keeps its name and outline; the cut makes two new regions, Region 1 and Region 2, to link or name.
    const political = layers.find((l) => l.category === "political" && l.visible && !l.locked);
    const now = new Date().toISOString();
    const pieces: Feature[] = [...parts].sort((x, y) => polyArea(y) - polyArea(x)).map((g, i) => ({ ...f, id: crypto.randomUUID(), layer_id: political?.id ?? f.layer_id, geometry: g, lore_entry_id: null,
      label: `Region ${i + 1}`, style: { fill: 0.18, border: "dashed" }, sort: features.length + i, created_at: now, updated_at: now }));
    try {
      for (const nf of pieces) await run({ t: "create", f: nf });
      setTool("select"); setSelected(null); setClaim(pieces.map((p) => p.id));
      toast.success(`${nameOf(f) || "The shape"} keeps its name — link or name Region 1 and Region 2.`);
    } catch (e) { toast.error((e as Error).message); }
  }
  const [stampId, setStampId] = useState("none");
  function chooseLibraryEntry(entry: NavigationEntry, dropPoint?: Pt) {
    if (!canReadSecrets || mode !== "edit" || !permittedLore.some((e) => e.id === entry.id)) return;
    if(taskBlocked){toast.info("Finish the current map edit or review first.");return;}
    if(!featureAtDate({lore_entry_id:entry.id})){toast.info("This entry is not available in the selected map era.");return;}
    if(mapRealm&&realmIds.length>1){const linked=lore.find(e=>e.id===entry.id);if(linked?.realm_id&&linked.realm_id!==mapRealm){toast.info("This entry belongs to a different world.");return;}}
    const layer = libraryLayer(layers, lensOf("all"), entry, layerId);
    if (!layer) { toast.error(`Make the ${entry.type === "fauna" ? "Fauna" : entry.type === "flora" ? "Flora" : "marker"} layer visible and unlock it before placing.`); return; }
    if (!inLens(lens, layer.category)) setLensId("all");
    if (dropPoint && (globeOpen || workspaceBlocked || placementBusy.current)) return;
    if (dropPoint && entry.type!=="settlement") {
      setToolRaw("select"); setPresetId(null); setSelected(null); setNewId(null);
      void placeLibraryEntry(dropPoint, { entry, layerId: layer.id });
      return;
    }
    setLibraryId(entry.id); setStampId("none"); setPresetId(null); setLayerId(layer.id);
    setSelected(null); setNewId(null); setPicker(null); setDraft([]); setEditGeom(null);
    setTool("marker"); setCommandsOpen(false); setPlacedCount(0); setHoverPoint(null); setTownCandidate(entry.type==="settlement"?dropPoint??null:null);
  }
  const consumedPlace=useRef<string|null>(null);
  useEffect(()=>{
    if(!placeLore||consumedPlace.current===placeLore||!myRole||loreLoading||layersLoading||featsLoading||!chronologyReady)return;
    consumedPlace.current=placeLore;
    const entry=permittedLore.find(e=>e.id===placeLore);
    if(entry&&canReadSecrets&&mode==="edit"){setGlobeOpen(false);chooseLibraryEntry(entry);}else toast.info("This lore placement is unavailable.");
    void navigate({to:"/p/$projectId/atlas/$mapId",params:{projectId,mapId:map.id},search:prev=>({...prev,placeLore:undefined}),replace:true});
  },[placeLore,myRole,loreLoading,layersLoading,featsLoading,chronologyReady,mode,permittedLore]); // eslint-disable-line react-hooks/exhaustive-deps
  function endLibraryPlacement(openBrowser: boolean) {
    resumeTownZone.current=null;
    setLibraryId(null); setHoverPoint(null); setTownCandidate(null); setToolRaw("select"); setGroup("place"); setCommandsOpen(openBrowser);
  }
  async function placeLibraryEntry(point: Pt, drop?: { entry: NavigationEntry; layerId: string }) {
    const entry = drop?.entry ?? libraryEntry;
    const destinationLayer = drop?.layerId ?? layerId;
    if (placementBusy.current || !entry || !canReadSecrets || mode !== "edit") return;
    if (!markerLayers(layers, drop ? lensOf("all") : lens).some((l) => l.id === destinationLayer)) { toast.error("The selected layer is hidden, locked or unavailable in this lens."); return; }
    placementBusy.current = true; setPlacing(true);
    try {
      const feature = {...libraryMarker(entry, projectId, map.id, destinationLayer, point, features.length),...recordedPlacementPeriod(year)};
      if(year!==null&&!chronologyReady)throw Error("Map calendar unavailable.");
      if(!featureAtDate(feature))throw Error("This lore does not exist in the chosen map era.");
      if(singleLocationType(entry.type)){
        const latest=await supabase.from("map_features").select("*").eq("project_id",projectId).eq("map_id",map.id).eq("lore_entry_id",entry.id).eq("kind","marker");
        if(latest.error)throw latest.error;
        const conflict=placementOverlapIssue(entry.type,feature,latest.data as unknown as Feature[]);if(conflict)throw Error(conflict);
      }
      await run({ t: "create", f: feature });
      setPlacedCount((n) => n + 1); toast.success(`${entry.name} placed${year!==null?" in "+formatYear(year,mapCal):""}`);
      if(!drop && singleLocationType(entry.type)){
        const resume=resumeTownZone.current;
        endLibraryPlacement(false);
        if(resume?.loreId===entry.id){setSelected(null);setNewId(null);setZoneError("");setZoneTool(resume);}
        else {setSelected(feature.id);setInspectorCollapsed(false);}
      }
    } catch (error) { toast.error(`Marker was not saved: ${(error as Error).message}`); }
    finally { placementBusy.current = false; setPlacing(false); }
  }
  async function savePlannedRoute(r:PlannedRoute,name:string){
    if(!canReadSecrets||mode!=="edit"||markerSaving.current||placing||draft.length||editGeom||r.points.length<2||r.points.length>500)throw Error("Finish existing edits before saving this route.");
    const l=layers.find(x=>x.visible&&!x.locked&&x.category==="infrastructure")??layers.find(x=>x.visible&&!x.locked&&archetype(x.category).routes);
    if(!l)throw Error("Make an unlocked Roads & Routes layer visible first.");
    const current=await supabase.from("maps").select("image_path").eq("id",map.id).eq("project_id",projectId).single();if(current.error||current.data?.image_path!==map.image_path)throw Error("Map artwork changed; recalculate the route.");
    const now=new Date().toISOString(),f:Feature={id:crypto.randomUUID(),project_id:projectId,map_id:map.id,layer_id:l.id,lore_entry_id:null,kind:"line",geometry:r.points,style:{route:r.mode==="ship"?"shipping":r.mode==="caravan"?"caravan":r.mode==="foot"?"path":"road"},label:name.slice(0,120),note:"Reviewed terrain-grid route proposal. Estimated "+r.km.toFixed(1)+" km; "+r.days.toFixed(2)+" days. Link to road lore in the inspector if desired.",valid_from:null,valid_to:null,sort:features.length,created_at:now,updated_at:now};
    await applyOp({t:"create",f});toast.success("Route added to existing map layer.");switchAtlasView("all");setSelected(f.id);setInspectorCollapsed(false);
  }
  async function savePlannedSite(point:Pt,name:string){
    if(!canReadSecrets||mode!=="edit"||markerSaving.current||placing||draft.length||editGeom)throw Error("Finish existing edits before placing a site.");
    const l=layers.find(x=>x.visible&&!x.locked&&x.category==="settlements");
    if(!l)throw Error("Make an unlocked Settlements layer visible first.");
    const current=await supabase.from("maps").select("image_path").eq("id",map.id).eq("project_id",projectId).single();if(current.error||current.data?.image_path!==map.image_path)throw Error("Map artwork changed; recalculate sites.");
    const now=new Date().toISOString(),f:Feature={id:crypto.randomUUID(),project_id:projectId,map_id:map.id,layer_id:l.id,lore_entry_id:null,kind:"marker",geometry:[point],style:{},label:name.slice(0,120),note:"Reviewed geographical site suggestion; link or create settlement lore in the inspector.",valid_from:null,valid_to:null,sort:features.length,created_at:now,updated_at:now};
    await applyOp({t:"create",f});switchAtlasView("all");setSelected(f.id);setNewId(f.id);setNewLoreType("settlement");setInspectorCollapsed(false);toast.success("Proposed site marker added.");
  }
  async function addFeature(kind: Feature["kind"], geometry: Pt[], loreType?: string) {
    const layer = layerById.get(layerId);
    if (kind === "line" && geometry.length >= 2) {
      // Road ends dropped on a town snap to it, so the road connects the two places.
      const k = api.current?.getView().k ?? 1; const towns = features.filter((f) => f.kind === "marker" && f.lore_entry_id);
      const a = nearestMarker(geometry[0], towns, W, H, k), b = nearestMarker(geometry[geometry.length - 1], towns, W, H, k);
      geometry = [...geometry]; if (a) geometry[0] = a.geometry[0]; if (b) geometry[geometry.length - 1] = b.geometry[0];
    }
    if (layer?.locked) return toast.error(`${layer.name} is locked.`);
    const now = new Date().toISOString();
    const f: Feature = loreType === "region" && regionParent
      ? nestedRegionFeature(regionParent, { id: crypto.randomUUID(), projectId, mapId: map.id, layerId, geometry, sort: features.length, now })
      : {
        id: crypto.randomUUID(), project_id: projectId, map_id: map.id, layer_id: layerId || null, lore_entry_id: kind === "marker" && stampId !== "none" ? stampId : null, kind, geometry,
        style: kind === "area" ? { fill: 0.25 } : kind === "line" && routeKind !== "none" ? { route: routeKind } : {}, label: kind === "label" ? "New label" : null, note: null,
        valid_from: null, valid_to: null, sort: features.length, created_at: now, updated_at: now,
      };
    try { await run({ t: "create", f }); setSelected(f.id); setNewId(f.id); setNewLoreType(loreType ?? null); setTool("select"); }
    catch (e) { toast.error((e as Error).message); }
  }
  /** Picking a Place subtool chooses a fitting layer, so the marker lands where readers expect it. */
  function choosePreset(id: string) {
    const p = presetOf(id); if (!p) return;
    const l = libraryLayer(layers, lensOf("all"), { id: "", project_id: projectId, name: p.label, type: p.loreType, properties: [], tags: [], summary: null }, layerId);
    if (!l) { toast.error(`Make the ${p.label} layer visible and unlock it before placing.`); return; }
    setLibraryId(null); setStampId("none"); setHoverPoint(null);
    setPresetId(id); setTool("marker"); setDraft([]); setEditGeom(null);
    if (l) { setLayerId(l.id); if (!inLens(lens, l.category)) setLensId("all"); }
  }
  /** Lay a straight road between two towns, give it its own road lore entry and record both connections. */
  async function connectRoad(from: Feature, to: Feature) {
    const a = lore.find((e) => e.id === from.lore_entry_id), b = lore.find((e) => e.id === to.lore_entry_id);
    if (!a || !b) return;
    try {
      const road = await createEntry({ project_id: projectId, name: `${a.name}–${b.name} Road`, type: "road", realm_id: map.realm_id });
      for (const id of [a.id, b.id]) await supabase.from("entity_relationships").insert({ project_id: projectId, source_id: road.id, target_id: id, rel_type: "connects" });
      await qc.invalidateQueries({ queryKey: qk.lore(projectId) }); await qc.invalidateQueries({ queryKey: qk.rels(projectId) });
      const l = layers.find((x) => x.category === "infrastructure" && !x.locked) ?? layers.find((x) => !x.locked && archetype(x.category).routes);
      const now = new Date().toISOString();
      const f: Feature = { id: crypto.randomUUID(), project_id: projectId, map_id: map.id, layer_id: l?.id ?? null, lore_entry_id: road.id, kind: "line", geometry: [from.geometry[0], to.geometry[0]], style: { route: "road" }, label: null, note: null, valid_from: null, valid_to: null, sort: features.length, created_at: now, updated_at: now };
      await applyOp({ t: "create", f }); setSelected(f.id); setNewId(null);
      toast.success(`${road.name} added — trace it with Spark or edit its shape`);
    } catch (e) { toast.error((e as Error).message); }
  }
  function openDetail(r: Rect, entryId: string | null = null, repaint = false) {
    const a = sizeForAspect(((r.x1 - r.x0) * W) / Math.max(1e-6, (r.y1 - r.y0) * H)).aspect;
    if(!canReadSecrets||mode!=="edit"||!url||elev.drafts.elevation||elev.drafts.water){toast.info("Finish terrain drafts and switch to edit mode before generating detail.");return;}
    const rect=repaint?aspectInsideSelection(r,a,W,H):rectToAspect(r,a,W,H);
    if(blank&&!repaint&&(!visualUrl||!overlapsRenderedLand(rect,visible,visual?.terrain))){toast.info("Render terrain in this area before generating a close-up.");return;}
    setDetail({ rect, entryId, repaint }); setSelected(null);setCommandsOpen(false);
  }
  function finishDraft() {
    if (tool === "detail") { if (draft.length >= 2) openDetail(bbox(draft),null,repaintSelection); else toast.message("Tap two opposite corners of the region"); setDraft([]); setTool("select"); return; }
    if (tool === "region") {
      if (draft.length < 3) { toast.message("A state or region needs at least 3 points"); return; }
      if (!regionParent || !pointInPolygon(centroid(draft), regionParent.geometry)) { toast.error("Draw the state or region inside the chosen continent."); return; }
      addFeature("area", draft, "region");
    } else if (tool === "area" && draft.length >= 3) addFeature("area", draft);
    else if (tool === "line" && draft.length >= 2) addFeature("line", draft);
    else toast.message(tool === "area" ? "An area needs at least 3 points" : "A route needs at least 2 points");
    setDraft([]);
  }

  function onTap(p: Pt) {
    if(zoneTool){zoneTap(p);return;}
    if(tool==="measure"){if(!workspaceBlocked&&!elev.editActive&&spanKm&&validMeasurePoint(p)){setMeasurePoints(points=>nextMeasurePoints(points,p));setMeasureHover(null);}return;}
    if (markerPreview || markerSaving.current || elev.editTap(p) || elev.surveyTap(p)) return;
    heightProbe.current?.read(p,true);
    if (mapView.grid) readCell(p);
    if (!previousContext.current && tool !== "select") previousContext.current = { group, open: commandsOpen, preset: presetId };
    setCommandsOpen(false);
    if (tool === "select") elev.tap(p);
    if (p[0] < 0 || p[1] < 0 || p[0] > 1 || p[1] > 1) { if (tool === "select") { setSelected(null); setChildHint(null); setAreaSelection(null); } return; }
    if (tool === "slice") {
      // First tap picks the shape to cut (if none is selected), then two taps make the cut.
      if (!selectedF || !canSlice(selLayerCat, selectedF.kind)) {
        const k0 = api.current?.getView().k ?? 1;
        const hit = hitTestAll(editable, p, W, H, k0).find((f) => canSlice(f.layer_id ? layerById.get(f.layer_id)?.category : undefined, f.kind));
        if (hit) { setSelected(hit.id); setNewId(null); setDraft([]); } else toast.message("Tap a landmass or territory to cut");
        return;
      }
      if (draft.length >= 1) return sliceSelected(draft[0], p); return setDraft([p]);
    }
    if (tool === "region" && !regionParent) {
      const k0 = api.current?.getView().k ?? 1;
      const hit = hitTestAll(visible, p, W, H, k0).find((f) => f.kind === "area" && layerById.get(f.layer_id ?? "")?.category === "landmass");
      if (hit) { setRegionParentId(hit.id); setDraft([]); } else toast.message("Tap a continent or large landmass first");
      return;
    }
    if (tool === "marker") {
      if(libraryPlacing&&libraryEntry?.type==="settlement"){setTownCandidate(p);return;}
      return libraryPlacing ? placeLibraryEntry(p) : addFeature("marker", [p]);
    }
    if (tool === "label") return addFeature("label", [p]);
    if ((tool === "area" || tool === "region") && draft.length >= 3) {
      // Tapping near the first point closes the shape.
      const kk = api.current?.getView().k ?? 1; const d0 = draft[0];
      if (Math.hypot((p[0] - d0[0]) * W * kk, (p[1] - d0[1]) * H * kk) < 16) return finishDraft();
    }
    if (tool === "detail" && draft.length) {
      const frame = bbox([draft[0],p]);
      if (frame.x1-frame.x0 < 1/W || frame.y1-frame.y0 < 1/H) {
        toast.info("Tap the opposite corner to select an area.");
        return;
      }
      openDetail(frame, null, repaintSelection);
      setDraft([]);
      setTool("select");
      return;
    }
    if (tool === "area" || tool === "region" || tool === "line" || tool === "ai" || tool === "detail") return setDraft((d) => [...d, p]);
    const k = api.current?.getView().k ?? 1;
    // Locked layers are click-through everywhere, so things inside them stay easy to pick.
    const hits = hitTestAll(tool === "select" ? visible : editable, p, W, H, k);
    const hit = hits[0] ?? null;
    if (tool === "edit") { if(hit&&isDrawn(hit)){setSelected(hit.id);setToolRaw("select");setCommandsOpen(false);setDrawOpen(true);return;} if(editGeom||!canReadSecrets||mode!=="edit")return; if (hit && (hit.kind==="area"||hit.kind==="line")&&!layerById.get(hit.layer_id??"")?.locked) { if(hit.style.region_feature_id&&!window.confirm("This shape follows another region. Editing it separately will detach its shared boundary. Continue?"))return;setSelected(hit.id); setEditGeom(editableOutline(hit.geometry,hit.kind==="area")); } return; }
    if(tool==="select"&&selectAreaAt(p,hits))return;
    setAreaSelection(null);
    // A tap on a pin often also hits its continent, country and local terrain.
    // Ask which marker only when multiple actual pins overlap.
    const targets=hit?.kind==="marker"?hits.filter(f=>f.kind==="marker"):hits;
    if (targets.length > 1) { setPicker({ items: targets.slice(0, 8), at: p }); setSelected(null); setChildHint(null); return; }
    setPicker(null);
    if(hit?.kind==="marker"){setInspectorCollapsed(true);setCommandsOpen(false);}
    setSelected(hit?.id ?? null); setNewId(null);
    setChildHint(hit ? null : (showChildren && kids.find((c) => pointInPolygon(p, coverageOf(c)!))) || null);
  }
  function onDoubleTap(p: Pt) {
    if (libraryPlacing || elev.editActive || zoneTool) return;
    if (tool === "area" || tool === "region" || tool === "line") return finishDraft();
    if(tool!=="select"||!areaNavigationReady)return;
    const hits=hitTestAll(visible,p,W,H,api.current?.getView().k??1);
    const candidates=areaHits(p,hits);
    const child=doubleTapArea(candidates,areaSelection?.id??null,map);
    if(child)enter(child);else if(candidates.length)selectAreaAt(p,hits);
  }
  /** Zoom the camera into the child's area, then hand over to the child map. */
  function enter(c: MapRow,refresh=false) {
    if (animating || workspaceBlocked || navigatingZoom.current || !c.image_path || fogOn) return;
    navigatingZoom.current = true;
    // Start on the matching footprint instead of restoring a previous zoomed-out exit.
    try { sessionStorage.removeItem(viewKey(c.id)); } catch { /* optional */ }
    const cov = coverageOf(c); const sz = api.current?.size();
    const go = () => navigate({ to: "/p/$projectId/atlas/$mapId", params: { projectId, mapId: c.id }, search: { focus: undefined,year:destinationYear(c),...(refresh?{refreshArt:true}:{}) } });
    if (globeOpen || !cov || !sz || reducedMotion) return go();
    const b = bbox(cov); const k = Math.min(sz.w / ((b.x1 - b.x0) * W), sz.h / ((b.y1 - b.y0) * H)) * 0.95;
    setAnimating(true);
    api.current?.setView({ k, x: sz.w / 2 - ((b.x0 + b.x1) / 2) * W * k, y: sz.h / 2 - ((b.y0 + b.y1) / 2) * H * k });
    setTimeout(go, 430);
  }
  function toParent() {
    if (!parent || animating || workspaceBlocked || navigatingZoom.current) return;
    navigatingZoom.current = true;
    const sz = api.current?.size(); const v = api.current?.getView();
    const go = () => navigate({ to: "/p/$projectId/atlas/$mapId", params: { projectId, mapId: parent.id }, search: { flat:true,focus: undefined,year:destinationYear(parent) } });
    if (globeOpen || !sz || !v || reducedMotion) return go();
    setAnimating(true); const k = v.k * 0.45;
    api.current?.setView({ k, x: sz.w / 2 - (sz.w / 2 - v.x) * 0.45, y: sz.h / 2 - (sz.h / 2 - v.y) * 0.45 });
    setTimeout(go, 430);
  }
  // Siblings whose coverage touches ours: offer a hand-off at that edge.
  const myCov = coverageOf(map);
  const neighbours = useMemo(() => {
    if (!parent || !myCov) return [] as { m: MapRow; side: "left" | "right" | "top" | "bottom" }[];
    const me = bbox(myCov); const pad = 0.01;
    return childrenOf(maps, parent.id).filter((s) => s.id !== map.id && coverageOf(s)).flatMap((s) => {
      const o = bbox(coverageOf(s)!);
      if (o.x0 > me.x1 + pad || o.x1 < me.x0 - pad || o.y0 > me.y1 + pad || o.y1 < me.y0 - pad) return [];
      const c = centroid(coverageOf(s)!), mc = centroid(myCov); const dx = c[0] - mc[0], dy = c[1] - mc[1];
      const side = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "bottom" : "top";
      return [{ m: s, side } as const];
    });
  }, [maps, map.id, parent?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedChild=selectedF?.lore_entry_id&&!fogOn?kids.find(c=>c.lore_entry_id===selectedF.lore_entry_id&&c.style_ref===map.style_ref)??kids.find(c=>c.lore_entry_id===selectedF.lore_entry_id):undefined;
  const canEditSelected=!!selectedF&&canReadSecrets&&mode==="edit"&&!layerById.get(selectedF.layer_id??"")?.locked;
  function focusSelected(){
    if(!selectedF||!selectedF.geometry.length)return;
    const b=bbox(selectedF.geometry),sz=api.current?.size();
    if(!sz||selectedF.kind==="marker"||selectedF.kind==="label"){api.current?.focus(anchorOf(selectedF),3);return;}
    const k=Math.max(api.current?.fitK()??1,Math.min(sz.w/Math.max(1,(b.x1-b.x0)*W),sz.h/Math.max(1,(b.y1-b.y0)*H))*.68);
    api.current?.setView({k,x:sz.w/2-(b.x0+b.x1)*W*k/2,y:sz.h/2-(b.y0+b.y1)*H*k/2});
  }
  function detailSelected(){
    if(!selectedF||!canEditSelected||!selectedF.geometry.length)return;
    const named=targets.find(t=>selectedF.lore_entry_id?t.entryId===selectedF.lore_entry_id:t.id===selectedF.id);
    if(named?.rect&&!named.reason&&canDesign){renderTarget(named);return;}
    const subject=lore.find(e=>e.id===selectedF.lore_entry_id);
    const size=subject?.type==="settlement"?settlementFootprint(subject.properties,spanKm):null;
    // A selected town should open with room for its outskirts. At world
    // scale, a constant percentage would cover thousands of kilometres.
    const dx=size?.fraction?Math.min(.5,Math.max(1e-6,size.fraction)):.06;
    const dy=size?.fraction?dx*W/H:dx;
    const g=selectedF.geometry,b=g.length>1?bbox(g):{x0:g[0][0]-dx,y0:g[0][1]-dy,x1:g[0][0]+dx,y1:g[0][1]+dy};
    openDetail({x0:Math.max(0,b.x0),y0:Math.max(0,b.y0),x1:Math.min(1,b.x1),y1:Math.min(1,b.y1)},selectedF.lore_entry_id);
  }
  function beginOutline(){
    if(selectedF&&isDrawn(selectedF)){setDrawOpen(true);return;}
    if(!selectedF||!canEditSelected||!(selectedF.kind==="area"||selectedF.kind==="line"))return;
    if(selectedF.style.region_feature_id&&!window.confirm("This shape follows another region. Editing it separately will detach its shared boundary. Continue?"))return;
    setCommandsOpen(false);setTool("edit");setEditGeom(editableOutline(selectedF.geometry,selectedF.kind==="area"));setEditVertex(null);
  }
  const shapeProblem=editGeom&&selectedF?outlineError(editGeom,selectedF.kind==="area"):null;
  async function commitShape() {
    if (!selectedF || !editGeom || shapeSaving || !canEditSelected) return;
    const invalid=outlineError(editGeom,selectedF.kind==="area");if(invalid){toast.error(invalid);return;}
    setShapeSaving(true);
    try { await run({ t: "update", id: selectedF.id, before: { geometry: selectedF.geometry, style: selectedF.style }, after: { geometry: editGeom, style: { ...selectedF.style, region_feature_id: undefined } } });setEditGeom(null);setTool("select");setInspectorCollapsed(false); }
    catch (e) { toast.error((e as Error).message); }
    finally{setShapeSaving(false);}
  }

  // Zoom navigates existing maps only; new renders require an explicit area selection.
  const fitK = api.current?.fitK() ?? 1;
  const sz = api.current?.size();
  const visibleRect = viewportMapRect(view,sz,W,H);
  // The sky rests while drawing, measuring terrain or reviewing drafts, so it never hides what is being placed.
  const skyOn = skyWanted && !globeOpen && tool === "select" && draft.length === 0 && !editGeom && lensId !== "physical" && sugg.drafts.length === 0;
  const zoom = view && fitK > 0 ? view.k / fitK : 0;
  const measuredGridStep=gridStepKm(spanKm,W,view?.k??fitK,fixedGridKm);
  const metricPlan=mapView.metricGrid&&measuredGridStep&&spanKm?metricGridPlan(spanKm,W,H,view?.k??fitK,measuredGridStep,visibleRect):null;
  const browsingZoom = !detail && !globeOpen && !animating && !fogOn && !workspaceBlocked && !selectedF && !picker && !areaSelection && !areaBrowserOpen && !zoneTool && !blendChildId && !blueprintOpen &&
    !commandsOpen && !displayOpen && !surveyOpen && !setupOpen && !habitatOpen && !elev.editActive &&
    !worldMaskOpen && !renderManagerOpen && !artworkReviewOpen && !parentReviewOpen && !inheritReviewOpen && !commitOpen && !borderOpen && !drawOpen && tool==="select";
  const matches = browsingZoom && visibleRect && showChildren
    ? kids.filter(c=>c.image_path&&c.style_ref===map.style_ref&&c.calibration_status==="calibrated").map(child=>({child,score:childCoverage(visibleRect,coverageOf(child)!)}))
        .filter(item=>item.score>=.40).sort((a,b)=>b.score-a.score) : [];
  const hint = (showChildren && childHint && kids.find(c=>c.id===childHint.id && c.image_path)) || matches[0]?.child || null;
  const isWorldMap = map.scale === "world";
  const localInterior=map.scale==="building";
  const globeBlock = layersLoading ? "Loading map layers…"
    : layersError ? "Atlas could not load the map layers."
    : fogOn ? "Globe view is unavailable while this lens shows fog of war."
    : null;
  const globeRegions: GlobeRegion[] = globeOpen&&!globeBlock?visible.filter(f=>{
    const layer=layerById.get(f.layer_id??"");
    return f.kind==="area"&&f.geometry.length>=3&&f.geometry.length<=400&&!!layer?.visible&&["landmass","natural","biomes","political","influence","climate","magical","economy","custom"].includes(layer.category)&&(!f.is_secret||canReadSecrets);
  }).slice(0,100).map(f=>({
    id:f.id,name:nameOf(f)||"Geographical region",geometry:f.geometry,note:f.note,
    color:f.style.color??layerById.get(f.layer_id??"")?.color,dashed:f.style.border==="dashed",
    open:()=>{if(selectFeatureArea(f.id))return;if(taskBlocked){toast.info("Finish or cancel the current map edit or review first.");return;}switchAtlasView("all");setNewId(null);setSelected(f.id);setInspectorCollapsed(false);setCommandsOpen(false);requestAnimationFrame(()=>api.current?.focus(anchorOf(f),3));}
  })):[];
  const globePlaces: GlobePlace[] = [];
  if (globeOpen && !globeBlock) {
    for (const f of visible) {
      if (f.kind !== "marker" || !f.geometry[0] || (f.is_secret && !canReadSecrets)) continue;
      const entry = f.lore_entry_id ? permittedLore.find((e) => e.id === f.lore_entry_id) : null;
      if (!entry) continue;
      const entryId = entry.id;
      globePlaces.push({
        id: f.id, name: entry.name, kind: entry.type, point: f.geometry[0],
        selectArea:()=>selectFeatureArea(f.id),
        moveTo: !workspaceBlocked && !markerBusy && canEditMarker(f, layers, canReadSecrets && mode === "edit") ? point => savePosition(f, point) : undefined, artwork: tokenPath(entry.properties) ?? bannerPath(entry.properties),
        open: () => navigate({ to: "/p/$projectId/lore/$entryId", params: { projectId, entryId } }),
        inspect:()=>{if(selectFeatureArea(f.id))return;if(workspaceBlocked)return;switchAtlasView("all");setNewId(null);setSelected(f.id);setInspectorCollapsed(false);setCommandsOpen(false);requestAnimationFrame(()=>api.current?.focus(anchorOf(f),3));},
      });
    }
    if (showChildren) {
      for (const child of kids) {
        const coverage = coverageOf(child);
        if (!coverage || (child.lore_entry_id && !permittedLore.some((entry) => entry.id === child.lore_entry_id))) continue;
        globePlaces.push({
          id: child.id, name: child.name, kind:"map", point: centroid(coverage),
          selectArea:()=>{const a=areaItems.find(x=>x.maps.some(m=>m.id===child.id));if(!a||!areaNavigationReady)return false;selectArea(a);return true;},
          artwork: bannerPath(permittedLore.find((entry) => entry.id === child.lore_entry_id)?.properties),
          open: () => enter(child),
        });
      }
    }
  }

  // Count only permitted, era-appropriate features. Fog-restricted readers
  // must not learn hidden feature counts by opening the layer manager.
  const layerCounts=new Map<string,number>();
  const countFeatures=(rows:readonly Feature[])=>{for(const f of rows){
   if(!featureAtDate(f)||isFog(f))continue;
   if(fogOn&&mode==="view"&&(!f.geometry.length||!isRevealed(f.kind==="area"?centroid(f.geometry):f.geometry[0],reveals)))continue;
   const id=f.layer_id??ATLAS_UNLAYERED_OVERLAY;layerCounts.set(id,(layerCounts.get(id)??0)+1);
  }};
  countFeatures(features);
  if(!(fogOn&&mode==="view")){countFeatures(inherited);countFeatures(fromChildren);}
  const personalItems:AtlasVisibilityItem[]=orderedDisplayLayers(layers).filter(l=>l.category!=="fog").map(l=>({id:l.id,label:l.name,color:l.color,group:displayLayerGroup(l.category),count:layerCounts.get(l.id)??0,disabled:!l.visible,detail:!l.visible?"Hidden in shared settings":!inLens(lens,l.category)?"Outside current view":undefined}));
  if(layerCounts.has(ATLAS_UNLAYERED_OVERLAY))personalItems.push({id:ATLAS_UNLAYERED_OVERLAY,label:"Unlayered features",group:"Notes & other",count:layerCounts.get(ATLAS_UNLAYERED_OVERLAY)});
  if(kids.length&&!(fogOn&&mode==="view"))personalItems.push({id:ATLAS_CHILD_OVERLAY,label:"Child map outlines & places",group:"Map references",count:kids.length});
  if(kids.length&&!fogOn&&year===null){personalItems.push({id:"atlas:child-artwork",label:"Live child artwork",group:"Map references",count:kids.length});for(const c of kids.filter(c=>showChildArtworkOnParent(c,map)))personalItems.push({id:"atlas:child-artwork:"+c.id,label:c.name+" artwork",group:"Map references"});}
  if(parent&&!(fogOn&&mode==="view"))personalItems.push({id:ATLAS_PARENT_OVERLAY,label:"Inherited parent outlines",group:"Map references",count:inherited.length});
  const displayUrl=!fogOn&&visualUrl&&(globeOpen||lensId!=="physical")?visualUrl:url;
  const drawImage=visual?visualUrl??null:url??null;
  const canDesign=canReadSecrets&&mode==="edit"&&year===null;
  const blueprint=useBlueprint(map,canDesign&&!fogOn);
  const zoneFeatures=eligibleDraftFeatures.filter(f=>f.valid_from==null&&f.valid_to==null);
  const renderZones=(blueprint.data?.zones??[]).map(z=>resolveZone(z,zoneFeatures,eligibleDraftLore,map,spanKm)).filter((z):z is RenderZone=>!!z);
  const placementPoint=libraryEntry?.type==="settlement"?townCandidate??hoverPoint:hoverPoint;
  const placementFootprint=libraryPlacing&&libraryEntry?.type==="settlement"&&placementPoint?settlementZone(libraryEntry.properties,placementPoint,spanKm,W,H):null;
  const designBlocked=!!workspaceBlocked||!surveyReady||featsError||animating||!!picker;
  const measurementBlocked=!!workspaceBlocked||sculpting||elev.editActive||animating||!!picker||stampSession||worldMaskOpen||drawOpen||borderOpen||artworkReviewOpen||parentReviewOpen||renderManagerOpen||blueprintOpen||surveyOpen||setupOpen||habitatOpen;
  function startMeasurement(mode:MeasureMode){
    if(measurementBlocked||!spanKm||globeOpen)return;
    setSelected(null);setNewId(null);setPicker(null);setChildHint(null);setCommandsOpen(false);setDisplayOpen(false);
    setMeasureMode(mode);setMeasurePoints([]);setMeasureHover(null);setTool("measure");
  }
  useEffect(()=>{if(tool==="measure"&&(measurementBlocked||globeOpen||!spanKm))setTool("select");},[tool,!!measurementBlocked,globeOpen,spanKm]);
  const visibleParents = showInherited && !(fogOn&&mode==="view") ? inherited.filter(personallyVisible).filter(f=>!isWorldMaskFeature(f)&&!stampInfo(f.style?.icon)) : [];
  const visibleChildren = showChildren && !(fogOn&&mode==="view") ? fromChildren.filter(personallyVisible).filter(f=>!isWorldMaskFeature(f)&&(map.scale!=="world"||!stampInfo(f.style?.icon))) : [];
  const renderMaps=useMemo(()=>maps.filter(m=>sameMapRealm(m)&&(!m.lore_entry_id||eligibleDraftIds.has(m.lore_entry_id)||m.id===map.id)),[maps,map,mapRealm,realmIds,permittedLore,historicalLore,year,chronologyReady,geographicRealms]);
  const targets=useMemo(()=>renderTargets(map,eligibleDraftFeatures,layers,eligibleDraftLore,relationships,renderMaps,spanKm),[map,features,layers,lore,relationships,renderMaps,mapRealm,year,chronologyReady,geographicRealms,spanKm]);
  const areaNavigationReady=!fogOn&&surveyReady&&!featsError&&!workspaceBlocked&&!sculpting&&!stampSession&&!worldMaskOpen&&!drawOpen&&!borderOpen&&!elev.editActive&&!animating&&!detail&&!zoneTool&&!blendChildId&&!artworkReviewOpen&&!parentReviewOpen&&!renderManagerOpen&&!blueprintOpen&&!surveyOpen&&!setupOpen&&!habitatOpen;
  const areaItems=atlasAreas(map,targets,visible,renderMaps.filter(m=>m.parent_map_id===map.id),showChildren);
  const activeArea=areaSelection?areaItems.find(a=>a.id===areaSelection.id):undefined;
  const areaChoices=areaSelection?areaItems.filter(a=>areaSelection.choices.includes(a.id)):[];
  const blendChild=blendChildId?renderMaps.find(m=>m.id===blendChildId&&m.parent_map_id===map.id):undefined;
  function areaHits(p:Pt,hits:Feature[]){
    const ids=new Set(hits.map(f=>f.id));
    const found=areasAt(areaItems,p,ids);
    // Ordinary markers and routes still take priority. Only a genuine town
    // pin takes over the geographic card; artwork/terrain overlays do not.
    const first=hits[0];
    if(first&&(first.kind==="marker"||first.kind==="label"||first.kind==="line")){
      return found.filter(a=>a.features.some(f=>f.id===first.id));
    }
    return found;
  }
  function selectArea(a:AtlasArea,choices:AtlasArea[]=[a],point?:Pt,objects:Feature[]=[]){
    if(!areaNavigationReady||tool!=="select")return;
    setAreaFocus(null);setAreaSelection({id:a.id,choices:choices.map(c=>c.id),point,objects:objects.map(f=>f.id)});
    setAreaBrowserOpen(false);setSelected(null);setNewId(null);setPicker(null);setChildHint(null);setCommandsOpen(false);setGlobePanel(null);
  }
  function selectListedArea(a:AtlasArea){
    selectArea(a);
    if(!a.frame)return;
    const b=a.frame,point:Pt=[(b.x0+b.x1)/2,(b.y0+b.y1)/2];
    if(globeOpen){setAreaFocus({id:a.id,point});return;}
    const viewport=api.current,sz=viewport?.size();
    if(viewport&&sz&&sz.w>0&&sz.h>0){const k=Math.min(3,Math.max(viewport.fitK(),Math.min(sz.w/Math.max(1,(b.x1-b.x0)*W),sz.h/Math.max(1,(b.y1-b.y0)*H))*.66));viewport.setView({k,x:sz.w/2-point[0]*W*k,y:sz.h/2-point[1]*H*k});}
  }
  function selectAreaAt(p:Pt,hits:Feature[]){
    if(!areaNavigationReady||tool!=="select")return false;
    const choices=areaHits(p,hits);
    if(!choices.length)return false;
    selectArea(choices[0],choices,p,hits);
    return true;
  }
  function selectFeatureArea(id:string){
    if(!areaNavigationReady||tool!=="select")return false;
    const a=areaItems.find(x=>x.features.some(f=>f.id===id));
    if(!a)return false;
    selectArea(a);return true;
  }
  function globeAreaTap(p:Pt,double:boolean){
    if(!areaNavigationReady||tool!=="select")return false;
    const choices=areasAt(areaItems,p,new Set());
    if(!choices.length){setAreaSelection(null);return false;}
    if(double){const child=doubleTapArea(choices,areaSelection?.id??null,map);if(child){enter(child);return true;}}
    selectArea(choices[0],choices,p);return true;
  }
  function selectCustomArea(){
    if(!canDesign||designBlocked||fogOn||!drawImage)return;
    setAreaBrowserOpen(false);switchAtlasView("all");setCommandsOpen(false);setTool("detail");setRepaintSelection(false);
  }
  function renderAreaAction(){
    if(activeArea){const child=preferredAreaMap(activeArea,map);if(child){enter(child,true);return;}if(activeArea.target?.rect&&!activeArea.target.reason){renderTarget(activeArea.target);return;}}
    setAreaBrowserOpen(true);
  }
  function inspectArea(a:AtlasArea){
    const f=a.features[0];if(!f)return;
    switchAtlasView("all");setSelected(f.id);setNewId(null);setInspectorCollapsed(false);setCommandsOpen(false);
    if(globeOpen)requestAnimationFrame(()=>api.current?.focus(anchorOf(f),2));
  }
  useEffect(()=>{if(!areaNavigationReady||tool!=="select"||commandsOpen||selectedF||!activeArea)setAreaSelection(null);},[areaNavigationReady,tool,commandsOpen,selectedF?.id,activeArea?.id]);
  useEffect(()=>{if(refreshArt&&myRole){if(!canReadSecrets||year!==null)setArtworkReviewOpen(false);void navigate({to:"/p/$projectId/atlas/$mapId",params:{projectId,mapId:map.id},search:prev=>({...prev,refreshArt:undefined}),replace:true});}},[refreshArt,myRole]);
  function renderTarget(target:RenderTarget){
    if(!canDesign||designBlocked||fogOn||!drawImage||!target.rect||target.reason)return;
    setRenderManagerOpen(false);setAreaBrowserOpen(false);setAreaSelection(null);switchAtlasView("all");setSelected(null);setCommandsOpen(false);
    setDetail({rect:target.rect,entryId:target.entryId,quick:{name:target.name,scale:target.scale},target});
  }
  const renderBlocked=designBlocked||fogOn||!drawImage||(blank&&!charted.length);
  const allZoneTowns=eligibleDraftLore.filter(e=>e.type==="settlement");
  const zoneTowns=allZoneTowns.filter(e=>zoneFeatures.some(f=>f.kind==="marker"&&f.lore_entry_id===e.id));
  const zoneLoreChoices=eligibleDraftLore.filter(e=>zoneTool&&zoneLoreCompatible(zoneTool.kind,e.type));
  const zoneTown=zoneTool?.loreId?zoneTowns.find(e=>e.id===zoneTool.loreId):undefined;
  const zoneTownPins=zoneTown?zoneFeatures.filter(f=>f.kind==="marker"&&f.lore_entry_id===zoneTown.id&&f.geometry.length===1):[];
  const zoneTownBox=zoneTown&&zoneTownPins.length===1?settlementZone(zoneTown.properties,zoneTownPins[0].geometry[0],spanKm,W,H):null;
  const paintingZone=zoneTool?.shape==="brush"&&zoneTool.kind!=="settlement";
  const brushRings=useMemo(()=>{try{return {rings:zoneBrushRings(zoneTool?.strokes??[],W,H),error:""};}catch(e){return {rings:[],error:(e as Error).message};}},[zoneTool?.strokes,W,H]);
  const quickZonePoints=zoneTool?.kind==="settlement"?zoneTownBox?.inside?zoneTownBox.geometry:[]:zoneTool?.points??[];
  const quickZones=zoneTool?(paintingZone?brushRings.rings:[quickZonePoints]).map(geometry=>({id:"00000000-0000-4000-8000-000000000001",kind:zoneTool.kind,geometry,brief:zoneTool.brief,density:zoneTool.density,feather:zoneTool.feather,locked:zoneTool.locked||zoneTool.kind==="protected",promote:zoneTool.promote,...(zoneTool.loreId?{loreId:zoneTool.loreId}:{})})):[];
  const zoneLimit=!!blueprint.data&&blueprint.data.zones.length+quickZones.length>40;
  const quickZoneValid=quickZones.length>0&&quickZones.every(z=>renderZoneSchema.safeParse(z).success)&&!!blueprint.data&&!blueprint.isError&&!zoneLimit&&!brushRings.error&&quickZones.every(z=>!z.loreId||zoneLoreChoices.some(e=>e.id===z.loreId))&&quickZones.every(z=>z.kind!=="settlement"||!blueprint.data!.zones.some(existing=>existing.kind==="settlement"&&existing.loreId===z.loreId))&&!!zoneTool&&(zoneTool.kind!=="custom"||!!zoneTool.loreId||!!zoneTool.brief.trim());
  function startZone(kind:RenderZone["kind"]="custom"){
    if(!canDesign||designBlocked||fogOn||!drawImage||blueprint.isPending||blueprint.isError)return;
    switchAtlasView("all");setCommandsOpen(false);setAreaSelection(null);setZoneError("");setZoneTool({...newZoneDraft(),kind,shape:kind==="custom"?"rectangle":"brush"});
  }
  function chooseZoneTown(id:string){
    if(!zoneTool||zoneBusy)return;
    if(!id||zoneTowns.some(t=>t.id===id)){updateZone({loreId:id,points:[],strokes:[]});return;}
    const entry=allZoneTowns.find(t=>t.id===id);
    if(!entry)return;
    if(features.some(f=>f.lore_entry_id===id&&f.kind==="marker")){setZoneError("This town already has a placement. Reveal its saved pin first.");return;}
    if(!libraryLayer(layers,lensOf("all"),entry,layerId)){setZoneError("Show and unlock the Settlement layer before placing.");return;}
    if(!settlementZone(entry.properties,[.5,.5],spanKm,W,H)){setZoneError("Set a physical size or population in town lore and calibrate the map first.");return;}
    resumeTownZone.current={...zoneTool,loreId:id,points:[],strokes:[]};
    zoneDrag.current=null;setZoneTool(null);chooseLibraryEntry(entry);
  }
  function updateZone(patch:Partial<ZoneDraft>){if(zoneBusy)return;setZoneError("");setZoneTool(z=>z?{...z,...patch}:z);}
  function closeZone(){if(zoneBusy)return;if(zoneTool&&(zoneTool.points.length||zoneTool.strokes.length||zoneTool.loreId||zoneTool.brief.trim())&&!window.confirm("Discard the unsaved instruction zone?"))return;zoneDrag.current=null;setZoneError("");setZoneTool(null);}
  const clampZone=(p:Pt):Pt=>[Math.max(0,Math.min(1,p[0])),Math.max(0,Math.min(1,p[1]))];
  function zoneTap(p:Pt){
    if(!zoneTool||zoneBusy||!p.every(n=>n>=0&&n<=1))return;
    if(zoneTool.kind==="settlement"){
      const hit=hitTestAll(visible,p,W,H,api.current?.getView().k??1).find(f=>f.kind==="marker"&&zoneTowns.some(t=>t.id===f.lore_entry_id));
      if(hit?.lore_entry_id)updateZone({loreId:hit.lore_entry_id,points:[]});else setZoneError("Tap a saved settlement pin or choose a town from lore.");
    }else if(zoneTool.shape==="brush"){
      if(zoneTool.strokes.length>=32){setZoneError("Save these strokes before painting more.");return;}
      updateZone({points:[],strokes:[...zoneTool.strokes,{points:[p],width:zoneTool.brushWidth}]});
    }else if(zoneTool.shape==="polygon"){if(zoneTool.points.length<128)updateZone({points:[...zoneTool.points,p]});}
    else if(zoneTool.shape!=="freehand")updateZone({points:zoneTool.points.length===1?shapeRing(zoneTool.shape,zoneTool.points[0],p):[p]});
  }
  function zoneStart(p:Pt,held:boolean){
    if(!zoneTool||zoneBusy||held||zoneTool.kind==="settlement"||zoneTool.shape==="polygon"||!p.every(n=>n>=0&&n<=1))return false;
    if(zoneTool.shape==="brush"&&zoneTool.strokes.length>=32){setZoneError("Save these strokes before painting more.");return false;}
    zoneDrag.current={start:p,points:[p]};return true;
  }
  function zoneMove(p:Pt){
    const g=zoneDrag.current;if(!g||!zoneTool)return;
    const point=clampZone(p);
    if(zoneTool.shape==="brush"){
      const last=g.points.at(-1)!;
      if(Math.hypot((point[0]-last[0])*W,(point[1]-last[1])*H)>Math.max(.5,zoneTool.brushWidth*Math.min(W,H)*.04)){
        if(g.points.length>=256){g.overflow=true;setZoneError("Stroke is too long. Release and use shorter strokes.");return;}
        g.points=[...g.points,point];
      }
    }else if(zoneTool.shape==="freehand"){const last=g.points.at(-1)!;if(g.points.length<128&&Math.hypot(point[0]-last[0],point[1]-last[1])>.001)g.points=[...g.points,point];}
    else if(zoneTool.shape==="rectangle"||zoneTool.shape==="ellipse")g.points=shapeRing(zoneTool.shape,g.start,point);
    updateZone({points:g.points});
  }
  function zoneEnd(p:Pt){const g=zoneDrag.current;if(!g)return;zoneMove(p);zoneDrag.current=null;
    if(paintingZone&&zoneTool){if(g.overflow){updateZone({points:[]});setZoneError("That stroke was too long and was not saved. Paint shorter strokes; earlier strokes are kept.");return;}updateZone({points:[],strokes:[...zoneTool.strokes,{points:g.points,width:zoneTool.brushWidth}]});}
  }
  async function saveQuickZone(render:boolean){
    if(!quickZoneValid||!blueprint.data||zoneBusy||!canDesign||fogOn)return;
    const zones=quickZones.map(zone=>({...zone,id:crypto.randomUUID()}));
    const rect=render?zoneContextFrame(zones.flatMap(z=>z.geometry),W,H):null;
    if(render&&(!rect||zones.some(z=>z.locked))){setZoneError("Choose an unlocked zone with a valid render frame.");return;}
    setZoneBusy(true);setZoneError("");
    try{
      const prior=blueprint.data;
      const saved=await saveBlueprint(map,{...prior,zones:[...prior.zones,...zones]},prior);
      qc.setQueryData(blueprintKey(map),saved);setZoneTool(null);setShowBlueprint(true);zoneDrag.current=null;
      if(render&&rect){setDetail({rect,entryId:null,repaint:true,zoneIds:zones.map(z=>z.id)});setCommandsOpen(false);}
      else toast.success(zones.length===1?"Instruction zone saved.":`${zones.length} painted instruction areas saved.`);
    }catch(e){setZoneError((e as Error).message);}finally{setZoneBusy(false);}
  }
  function openRender(){
    if(!canDesign||renderBlocked)return;
    setCommandsOpen(false);
    if(blank&&map.scale!=="world"){
      const landId=charted.find(f=>f.id===selected)?.id??null;
      switchAtlasView("all");
      setSelected(landId);
      setDrawOpen("paint");
    }else{
      setArtworkReviewOpen(true);
    }
  }
  function openWorldMask(group:WorldMaskGroup){
    if(!canDesign||designBlocked||fogOn||!drawImage||map.scale!=="world")return;
    switchAtlasView("all");setCommandsOpen(false);setWorldMaskOpen({group,camera:globeOpen?null:captureCamera(api.current)});
  }
  function openStamps(){
    if(map.scale==="world"){openWorldMask("biomes");return;}
    if(!canDesign||designBlocked||fogOn||!drawImage)return;
    switchAtlasView("all");
    setStampSession({original:map,image:drawImage,camera:globeOpen?null:captureCamera(api.current)});
  }
  function closeStamps(centre:CameraCentre|null){
    setStampSession(null);
    const viewport = api.current;
    if (centre && viewport && stampSession?.original.id===map.id && stampSession.original.image_path===map.image_path) {
      viewport.setView(centreCamera(centre,viewport.size()));
    }
  }
  async function saveStamps(items:StampPlacement[]){
    if(!stampSession||!canDesign||designBlocked||fogOn)throw Error("Reopen this map in edit mode to save stamps.");
    const added=await saveMapStamps(qc,stampSession.original,items);
    revealPersonalLayer(added[0].layer_id??ATLAS_UNLAYERED_OVERLAY);
    setPast(old=>[...old,...added.map(f=>({t:"create" as const,f}))].slice(-50));
    setFuture([]);
    toast.success(added.length===1?"Stamp saved":added.length+" stamps saved");
  }
  function openTerrainSculpt(entry:"brush"|"river"|"lake"="brush"){
    if(drawMinimized){toast.info("Return to the pending terrain render before sculpting.");return;}
    if(drawOpen)closeDrawing();
    elev.openSculpt(entry);
  }
  function openBorders(id:string|null){
    if(drawMinimized){toast.info("Return to the pending terrain render before changing borders.");return;}
    if(drawOpen)closeDrawing();
    switchAtlasView("all");setAreaSelection(null);setAreaBrowserOpen(false);setCommandsOpen(false);setSelected(id);setInspectorCollapsed(true);setBorderOpen(true);
  }
  const incorporatedChildren=new Set(visualUrl&&displayUrl===visualUrl?kids.filter(c=>visual?.childBasis?.[c.id]===childArtworkFingerprint(c)).map(c=>c.id):[]);
  const artworkKids=year===null&&!fogOn&&!hiddenLayers.has("atlas:child-artwork")&&!elev.colorsActive&&!sculpting?kids.filter(c=>!hiddenLayers.has("atlas:child-artwork:"+c.id)&&showChildArtworkOnParent(c,map)&&(!c.lore_entry_id||eligibleDraftIds.has(c.lore_entry_id))):[];
  const liveKids=artworkKids.filter(c=>!incorporatedChildren.has(c.id));
  const liveGlobe=useLiveGlobeArtwork(visual&&displayUrl===visualUrl?visual.path:map.image_path,liveKids,childOpacity,globeOpen&&!globeBlock,uncharted);
  const globeImage=globeOpen&&(uncharted||liveKids.length&&childOpacity>0)?liveGlobe.data??displayUrl:displayUrl;
  const layerPanelProps={projectId,layers,items:personalItems,hidden:personalHidden,onVisibility:selectPersonalLayers,disabled:taskBlocked||layersLoading||layersError,viewLabel:lens.label,fogActive:fogOn};
  return (
    <TooltipProvider delayDuration={300}>
      <div className={cn("atlas-v2 relative isolate flex h-full min-h-0 flex-col overflow-hidden",inspectorVisible&&"atlas-inspecting",mapFocusMode&&"atlas-focus-mode")}>
        {/* top bar */}
        <div inert={sculpting?true:undefined} className="atlas-v2-header relative z-40 flex shrink-0 min-w-0 items-center gap-1 border-b px-2 py-1.5 md:gap-2">
          {parent&&<Button variant="ghost" size="icon" title={"Back to "+parent.name} aria-label={"Back to "+parent.name} className="size-11 shrink-0" disabled={workspaceBlocked||animating||sculpting||!!zoneTool} onClick={toParent}><ArrowUpLeft className="size-5"/></Button>}
          <Popover><PopoverTrigger asChild><Button variant="ghost" title="Map hierarchy" aria-label={"Map hierarchy · "+map.name} className="h-11 min-w-0 flex-1 justify-between gap-1 px-2"><MapIcon className="h-4 w-4 shrink-0"/><span className="min-w-0 flex-1 text-left"><span className="block truncate text-sm font-semibold">{map.name}</span><span className="block truncate text-[10px] font-normal text-muted-foreground">{globeOpen?"Globe":map.scale==="world"?"Flat map":map.scale}{year!==null?" · "+formatYear(year,mapCal):""}</span></span><ChevronDown className="h-3 w-3 shrink-0"/></Button></PopoverTrigger><PopoverContent align="start" className="w-72 max-w-[calc(100vw-1rem)] max-h-[70dvh] overflow-y-auto space-y-2"><p className="eyebrow">Map hierarchy</p>{canDesign&&!fogOn&&<Button variant="secondary" className="w-full min-h-11" disabled={designBlocked} onClick={()=>{setCommandsOpen(false);setRenderManagerOpen(true);}}>Render manager</Button>}<Button asChild variant="outline" className="min-h-11 w-full justify-start"><Link to="/p/$projectId/atlas" params={{projectId}} onClick={e=>{if(workspaceBlocked&&!window.confirm("Leave current map drafts?"))e.preventDefault();}}>All maps</Link></Button><p className="text-xs text-muted-foreground">Open a parent or child map without returning to the catalog.</p>{chain.slice(0,-1).map(m=><Button key={m.id} variant="ghost" className="w-full justify-start truncate" disabled={workspaceBlocked||animating||sculpting} onClick={()=>{if(workspaceBlocked)return;void navigate({to:"/p/$projectId/atlas/$mapId",params:{projectId,mapId:m.id},search:{flat:true,year:destinationYear(m)}});}}>{m.name}</Button>)}<p className="font-medium text-sm">{map.name}{parent?" · "+map.calibration_status:""}</p>{mapView.grid&&parent&&coverageRef&&<p className="text-xs text-muted-foreground">Covers squares {coverageRef} of {parent.name}</p>}{!fogOn&&childrenOf(maps,map.id).filter(m=>!m.lore_entry_id||featureAtDate({lore_entry_id:m.lore_entry_id})).map(m=><Button key={m.id} variant="outline" className="w-full justify-start truncate" onClick={()=>{if((elev.drafts.elevation||elev.drafts.water||draft.length||editGeom)&&!window.confirm("Leave unsaved map drafts?"))return;enter(m);}}>{m.name} · {m.scale}</Button>)}</PopoverContent></Popover>
          {isWorldMap&&<Button type="button" size="icon" variant="ghost" aria-label={globeOpen?"Switch to flat map":"Switch to globe"} title={globeOpen?"Flat map":"Globe"} aria-pressed={globeOpen} disabled={workspaceBlocked} className="size-11 shrink-0" onClick={toggleGlobe}>{globeOpen?<MapIcon className="size-5"/>:<Globe2 className="size-5"/>}</Button>}

          <Button type="button" size="icon" variant="ghost" aria-label={mapFocusMode?"Exit full screen map":"Full screen map"} title={mapFocusMode?"Exit full screen map":"Full screen map"} aria-pressed={mapFocusMode} className="size-10 shrink-0" onClick={()=>{setMapFocusMode(v=>!v);setCommandsOpen(false);setInspectorCollapsed(true);}}>{mapFocusMode?<Minimize className="size-4"/>:<Maximize className="size-4"/>}</Button>
          <Popover>
            <PopoverTrigger asChild><Button variant="ghost" size="icon" disabled={workspaceBlocked} aria-label="Era" className={cn("h-11 w-11 shrink-0 shadow-panel", year !== null && "ring-1 ring-primary")}><CalendarRange className="h-4 w-4" /></Button></PopoverTrigger>
            <PopoverContent align="end" className="w-72">
              <p className="eyebrow">Historical era</p>
              <p className="mt-1 text-sm">{mapRealmName??(realmIds.length<=1?"Project calendar":"Calendar not assigned")}{mapCal?" · "+mapCal.name:""}</p>
               <p className="mt-1 text-sm">{year === null ? "Showing all periods" : <>Showing <b>{formatYear(year,mapCal)}</b></>}</p>
               {!chronologyReady&&<p className="mt-2 text-xs text-destructive">{chronology.isError?"Calendar context could not be loaded.":"Resolve the map’s world before using historical dates."}</p>}
              <Slider className="mt-4" disabled={!chronologyReady} value={[year ?? minY]} min={minY} max={maxY} step={1} onValueChange={([v]) => setYear(v)} onValueCommit={([v])=>shareYear(v)} />
              <div className="mt-3 flex gap-2"><input className="h-9 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-sm" disabled={!chronologyReady} value={yearText} placeholder={mapCal?.year_format==="gregorian"?"1200 BC":"Local year"} onChange={e=>setYearText(e.target.value)} onBlur={applyYearText} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();e.currentTarget.blur();}}}/>
                <Button size="sm" variant="ghost" onClick={() => {setYear(null);shareYear(null);}}>All time</Button></div>
              <p className="mt-3 text-xs text-muted-foreground">Dates belong to this map’s calendar. Linked lore dates are converted using saved temporal anchors. A connected destination receives its equivalent whole year; unaligned or fractional dates open without a historical filter. Undated records remain visible.</p>
               {year!==null&&mapRealm&&chronologyReady&&<div className="mt-3 flex flex-wrap gap-1.5"><Button asChild size="sm" variant="outline"><Link to="/p/$projectId/timeline" params={{projectId}} search={{realm:mapRealm,year,view:"compare"}}>Timeline</Link></Button><Button asChild size="sm" variant="outline"><Link to="/p/$projectId/relationships" params={{projectId}} search={{realm:mapRealm,year}}>Relationships</Link></Button></div>}
            </PopoverContent>
          </Popover>
          <Popover open={displayOpen} onOpenChange={setDisplayOpen}>
            <PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label="Map layers and display" title="Layers & display" className="h-11 w-11 shrink-0 shadow-panel"><Layers className="h-4 w-4" /></Button></PopoverTrigger>
            <PopoverContent align="end" className="max-h-[min(75dvh,var(--radix-popover-content-available-height))] w-96 max-w-[calc(100vw-1rem)] overflow-y-auto p-2"><div role="group" aria-label="Display sections" className="grid grid-cols-3 gap-1 mb-3">{(["layers","personal","legend"] as const).map(t=><Button key={t} size="sm" variant={displayTab===t?"secondary":"ghost"} aria-pressed={displayTab===t} onClick={()=>setDisplayTab(t)}>{t==="layers"?"Overlays":t==="personal"?"Surface & sky":"Legend"}</Button>)}</div>{displayTab==="layers"?<>{!fogOn&&(!globeOpen||blank&&!visual)&&<ArtworkDisplayOptions water={globeOpen?undefined:paintedWater} shading={!globeOpen&&hasFinishedArtwork?showArtworkShading:undefined} uncharted={mapView.uncharted!==false} showUncharted={blank&&!visual} onChange={setMapView}/>}<LayerPanel {...layerPanelProps} globe={globeOpen} canEdit={canReadSecrets&&mode==="edit"}/></>:displayTab==="personal"?globeOpen?(globeBlock?<p className="text-xs">{globeBlock}</p>:<div ref={setGlobeDisplayHost}/>):<div className="space-y-3"><AtlasViewBar compact current={currentAtlasView} onChange={switchAtlasView} drafts={elev.drafts} toolsOpen={commandsOpen&&group==="terrain"} onTools={()=>{setDisplayOpen(false);if(group==="terrain"&&commandsOpen)setCommandsOpen(false);else switchAtlasView(currentAtlasView);}}/><ViewOptions embedded view={mapView} onChange={setMapView} grid={grid} cellKm={spanKm?spanKm/grid.cols:null} parentName={parent?.name??null} reducedMotion={reducedMotion} indoors={indoors}/></div>:<MapLegend embedded features={visible.filter(f=>!isFog(f))} layers={layers} fogOn={fogOn}/>}</PopoverContent>
          </Popover>
          <Popover>
            <PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label="Map settings" className="h-11 w-11 shrink-0 shadow-panel"><Settings2 className="h-4 w-4" /></Button></PopoverTrigger>
            <PopoverContent align="end" className="max-h-[75dvh] w-72 max-w-[calc(100vw-1rem)] space-y-1 overflow-y-auto p-2">
              <div className="grid grid-cols-3 gap-1 border-b pb-2" aria-label="Jump to">
                <Link to="/p/$projectId" params={{ projectId }} className="rounded px-2 py-2 text-center text-xs hover:bg-accent">Overview</Link>
                <Link to="/p/$projectId/lore" params={{ projectId }} className="rounded px-2 py-2 text-center text-xs hover:bg-accent">Lore</Link>
                <Link to="/p/$projectId/write" params={{ projectId }} className="rounded px-2 py-2 text-center text-xs hover:bg-accent">Write</Link>
              </div>
              <FieldGuideButton variant="sheet" chapter="atlas" className="w-full" />
              <Link to="/p/$projectId/atlas/import" params={{ projectId }} search={{ mapId: map.id, parent: undefined }} className="block rounded px-3 py-2 text-sm hover:bg-accent">Position, calibrate & details</Link>
              <Link to="/p/$projectId/atlas/import" params={{ projectId }} search={{ parent: map.id, mapId: undefined }} className="block rounded px-3 py-2 text-sm hover:bg-accent">Import a more detailed map inside this one</Link>
              {parent && <>
                {inherited.length>0&&canReadSecrets&&mode==="edit"&&<Button className="min-h-11 w-full justify-start whitespace-normal" variant="ghost" disabled={workspaceBlocked} onClick={()=>{setInheritChosen([]);setInheritReviewOpen(true);}}>Review inherited placements</Button>}
              </>}
              <Button variant="ghost" className="w-full min-h-11 justify-start" disabled={taskBlocked} onClick={()=>openAtlasTask({kind:"setup"})}>Map setup &amp; scale</Button>
              <button onClick={() => setConfirmDelete(true)} className="block w-full rounded px-3 py-2 text-left text-sm text-destructive hover:bg-accent">Delete this map…</button>
              {map.lore_entry_id && <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: map.lore_entry_id }} className="block rounded px-3 py-2 text-sm hover:bg-accent">Open {lore.find((e) => e.id === map.lore_entry_id)?.name ?? "place"} lore</Link>}
            </PopoverContent>
          </Popover>
        </div>

        {!sculpting&&!fogOn&&<div className="atlas-area-strip flex shrink-0 min-w-0 items-center gap-1 border-b bg-card px-2 py-0.5">
          <Button size="sm" variant="outline" className="min-h-9 shrink-0" disabled={!areaNavigationReady||tool!=="select"} onClick={()=>setAreaBrowserOpen(true)}><MapPin className="size-4"/>Areas</Button>
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{activeArea?.name??(parent?parent.name+" / "+map.name:"Tap a geographic area to open or render it")}</span>
          {globeOpen&&<Button variant="ghost" size="sm" className="min-h-9 shrink-0" disabled={workspaceBlocked} onClick={()=>chooseGlobePanel("journey")}>Ruler</Button>}
          {canDesign&&<Button variant="ghost" size="sm" className="min-h-9 shrink-0" disabled={designBlocked||!drawImage||!!zoneTool} onClick={selectCustomArea}>Custom area</Button>}
        </div>}
        {canDesign&&!sculpting&&<AtlasBuildToolbar onRender={()=>{setCommandsOpen(false);renderAreaAction();}} disabled={renderBlocked||!!zoneTool} disabledReason={blank&&!charted.length?"Draw and save a landmass first.":fogOn?"Hide fog to render terrain.":!drawImage?"Waiting for map artwork.":designBlocked?"Finish current map edits before rendering.":undefined}>
          {isWorldMap&&!map.parent_map_id&&<Button size="sm" variant="outline" className="min-h-10 shrink-0 px-2 text-xs" disabled={designBlocked||fogOn||!drawImage||!continentDrawing} title={!continentDrawing?"Use a 2:1 world map to draw continents":undefined} onClick={()=>{switchAtlasView("all");setCommandsOpen(false);setSelected(null);setDrawOpen(true);}}>Draw continents</Button>}
          {(isWorldMap||mapBorderKind(map.scale))&&<Button size="sm" variant="outline" className="min-h-10 shrink-0 px-2 text-xs" aria-label={"Divide map · "+divideMapLabel(map.scale)} disabled={designBlocked||fogOn||!!zoneTool} onClick={()=>openBorders(selected??activeArea?.features.find(f=>f.kind==="area")?.id??null)}>{divideMapLabel(map.scale)}</Button>}
          <Button size="sm" variant={zoneTool?"secondary":"outline"} className="min-h-10 shrink-0 px-2 text-xs" disabled={zoneBusy||(!zoneTool&&(designBlocked||fogOn||!drawImage||blueprint.isPending||blueprint.isError))} onClick={zoneTool?closeZone:()=>startZone()}>Place &amp; draw</Button>
          <Button size="sm" variant="ghost" className="min-h-10 shrink-0 px-2 text-xs" disabled={designBlocked||fogOn||!drawImage} onClick={()=>{setCommandsOpen(false);setBlueprintOpen(true);}}>Render instructions</Button>
          {renderZones.length>0&&<Button size="sm" variant={showBlueprint?"secondary":"ghost"} className="min-h-10 shrink-0 px-2 text-xs" onClick={()=>setShowBlueprint(v=>!v)}>{showBlueprint?"Hide zones":"Show zones"}</Button>}
          {!localInterior&&<Button size="sm" variant={tool==="detail"&&repaintSelection?"secondary":"ghost"}
            className="min-h-10 shrink-0 px-2 text-xs" disabled={renderBlocked}
            onClick={()=>{switchAtlasView("all");setCommandsOpen(false);setTool("detail");setRepaintSelection(true);}}>Re-render area</Button>}
          {!isWorldMap&&!localInterior&&<Button size="sm" variant="ghost" className="min-h-10 shrink-0 px-2 text-xs" disabled={!!zoneTool||designBlocked||fogOn||!drawImage||blueprint.isPending||blueprint.isError} onClick={()=>startZone("land")}>Land &amp; Ocean</Button>}
          {isWorldMap?<>{WORLD_MASK_GROUPS.map(g=><Button key={g.id} size="sm" variant="ghost" className="min-h-10 shrink-0 px-2 text-xs" disabled={designBlocked||fogOn||!drawImage} onClick={()=>openWorldMask(g.id)}>{g.label}</Button>)}<Button size="sm" variant={showWorldMasks?"secondary":"ghost"} className="min-h-10 shrink-0 px-2 text-xs" aria-pressed={showWorldMasks} onClick={()=>setShowWorldMasks(v=>!v)}>{showWorldMasks?"Hide masks":"Show masks"}</Button></>:<>

          {blank&&charted.length>0&&<Button size="sm" variant="ghost" className="min-h-10 px-1.5 text-xs" disabled={designBlocked||fogOn||!drawImage} onClick={()=>{switchAtlasView("all");setDrawOpen("paint");}}>Textures</Button>}
          <Button size="sm" variant="ghost" className="min-h-10 px-1.5 text-xs" disabled={designBlocked||fogOn||!url||(blank&&!charted.length)} onClick={()=>openTerrainSculpt()}>Sculpt</Button>
          {!localInterior&&<Button size="sm" variant="ghost" className="min-h-10 px-1.5 text-xs" disabled={designBlocked||fogOn||!url||(blank&&!charted.length)} onClick={()=>openTerrainSculpt("river")}>River</Button>}
          {!localInterior&&<Button size="sm" variant="ghost" className="min-h-10 px-1.5 text-xs" disabled={designBlocked||fogOn||!url||(blank&&!charted.length)} onClick={()=>openTerrainSculpt("lake")}>Water</Button>}
          <Button size="sm" variant="ghost" className="min-h-10 px-1.5 text-xs" disabled={designBlocked||fogOn||!drawImage} onClick={openStamps}>Stamps</Button></>}

          <Button size="sm" variant="ghost" className="min-h-10 px-1.5 text-xs" disabled={designBlocked} onClick={()=>{switchAtlasView("all");setGroup("place");setCommandsOpen(true);}}>Place lore</Button>
          <CommitLore map={map} maps={maps} features={savedFeatures} layers={layers} lore={lore} open={commitOpen} onOpenChange={v=>{if(v)setCommandsOpen(false);setCommitOpen(v);}} disabled={designBlocked||fogOn||!url}/>
        </AtlasBuildToolbar>}
        {canDesign&&isWorldMap&&worldMaskOpen&&drawImage&&<WorldMaskStudio spanKm={spanKm} originalUrl={url} coast={maskCoast} coastLoading={maskCoastLoading} coastError={maskCoastError} waterUnder={elev.placementWaterUnder} map={map} imageUrl={drawImage} features={savedFeatures} layers={layers} lore={eligibleDraftLore} initialGroup={worldMaskOpen.group} initialCamera={worldMaskOpen.camera} onClose={()=>setWorldMaskOpen(null)} onLand={()=>{setWorldMaskOpen(null);if(blank)setDrawOpen(true);else void outlineLand().then(()=>openBorders(selected)).catch(e=>toast.error((e as Error).message));}} onSculpt={()=>{setWorldMaskOpen(null);openTerrainSculpt();}} onRiver={()=>{setWorldMaskOpen(null);openTerrainSculpt("river");}} onLake={()=>{setWorldMaskOpen(null);openTerrainSculpt("lake");}} onRender={()=>{setWorldMaskOpen(null);openRender();}}/>}
        {stampSession&&<AtlasStampStudio map={map} spanKm={spanKm} imageUrl={drawImage??stampSession.image}
          placementHeight={elev.placementHeight} initialCamera={stampSession.camera}
          linked={fogOn?undefined:{parents:visibleParents.filter(f=>!f.is_secret),children:visibleChildren.filter(f=>!f.is_secret),layers:layerById}}
          under={<>{continentDrawing&&charted.length>0&&!fogOn&&<ChartedLand originalUrl={url} features={charted} rendered={visual?.terrain}/>}{elev.placementUnder}{elev.placementWaterUnder}</>}
          existing={visible.filter(f=>f.kind==="marker"&&!f.is_secret&&!!stampInfo(f.style?.icon))}
          onSave={saveStamps} onClose={closeStamps}/>}
        {canDesign&&continentDrawing&&drawOpen&&surveyReady&&!featsError&&<DrawWorld spanKm={spanKm} originalUrl={url} coastOnly={isWorldMap} startPainting={drawOpen==="paint"} relief={elev.placementUnder||elev.placementWaterUnder?<>{elev.placementUnder}{elev.placementWaterUnder}</>:null} map={map} features={savedFeatures} layers={layers} lore={lore} imageUrl={drawImage} selectedId={selected} onClose={closeDrawing} onMinimizedChange={setDrawMinimized} onBorders={openBorders} onSculpt={fogOn?undefined:openTerrainSculpt}/>}
        {canDesign&&<BorderPlanner spanKm={spanKm} open={borderOpen} onOpenChange={setBorderOpen} map={map} features={features} visible={visible} lore={lore}
          layers={layers} relationships={relationships} hiddenLayers={hiddenLayers} selectedId={selected} imageUrl={drawImage} parentMap={parent??undefined} parentFeatures={parentFeats}
          rivers={blank?charted.flatMap(f=>{
            const strokes=readDrawing(f)?.strokes??[];
            return strokes.filter((s,i)=>s.brush==="river"&&!strokes.slice(i+1).some(t=>t.brush==="erase")).map(s=>s.points);
          }):elev.staleTerrain?undefined:elev.borderRivers?.map(r=>r.pts)}
          onTraceContinents={blank?()=>setDrawOpen(true):()=>{void outlineLand().then(()=>setBorderOpen(true)).catch(e=>toast.error((e as Error).message));}}
          onSaved={id=>{setSelected(null);setAreaSelection(null);setCommandsOpen(false);setInspectorCollapsed(true);toast.info("Tap a new division or open Areas to render it.");}}/>}
        <div className="atlas-v2-stage relative min-h-0 flex-1 overflow-hidden">
          <Dialog open={surveyOpen} onOpenChange={setSurveyOpen}><DialogContent className="max-w-2xl max-h-[85dvh] overflow-y-auto"><DialogTitle>Atlas survey & journey planner</DialogTitle><DialogDescription>Explore mapped lore and recorded route connections.</DialogDescription><AtlasSurvey key={map.id+":"+year+":"+lensId+":"+surveyTab} initialTab={surveyTab} onTerrain={canReadSecrets&&mode==="edit"&&!fogOn?request=>{if(workspaceBlocked)return;setSurveyOpen(false);switchAtlasView("planning");elev.openRoutePlanning(request);}:undefined} onGlobe={isWorldMap&&!fogOn?()=>{if(workspaceBlocked)return;setSurveyOpen(false);setLensId("all");setGroup("select");setToolRaw("select");setCommandsOpen(false);setSelected(null);setGlobePanel("journey");setGlobeOpen(true);}:undefined} networkPlanner={canReadSecrets&&mode==="edit"?<CrossMapJourneys projectId={projectId} maps={maps} initialOpen initialMapId={map.id} initialYear={year}/>:undefined} projectId={projectId} map={map} entries={historicalLore} livingRealmId={mapRealm} calendar={mapCal} sourceDateLabels={Object.fromEntries(permittedLore.filter(e=>e.start_year!=null).map(e=>[e.id,formatYear(e.start_year!,calendarForRealm(chronology.data?.calendars??[],e.realm_id))+" · "+(chronology.data?.realms.find(r=>r.id===e.realm_id)?.name??"Local calendar")]))} features={visible.filter(f=>!isFog(f)&&(!fogOn||mode!=="view"||f.geometry.every(p=>isRevealed(p,reveals))))} relationships={historicalRelationships} year={year} spanKm={spanKm??null} aspect={H/W} onFocus={id=>{const f=visible.find(x=>x.id===id);if(!f||!f.geometry.length)return;setSurveyOpen(false);if(globeOpen)switchAtlasView("all");setTool("select");setCommandsOpen(false);setNewId(null);setSelected(id);requestAnimationFrame(()=>api.current?.focus(anchorOf(f),3));}}/></DialogContent></Dialog>
          <Dialog open={habitatOpen} onOpenChange={setHabitatOpen}><DialogContent className="max-w-lg max-h-[85dvh] overflow-y-auto"><DialogTitle>Place plants &amp; creatures by habitat</DialogTitle><DialogDescription>Review candidate locations before adding markers.</DialogDescription><HabitatPlacement entries={draftEntries.filter(e=>permittedLore.some(l=>l.id===e.id&&!l.is_secret&&isCanonical(l.properties)&&featureAtDate({lore_entry_id:l.id},false)))} areas={draftAreas.filter(a=>visible.some(f=>f.id===a.id&&!f.is_secret&&!!f.layer_id&&!isFog(f)&&(!f.lore_entry_id||permittedLore.some(l=>l.id===f.lore_entry_id&&!l.is_secret&&isCanonical(l.properties)))))} placed={placedIds} onReview={(es,as)=>{setHabitatOpen(false);setCommandsOpen(false);sugg.placeHabitats(es,as,placedIds);}}/></DialogContent></Dialog>
          <Dialog open={setupOpen} onOpenChange={setSetupOpen}><DialogContent className="max-w-xl max-h-[85dvh] overflow-y-auto"><DialogTitle>Map setup &amp; readiness</DialogTitle><DialogDescription>Check the foundations before generating or analysing geography.</DialogDescription><AtlasSetup status={atlasSetupStatus({scale:spanKm??null,latitudeKnown:elev.latKnown,terrainKnown:!!elev.model,loading:elev.terrainLoading,error:elev.terrainReadError,stale:elev.staleTerrain,drafts:elev.drafts,nested:!!parent,calibrated:map.calibration_status==="calibrated"})} canEdit={canReadSecrets&&mode==="edit"} onAction={openAtlasTask} onPosition={()=>{if((elev.drafts.elevation||elev.drafts.water)&&!window.confirm("Leave unsaved map drafts?"))return;setSetupOpen(false);void navigate({to:"/p/$projectId/atlas/import",params:{projectId},search:{mapId:map.id}});}} scaleEditor={<WorldSize projectId={projectId} map={map} maps={maps}/>}/>{canReadSecrets&&<AtlasLayerReadiness review={elev.layerReview} loading={elev.terrainLoading} error={elev.terrainReadError}/>}</DialogContent></Dialog>

        {!globeOpen&&lensId === "fog" && !layers.some((l) => l.category === "fog") && mode === "edit" && (
          <div className="absolute inset-x-0 top-3 z-20 flex justify-center"><span className="rounded-full bg-popover/95 px-3 py-1.5 text-xs shadow-panel">No fog layer yet — add a “Fog of war” layer from the Layers menu, then draw areas to reveal them.</span></div>
        )}
        


        {!sculpting&&!globeOpen&&mapView.metricGrid&&tool!=="measure"&&<div role="status" aria-label="Measured grid dimensions" className="pointer-events-none absolute top-2 left-2 z-20 max-w-[70%] rounded-md bg-popover/90 px-2 py-1 text-xs font-medium shadow-panel">{!measuredGridStep?"Set map scale to measure grid":metricPlan?.status==="dense"?"Zoom in for "+measureLength(measuredGridStep)+" squares":measureLength(measuredGridStep)+" × "+measureLength(measuredGridStep)+" grid"}{isWorldMap?" · projected":""}</div>}
        {!sculpting&&!globeOpen&&tool==="measure"&&<MeasureReadout mode={measureMode} points={measurePoints} hover={measureHover} spanKm={spanKm} W={W} H={H} projected={isWorldMap} onClear={()=>{setMeasurePoints([]);setMeasureHover(null);}} onClose={()=>setTool("select")}/>}
        {!sculpting&&!globeOpen&&mapView.grid && gridCell && <div role="status" aria-label="Grid square" className="grid-readout pointer-events-none absolute bottom-[7.5rem] left-2 z-20 max-w-[45vw] truncate rounded-md bg-popover/90 px-2.5 py-1.5 text-xs font-semibold tabular-nums shadow-panel md:left-3">{gridCell}</div>}

        <div className={cn("atlas-map-frame",sculpting&&"atlas-sculpt-active",globeOpen&&"invisible pointer-events-none")} aria-hidden={globeOpen} inert={globeOpen?true:undefined}>
          <div className="relative size-full min-h-0 min-w-0 atlas-live-map" inert={sculpting?true:undefined}>
          <MapViewport ref={api} artworkKey={map.updated_at+"|"+(displayUrl===visualUrl&&visual?visual.path:map.image_path)} brushMode={sculpting} imageUrl={displayUrl} W={W} H={H} animating={animating} under={<>{uncharted&&!sculpting&&<UnchartedBackground width={W}/>} {continentDrawing&&charted.length>0&&!fogOn&&<ChartedLand originalUrl={url} features={charted} rendered={displayUrl===visualUrl?visual?.terrain:undefined}/>}{!sculpting&&(showArtworkShading||placementGuideActive)&&elev.placementUnder}{elev.placementWaterUnder}{!sculpting&&elev.under}{showShore&&!sculpting&&maskCoast&&mapPaint.some(m=>m.meta.type==="coastal-sand")&&<SandyCoastPreview coast={maskCoast} masks={mapPaint} width={W} height={H} spanKm={spanKm}/>}</>} behind={parent ? <ParentContext parent={parent} map={map} W={W} H={H} /> : null} initialView={initialView} onViewChange={onViewChange} onTap={onTap} onDoubleTap={onDoubleTap}
            placementMode={libraryPlacing} singleTapMode={elev.editActive||!!zoneTool||tool==="detail"||tool==="measure"} onHover={libraryPlacing || mapView.grid || !!elev.placementUnder || tool==="measure" ? (p) => { heightProbe.current?.read(p); if (libraryPlacing) setHoverPoint(p); if (mapView.grid && p) readCell(p); if(tool==="measure"&&measurePoints.length===1)setMeasureHover(p&&validMeasurePoint(p)?p:null); } : undefined}
            onObjectStart={tool==="measure"?undefined:zoneTool?zoneStart:startMarkerDrag} onObjectMove={zoneTool?zoneMove:moveMarker} onObjectEnd={zoneTool?zoneEnd:endMarkerDrag} onObjectCancel={zoneTool?()=>{zoneDrag.current=null;if(paintingZone)updateZone({points:[]});}:cancelMarkerEdit}
            cursor={zoneTool||elev.editActive || tool !== "select" ? "crosshair" : "grab"}
            overlay={<>{artworkKids.filter(c=>!incorporatedChildren.has(c.id)).sort((a,b)=>{const A=transformOf(a)!,B=transformOf(b)!;return Math.abs(B[0]*B[4]-B[1]*B[3])-Math.abs(A[0]*A[4]-A[1]*A[3]);}).map(c=><ChildInset key={c.id} map={c} m={transformOf(c)!} W={W} H={H} opacity={childOpacity}/>)}{canDesign&&(showBlueprint||!!zoneTool)&&!fogOn&&!sculpting&&<BlueprintOutlines zones={renderZones} W={W} H={H}/>}
            {zoneTool&&paintingZone&&<g pointerEvents="none" opacity={.48}>{[...zoneTool.strokes,...(quickZonePoints.length?[{points:quickZonePoints,width:zoneTool.brushWidth}]:[])].map((stroke,i)=>stroke.points.length===1?<circle key={i} cx={stroke.points[0][0]*W} cy={stroke.points[0][1]*H} r={stroke.width*Math.min(W,H)/2} fill="#f0abfc"/>:<polyline key={i} points={stroke.points.map(([x,y])=>x*W+","+y*H).join(" ")} fill="none" stroke="#f0abfc" strokeWidth={stroke.width*Math.min(W,H)} strokeLinecap="round" strokeLinejoin="round"/>)}</g>}
            {zoneTool&&!paintingZone&&quickZonePoints.length>0&&<g pointerEvents="none">{quickZonePoints.length===1?<circle cx={quickZonePoints[0][0]*W} cy={quickZonePoints[0][1]*H} r={4/Math.max(view?.k??1,.01)} fill="#f0abfc"/>:<polygon points={quickZonePoints.map(([x,y])=>x*W+","+y*H).join(" ")} fill="#f0abfc" fillOpacity=".23" stroke="#f0abfc" strokeWidth="2" vectorEffect="non-scaling-stroke"/>}</g>}
            {activeArea&&areaNavigationReady&&activeArea.scale==="settlement"&&activeArea.frame&&<rect x={activeArea.frame.x0*W} y={activeArea.frame.y0*H} width={(activeArea.frame.x1-activeArea.frame.x0)*W} height={(activeArea.frame.y1-activeArea.frame.y0)*H} stroke="#f8d99a" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" fill="#f8d99a" fillOpacity=".07" pointerEvents="none"/>}
            {activeArea&&areaNavigationReady&&activeArea.rings.map((ring,i)=><polygon key={i} points={ring.map(([x,y])=>x*W+","+y*H).join(" ")} fill="#f8d99a" fillOpacity=".10" stroke="#f8d99a" strokeWidth="2.5" vectorEffect="non-scaling-stroke" pointerEvents="none"/>)}
            {placementFootprint?.inside&&<polygon fill="#f5d0fe" fillOpacity=".18" stroke="#f0abfc" strokeWidth="2" strokeDasharray="5 3" vectorEffect="non-scaling-stroke" points={placementFootprint.geometry.map(([x,y])=>x*W+","+y*H).join(" ")}/> }
            <Overlay spanKm={spanKm??spanForScale(map.scale)} placementPreview={libraryPlacing && placementPoint && placementPoint.every((n) => n >= 0 && n <= 1) ? { point: placementPoint, path: tokenPath(libraryEntry.properties) ?? bannerPath(libraryEntry.properties), token: !!tokenPath(libraryEntry.properties), type:libraryEntry.type, name: libraryEntry.name } : null} suppressAreaFills={!showArtworkShading||elev.colorsActive||sculpting} kidBannerOf={(c) => bannerPath(lore.find((e) => e.id === c.lore_entry_id)?.properties)} bannerPathOf={(f) => bannerPath(groupOf(f)?.properties ?? lore.find((e) => e.id === f.lore_entry_id)?.properties)} tokenPathOf={(f) => tokenPath(lore.find((e) => e.id === f.lore_entry_id)?.properties)} typeOf={(f) => lore.find((e) => e.id === f.lore_entry_id)?.type} realmColorOf={(f) => { const r = groupOf(f); return r ? realmColor(r) : biomeColorOf(lore.find((e) => e.id === f.lore_entry_id)?.properties as Property[] | undefined); }} resourcesFor={resourcesFor} features={visible.map(f => markerPreview?.id === f.id ? markerPreview : f)} layers={layerById} fog={fogOn ? { reveals, opaque: mode === "view" } : null} nameOf={nameOf} selected={claim?.[0] ?? selected} kids={showChildren&&!(fogOn&&mode==="view") ? kids : []} fitK={fitK}
              grid={mapView.grid ? grid : null} visibleRect={visibleRect} parentGrid={parentGridLines}
              draft={draft} tool={tool} ghosts={sugg.drafts} inherited={visibleParents} fromChildren={visibleChildren} parentName={parent?.name ?? ""} detailRect={detail?.rect ?? null} editGeom={tool === "edit" ? editGeom : null} setEditGeom={setEditGeom} editId={selected} editVertex={editVertex} onEditVertex={setEditVertex} originalOutline={showOriginalOutline&&editGeom?selectedF?.geometry:undefined} />{isWorldMap&&showWorldMasks&&!fogOn&&<WorldMaskOverlay coast={maskCoast} masks={mapPaint.map(m=>({...m,name:lore.find(e=>e.id===m.loreId)?.name??m.name}))} all/>}{!sculpting&&mapView.metricGrid&&spanKm&&measuredGridStep&&<MetricGridOverlay spanKm={spanKm} stepKm={measuredGridStep} visible={visibleRect}/>}
              {!sculpting&&tool==="measure"&&<MeasureOverlay mode={measureMode} points={measurePoints} hover={measureHover} spanKm={spanKm}/>}</>} />
          {!sculpting&&elev.placementUnder && <ElevationReadout ref={heightProbe} sample={elev.placementHeight}/>}
          {!sculpting&&!globeOpen&&spanKm&&view&&<ScaleBar spanKm={spanKm} W={W} k={view.k} equatorial={isWorldMap}/>}
          {!sculpting&&skyOn && <SkyLayer api={api} W={W} H={H} spanKm={skySpan} seed={skySeed} regions={weatherRegions} latitudes={latitudes} atmosphere={skyAtmosphere} clouds={mapView.clouds} birds={mapView.birds} weather={mapView.weather} />}
          </div>
          {elev.sculptor}
        </div>

        {globeOpen&&<div className="atlas-map-frame atlas-globe-frame">{globeBlock?<div className="grid size-full place-items-center p-6 text-center"><div className="space-y-3"><p role="status" className="text-sm text-muted-foreground">{globeBlock}</p><Button variant="outline" onClick={()=>switchAtlasView("all")}>Open flat map</Button></div></div>:<GlobePreview key={(displayUrl===visualUrl?visual?.path:map.image_path)+(liveGlobe.data&&globeImage===liveGlobe.data?":children:"+liveKids.map(c=>childArtworkFingerprint(c)).join("|")+":"+childOpacity:"")} embedded onAreaTap={globeAreaTap} focusArea={areaFocus} selectedAreaRings={activeArea?.rings} displayHost={globeDisplayHost} controlledPanel={globePanel} onPanelChange={chooseGlobePanel} imageUrl={globeImage} imageError={imageError} reducedMotion={reducedMotion} places={globePlaces} regions={globeRegions} terrain={globeTerrain} terrainLoading={elev.terrainLoading} terrainReadError={elev.terrainReadError} spanKm={spanKm} staleTerrain={elev.staleTerrain} onOpenTerrain={()=>switchAtlasView("elevation")}/>}</div>}
        {zoneTool&&canDesign&&!globeOpen&&<div className="atlas-zone-panel"><AtlasZoneComposer draft={zoneTool} scale={map.scale} span={spanKm} towns={allZoneTowns.map(t=>({id:t.id,name:t.name,placed:zoneTowns.some(e=>e.id===t.id)}))} loreChoices={zoneLoreChoices} onChooseTown={chooseZoneTown} valid={quickZoneValid} busy={zoneBusy} error={zoneError||brushRings.error||(zoneLimit?"This map’s 40-zone limit would be exceeded. Use fewer strokes or remove old zones.":"")||(zoneTool.kind==="settlement"&&zoneTool.loreId&&!zoneTownBox?.inside?"Set the physical size in lore and verify the town's location.":blueprint.data&&blueprint.data.zones.length>=40?"This map has 40 zones. Open Render instructions to remove one or render a child.":"")} onChange={updateZone} onReset={()=>updateZone({points:[],strokes:[],...(zoneTool.kind==="settlement"?{loreId:""}:{})})} onClose={closeZone} onSave={saveQuickZone}/></div>}
        {activeArea&&areaNavigationReady&&tool==="select"&&!commandsOpen&&!selectedF&&<div className="atlas-area-card"><AtlasAreaCard key={activeArea.id} area={activeArea} parent={map} choices={areaChoices} spanKm={spanKm} canRender={canDesign&&!designBlocked&&!!drawImage}
          onSelect={a=>selectArea(a,areaChoices,areaSelection?.point,visible.filter(f=>areaSelection?.objects.includes(f.id)))} onClose={()=>setAreaSelection(null)}
          onRender={a=>{if(a.target)renderTarget(a.target);}} onOpen={enter} onBlend={c=>{setAreaSelection(null);setBlendChildId(c.id);}}
          onInspect={activeArea.features.length?()=>inspectArea(activeArea):undefined}
          onObjects={areaSelection&&areaSelection.objects.length>1&&!globeOpen?()=>{const objects=areaSelection.objects.flatMap(id=>{const f=visible.find(f=>f.id===id);return f?[f]:[];});if(objects.length){setAreaSelection(null);setPicker({items:objects.slice(0,8),at:areaSelection.point??[.5,.5]});}}:undefined}/></div>}
        <Dialog open={areaBrowserOpen} onOpenChange={setAreaBrowserOpen}><DialogContent className="max-w-lg max-h-[85dvh] overflow-y-auto"><DialogTitle>Areas in {map.name}</DialogTitle><DialogDescription>Choose an existing area, even a tiny island, without changing its geography.</DialogDescription><AtlasAreaList areas={areaItems} parent={map} onSelect={selectListedArea} onCustom={canDesign&&!designBlocked&&!!drawImage?selectCustomArea:undefined} onCurrent={canDesign&&!renderBlocked?()=>{setAreaBrowserOpen(false);openRender();}:undefined} onDivide={canDesign&&!designBlocked&&!fogOn&&(isWorldMap||mapBorderKind(map.scale))?()=>openBorders(null):undefined} onManager={canDesign&&!designBlocked?()=>{setAreaBrowserOpen(false);setRenderManagerOpen(true);}:undefined}/></DialogContent></Dialog>
        {canDesign&&blendChild&&<Dialog open={!!blendChildId} onOpenChange={v=>{if(!v)setBlendChildId(null);}}><DialogContent className="max-w-3xl max-h-[85dvh] overflow-y-auto"><DialogTitle>Blend {blendChild.name} into {map.name}</DialogTitle><DialogDescription>Review parent artwork with the calibrated child. Neither geography nor the child image is overwritten.</DialogDescription><ParentArtworkReview key={blendChild.id} parent={map} child={blendChild}/></DialogContent></Dialog>}
        {browsingZoom && view && <AtlasZoomActions parent={parent} hint={hint}
          autoChild={matches.length===1 && matches[0].score>=.88 && matches[0].child.id===hint?.id && !childHint}
          zoom={zoom} x={view.x} y={view.y} enter={enter} back={toParent} />}

        {libraryPlacing && <div role="region" aria-label="Marker placement" className="absolute inset-x-2 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md flex-wrap items-center gap-2 rounded-md border bg-popover p-2 shadow-panel md:bottom-20">
          <span role="status" className="min-w-0 flex-1 break-words text-xs"><b>{libraryEntry.name}</b><span className="block text-muted-foreground">{placing ? "Saving…" : `Placement active · ${year===null?"undated":"year "+formatYear(year,mapCal)} · ${placedCount} saved`}</span>{libraryEntry.type==="settlement"&&<span className="block text-xs">Tap to position the town before confirming. {placementFootprint?placementFootprint.diameterKm+" km across · "+placementFootprint.source+(placementFootprint.inside?"":" · footprint extends off map"):"Set map distance and settlement size in lore for a scaled footprint."}</span>}</span>
          <Button variant="ghost" size="sm" className="h-11" disabled={placing} onClick={() => endLibraryPlacement(true)}><X className="h-4 w-4" />Cancel</Button>
          {libraryEntry.type==="settlement"?<Button size="sm" className="h-11" disabled={!townCandidate||placing||placementFootprint?.inside===false} onClick={()=>townCandidate&&void placeLibraryEntry(townCandidate)}><Check className="h-4 w-4"/>Confirm town</Button>:<Button size="sm" className="h-11" disabled={placing} onClick={() => endLibraryPlacement(false)}><Check className="h-4 w-4" />Done</Button>}
        </div>}
        {!sculpting&&!globeOpen&&elev.editHint && !commandsOpen && <div className="pointer-events-none absolute inset-x-0 bottom-24 z-30 flex justify-center px-3"><Button variant="secondary" size="sm" className="pointer-events-auto max-w-full whitespace-normal shadow-panel" onClick={()=>setCommandsOpen(true)}>{elev.editHint} · Open terrain tools</Button></div>}
        {/* drawing controls */}
        {((draft.length > 0 && tool !== "ai" && tool !== "slice") || (tool === "edit" && editGeom)) && (
          <div className="absolute inset-x-2 bottom-24 z-30 mx-auto max-w-lg space-y-1 rounded-lg bg-popover/95 p-2 shadow-panel md:bottom-24">
            {editGeom&&selectedF&&<><p className="text-xs text-muted-foreground">Tap a boundary point, drag to move it, or add a point after it. {editGeom.length} points.</p><div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" className="min-h-10" disabled={shapeSaving||editVertex===null} onClick={()=>{const next=insertOutlinePoint(editGeom,editVertex,selectedF.kind==="area");if(next){setEditGeom(next.points);setEditVertex(next.index);}}}><Plus className="size-4"/>Add point</Button><Button size="sm" variant="outline" className="min-h-10" disabled={shapeSaving||editVertex===null||editGeom.length<=(selectedF.kind==="area"?3:2)} onClick={()=>{const next=removeOutlinePoint(editGeom,editVertex,selectedF.kind==="area");if(next){setEditGeom(next);setEditVertex(null);}}}><Minus className="size-4"/>Remove point</Button><Button size="sm" variant="outline" className="min-h-10" aria-pressed={showOriginalOutline} onClick={()=>setShowOriginalOutline(v=>!v)}>Original</Button><Button size="sm" variant="outline" className="min-h-10" disabled={shapeSaving} onClick={()=>{setEditGeom(editableOutline(selectedF.geometry,selectedF.kind==="area"));setEditVertex(null);}}>Reset</Button></div>{shapeProblem&&<p role="alert" className="text-xs text-destructive">{shapeProblem}</p>}</>}
            <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={shapeSaving} className="h-11 shadow-panel" onClick={() => { setDraft([]); setEditGeom(null);setTool("select"); }}><X className="mr-1 h-4 w-4" />Cancel</Button>
            {draft.length > 0 && <Button variant="secondary" className="h-11 shadow-panel" onClick={() => setDraft(draft.slice(0, -1))}><Undo2 className="h-4 w-4" /></Button>}
            {!(tool==="detail"&&repaintSelection)&&<Button disabled={shapeSaving||!!shapeProblem} className="h-11 shadow-panel" onClick={() => (editGeom ? commitShape() : finishDraft())}><Check className="mr-1 h-4 w-4" />{editGeom ? shapeSaving?"Saving…":"Save outline" : `Finish (${draft.length})`}</Button>}
            </div>
          </div>
        )}

        {!globeOpen&&mode === "edit" && group==="territory"&&commandsOpen&&activeLayer?.category === "political" && <div className="absolute right-3 top-3 z-30">
          <Popover open={reuseRegion} onOpenChange={setReuseRegion}>
            <PopoverTrigger asChild><Button variant="secondary" size="sm" disabled={activeLayer.locked}><Hexagon className="mr-1.5 h-4 w-4" />Use region boundary</Button></PopoverTrigger>
            <PopoverContent align="start" className="w-72"><p className="eyebrow mb-2">Existing regions</p><div className="max-h-64 space-y-1 overflow-auto">
              {regionShapes.map((f) => <Button key={f.id} variant="ghost" className="w-full justify-start" onClick={() => void reuseRegionBoundary(f)}>{nameOf(f) || "Unnamed landmass"}</Button>)}
              {regionShapes.length === 0 && <p className="text-sm text-muted-foreground">No region outlines on this map yet.</p>}
            </div></PopoverContent>
          </Popover>
        </div>}
        {!sculpting&&!globeOpen&&<div className="atlas-utility" aria-label="Map camera and history">
          <Button variant="ghost" size="icon" disabled={!canReadSecrets||workspaceBlocked} aria-label={mode === "edit" ? "Switch to view mode" : "Switch to edit mode"} onClick={() => { setMode(mode === "edit" ? "view" : "edit"); setTool("select"); setDraft([]); setEditGeom(null); setCommandsOpen(false); }} className="h-11 w-11">{mode === "edit" ? <PencilRuler /> : <Eye />}</Button>
          <MapMeasureTools spanKm={spanKm} W={W} H={H} active={tool==="measure"?measureMode:null} disabled={!!measurementBlocked} grid={mapView.metricGrid} fixedKm={fixedGridKm} stepKm={measuredGridStep} projected={isWorldMap} approximate={!!parent&&map.calibration_status!=="calibrated"} onMode={startMeasurement} onGrid={metricGrid=>setMapView({metricGrid})} onFixed={setFixedGridKm} onSetup={()=>openAtlasTask({kind:"setup"})}/>
          <Button variant="ghost" size="icon" aria-label="Zoom in" onClick={() => api.current?.zoomBy(1.5)} className="h-11 w-11"><Plus /></Button>
          <Button variant="ghost" size="icon" aria-label="Zoom out" onClick={() => api.current?.zoomBy(1 / 1.5)} className="h-11 w-11"><Minus /></Button>
          <Button variant="ghost" size="icon" aria-label="Fit map" onClick={() => api.current?.fit()} className="h-11 w-11"><Maximize /></Button>
          {mode === "edit" && <><Button variant="ghost" size="icon" aria-label="Undo" disabled={!past.length||workspaceBlocked} onClick={undo} className="h-11 w-11"><Undo2 /></Button><Button variant="ghost" size="icon" aria-label="Redo" disabled={!future.length||workspaceBlocked} onClick={redo} className="h-11 w-11"><Redo2 /></Button></>}
        </div>}
        <AtlasWorkspaceDock group={group} expanded={commandsOpen} locked={workspaceBlocked} canEdit={canReadSecrets&&mode==="edit"} hidden={sculpting||inspectorVisible||!!picker||!!claim||!!detail&&!detailMinimized||sugg.drafts.length>0||libraryPlacing||!!editGeom||draft.length>0||(globeOpen&&!!globePanel)} onCategory={chooseGroup} onCollapse={()=>setCommandsOpen(false)} onAction={()=>setCommandsOpen(false)}>
            {!globeOpen&&canReadSecrets&&mode === "edit" && ["territory","route"].includes(group) && <Select value={layerId} onValueChange={chooseLayer} disabled={tool === "region"}>
              <SelectTrigger aria-label="Drawing on layer" className="mb-3 h-11 w-full"><SelectValue placeholder="Pick a layer" /></SelectTrigger>
              <SelectContent>{lensLayers.map((l) => <SelectItem key={l.id} value={l.id} disabled={l.locked}>{l.name}{l.locked ? " (locked)" : ""}</SelectItem>)}</SelectContent>
            </Select>}
            <div role="group" aria-label="Tools for this task" className="flex min-w-0 flex-wrap gap-2">
              {group==="select"&&<div className="w-full space-y-2"><p className="text-xs text-muted-foreground">Tap to select a place or boundary. Hold a pin, then drag to move it.</p><div className="grid grid-cols-2 gap-1.5">{globeOpen?<><Button variant="outline" className="min-h-11" onClick={()=>chooseGlobePanel("places")}>Find places</Button><Button variant="outline" className="min-h-11" onClick={()=>chooseGlobePanel("regions")}>Boundaries</Button><Button variant="outline" className="min-h-11" onClick={()=>chooseGlobePanel("survey")}>Inspect surface</Button><Button variant="outline" className="min-h-11" onClick={()=>chooseGlobePanel("journey")}>Measure distance</Button></>:<Button variant="outline" className="min-h-11" onClick={()=>openAtlasTask({kind:"survey",tab:"places"})}>Find places</Button>}<Button variant="outline" className="min-h-11" onClick={()=>openAtlasTask({kind:"survey",tab:"journey"})}>Plan journey</Button><Button variant="outline" className="min-h-11" onClick={()=>openAtlasTask({kind:"survey",tab:"history"})}>History</Button><Button variant="outline" className="min-h-11" onClick={()=>openAtlasTask({kind:"survey",tab:"trade"})}>Trade</Button><Button variant="outline" className="min-h-11" onClick={()=>openAtlasTask({kind:"survey",tab:"ecology"})}>Ecology</Button></div><details className="rounded border p-2"><summary className="cursor-pointer py-1 text-xs font-medium">Search all Atlas tools</summary><AtlasTaskMenu surface={globeOpen?"globe":"flat"} canEdit={canReadSecrets&&mode==="edit"} world={isWorldMap} onAction={openAtlasTask} disabled={workspaceBlocked}/></details></div>}
              {!globeOpen&&group === "place" && <>
                {canDesign&&<Button variant="outline" className="h-11 w-full" disabled={designBlocked||fogOn||!drawImage} onClick={openStamps}>{isWorldMap?"World terrain masks":"Terrain stamps"}</Button>}
                <div className="w-full text-xs text-muted-foreground">{tool === "marker" ? `Place ${presetOf(presetId)?.label ?? "marker"}` : tool === "label" ? "Place label" : "Place · Browse content"}</div>
                <details className="w-full rounded border p-2"><summary className="cursor-pointer min-h-9 flex items-center text-sm font-medium">Create new lore or annotation</summary><div className="flex flex-wrap gap-1">{PLACE_PRESETS.filter((p) => !contentSection || contentSection.presets?.includes(p.id)).map((p) => <SubTool key={p.id} on={tool === "marker" && presetId === p.id} onClick={() => choosePreset(p.id)}>{p.label}</SubTool>)}{(!contentSection || contentSection.annotations) && <SubTool on={tool === "label"} onClick={() => { setPresetId(null); setTool("label"); setLayerId(layerForTool(layers, "label", layerId, lens)); }}>Label</SubTool>}</div></details>
                {livePlaces&&<details className="w-full rounded border p-2 text-xs"><summary className="cursor-pointer font-medium py-1">Live lore placement inbox · {livePlaces.newSites.length+livePlaces.newAreas.length} unmapped · {livePlaces.needsHome.length+livePlaces.review.length} need review</summary><p className="my-2 text-muted-foreground">This list follows current lore, including newly created entries and changed geographic parents. Saved markers never move automatically.</p>{([["Unmapped places",livePlaces.newSites],["Unmapped areas",livePlaces.newAreas],["Missing or conflicting geographic home",livePlaces.needsHome]] as const).filter(([,items])=>items.length).map(([label,items])=><details key={label} className="mb-1"><summary>{label} ({items.length})</summary><div className="max-h-32 overflow-auto">{items.map(e=><Link key={e.id} className="block py-1 underline" to="/p/$projectId/lore/$entryId" params={{projectId,entryId:e.id}}>{e.name}</Link>)}</div></details>)}{livePlaces.review.length>0&&<details><summary>Existing positions to review ({livePlaces.review.length})</summary><div className="max-h-36 overflow-auto">{livePlaces.review.map(({entry,reason})=><div key={entry.id} className="py-1"><Link className="underline font-medium" to="/p/$projectId/lore/$entryId" params={{projectId,entryId:entry.id}}>{entry.name}</Link><p className="text-muted-foreground">{reason}</p></div>)}</div></details>}</details>}
                <div className="w-full flex flex-wrap gap-1.5">{unplaced.length>0&&<SparkButton actions={["text"]} size="sm" variant="outline" disabled={sugg.busy||!url} onClick={()=>{setCommandsOpen(false);void sugg.placeLore(draftContext());}}>Suggest placements ({unplaced.length})</SparkButton>}<Button variant="outline" size="sm" onClick={()=>openAtlasTask({kind:"habitat"})}>Habitat placement</Button></div><ContentBrowser projectId={projectId} entries={permittedLore.filter(e=>featureAtDate({lore_entry_id:e.id})&&(!mapRealm||!lore.find(l=>l.id===e.id)?.realm_id||lore.find(l=>l.id===e.id)?.realm_id===mapRealm))} features={features} canReadSecrets={canReadSecrets} state={contentNavigation} setState={setContentNavigation} loading={loreLoading} error={loreError} mapViewport={api} onDropEntry={canReadSecrets && mode === "edit" && !workspaceBlocked ? chooseLibraryEntry : undefined} onPlace={canReadSecrets && mode === "edit" ? chooseLibraryEntry : undefined} onCreateToken={canReadSecrets ? (entry) => void navigate({
                  to: "/p/$projectId/lore/$entryId", params: { projectId, entryId: entry.id }, search: { spark: "token" },
                }) : undefined} />
              </>}
              {!globeOpen&&["territory","route"].includes(group)&&<div className="flex w-full gap-1 rounded border p-1"><Button className="min-h-10 flex-1" variant={group==="territory"?"secondary":"ghost"} onClick={()=>{if(workspaceBlocked)return;setGroup("territory");setToolRaw("select");setLayerId(layerForTool(layers,"area",layerId,lens));}}>Boundaries</Button><Button className="min-h-10 flex-1" variant={group==="route"?"secondary":"ghost"} onClick={()=>{if(workspaceBlocked)return;setGroup("route");setToolRaw("select");setLayerId(roadLayer());}}>Routes</Button></div>}
              {!globeOpen&&group === "territory" && <>
                <SubTool on={tool === "area"} onClick={() => { setTool("area"); setLayerId(layerForTool(layers, "area", layerId, lens)); }}>Draw area</SubTool>
                {(isWorldMap||mapBorderKind(map.scale))&&<Button variant="outline" className="min-h-11" disabled={!canDesign||designBlocked||fogOn} onClick={()=>openBorders(selected??activeArea?.features.find(f=>f.kind==="area")?.id??null)}>Divide geographic area</Button>}
                {showTool("edit") && !selectedF && <SubTool on={tool === "edit"} onClick={() => setTool("edit")}>Select outline to edit</SubTool>}
                {showTool("slice") && <SubTool on={tool === "slice"} onClick={() => { setTool("slice"); setDraft([]); }}>Slice</SubTool>}
              </>}
              {!globeOpen&&group === "route" && <>
                {ROUTE_TYPES.map((r) => <SubTool key={r.id} on={tool === "line" && routeKind === r.id} onClick={() => { setRouteKind(r.id); setTool("line"); setLayerId(roadLayer()); }}>{r.label}</SubTool>)}
                <SubTool on={tool === "line" && routeKind === "none"} onClick={() => { setRouteKind("none"); setTool("line"); }}>Plain map line</SubTool>
                <Button type="button" size="sm" variant="outline" className="h-11" onClick={()=>switchAtlasView("water")}>Rivers &amp; lakes editor</Button>
                <p className="w-full px-1 text-[11px] leading-tight text-muted-foreground">Start and end on towns to connect them. Select a town to link a road from it.</p>
              </>}
              {group==="terrain"&&<div className="w-full space-y-3">{globeOpen?<><p className="text-xs text-muted-foreground">Inspect the planet or open an editable physical layer.</p><div className="grid grid-cols-2 gap-1.5"><Button variant="outline" className="min-h-11" onClick={showSurfaceSettings}>Surface &amp; sky</Button><Button variant="outline" className="min-h-11" onClick={()=>chooseGlobePanel("circulation")}>Circulation</Button><Button variant="outline" className="min-h-11" onClick={()=>chooseGlobePanel("seasonalWater")}>Water &amp; ice</Button><Button variant="outline" className="min-h-11" onClick={()=>openAtlasTask({kind:"setup"})}>World settings</Button></div></>:<Button className="min-h-11 w-full" variant="outline" disabled={workspaceBlocked} onClick={()=>openAtlasTask({kind:"setup"})}>Map setup &amp; dependencies</Button>}<div className="grid grid-cols-2 gap-1.5">{([["elevation","Elevation"],["temperature","Climate"],["biomes","Biomes"],["water","Rivers & lakes"],["planning","Geography planning"]] as const).filter(([v])=>!localInterior||v==="elevation").map(([v,label])=><Button key={v} type="button" variant={!globeOpen&&currentAtlasView===v?"secondary":"outline"} className="min-h-11 whitespace-normal" disabled={workspaceBlocked&&currentAtlasView!==v||v==="planning"&&!canReadSecrets} onClick={()=>switchAtlasView(v)}>{label}{v==="elevation"&&elev.drafts.elevation||v==="water"&&elev.drafts.water?" · draft":""}</Button>)}</div>{!globeOpen&&elev.panel}</div>}
              {!globeOpen&&group === "spark" && <>
                <div className="w-full space-y-2"><p className="text-xs text-muted-foreground">Select a continent, country, state or region in Render manager. You can also zoom into any area or draw a custom crop.</p><div className="grid grid-cols-2 gap-1.5"><SubTool on={tool==="ai"} onClick={()=>setTool("ai")}>Develop new area</SubTool><SubTool on={tool==="detail"} onClick={()=>setTool("detail")}>Generate custom crop</SubTool></div>
                {canDesign&&<Button variant="default" className="w-full min-h-11" disabled={designBlocked||fogOn||!drawImage} onClick={()=>{setCommandsOpen(false);setRenderManagerOpen(true);}}>Render manager · independent areas</Button>}{canDesign&&<Button variant="outline" className="w-full min-h-11" disabled={renderBlocked} onClick={openRender}>{blank?"Render terrain":"Render map artwork"}</Button>}
                <Button variant="outline" className="w-full min-h-11" disabled={workspaceBlocked||fogOn} onClick={()=>{setCommandsOpen(false);setArtworkReviewOpen(true);}}>Map artwork &amp; consistency</Button>{parent&&<Button variant="outline" className="w-full min-h-11" disabled={workspaceBlocked||fogOn} onClick={()=>{setCommandsOpen(false);setParentReviewOpen(true);}}>Reconcile with parent</Button>}
                <details className="rounded border p-2 space-y-2"><summary className="cursor-pointer py-1 text-sm font-medium">Map-wide &amp; import tools</summary><p className="text-xs text-muted-foreground">Use these for whole-map suggestions or imported geography. Accepted terrain and existing lore are retained.</p><SparkButton actions={["text"]} variant="outline" size="sm" disabled={sugg.busy} onClick={()=>{setCommandsOpen(false);sugg.run();}} className="min-h-11">Suggest new places</SparkButton>
                {isWorldMap&&<><SparkButton actions={["quick"]} variant="outline" size="sm" disabled={sugg.busy||!url} onClick={()=>{setCommandsOpen(false);void sugg.findContinents(draftContext());}} className="min-h-11">Review unassigned continents</SparkButton>{linkedContinents>0&&<SparkButton actions={["quick"]} variant="outline" size="sm" disabled={sugg.busy||!url} onClick={()=>{setCommandsOpen(false);void sugg.findContinents(draftContext(),true);}} className="min-h-11">Review continent links</SparkButton>}</>}
                {continentDrawing&&<Button variant="outline" size="sm" className="min-h-11" disabled={designBlocked||fogOn||!drawImage} onClick={()=>{switchAtlasView("all");setCommandsOpen(false);setSelected(null);setDrawOpen(true);}}>Draw continents</Button>}
                {url&&!blank&&<Button variant="outline" size="sm" className="min-h-11" onClick={()=>{setCommandsOpen(false);outlineLand().catch(e=>toast.error((e as Error).message));}}>Restore or trace missing outlines</Button>}</details></div>
              </>}
            </div>
        </AtlasWorkspaceDock>

        {parent&&canReadSecrets&&mode==="edit"&&<Dialog open={inheritReviewOpen} onOpenChange={v=>{if(!inheritBusy)setInheritReviewOpen(v);}}><DialogContent className="max-w-lg max-h-[85dvh] overflow-y-auto"><DialogTitle>Review inherited placements</DialogTitle><DialogDescription>Parent features are visible references. Copy only the selected new features into this calibrated child; existing local geometry and lore stay untouched.</DialogDescription>{inheritanceReview.error?<p className="text-sm text-muted-foreground">{inheritanceReview.error}</p>:<><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={inheritBusy} onClick={()=>setInheritChosen(inheritanceReview.items.filter(i=>i.status==="ready").slice(0,100).map(i=>i.key))}>Select ready (up to 100)</Button><Button size="sm" variant="ghost" onClick={()=>setInheritChosen([])} disabled={inheritBusy}>Clear</Button></div><div className="space-y-1 max-h-[45dvh] overflow-y-auto">{inheritanceReview.items.map(i=><label className="flex gap-2 rounded border p-2 text-xs" key={i.key}><input type="checkbox" disabled={inheritBusy||i.status!=="ready"||inheritChosen.length>=100&&!inheritChosen.includes(i.key)} checked={inheritChosen.includes(i.key)} onChange={e=>setInheritChosen(v=>e.target.checked?[...v,i.key]:v.filter(k=>k!==i.key))}/><span><b>{i.name}</b><span className="block text-muted-foreground">{i.reason}</span></span></label>)}{!inheritanceReview.items.length&&<p className="text-xs">No new eligible parent features in this footprint.</p>}</div><Button disabled={inheritBusy||!inheritChosen.length} onClick={()=>void adoptInherited()}>{inheritBusy?"Copying…":"Copy "+inheritChosen.length+" reviewed features"}</Button></>}</DialogContent></Dialog>}
        {canDesign&&!fogOn&&drawImage&&<Dialog open={blueprintOpen} onOpenChange={v=>{if(v||window.confirm("Close render instructions? Unsaved changes will be discarded."))setBlueprintOpen(v);}}><DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto" onInteractOutside={e=>e.preventDefault()} onEscapeKeyDown={e=>e.preventDefault()}><DialogTitle>Render instructions &amp; geographic zones</DialogTitle><DialogDescription>Set persistent map directions, draw spatial guides and review lore-sized footprints.</DialogDescription><RenderBlueprintEditor map={map} url={drawImage} features={zoneFeatures} lore={eligibleDraftLore} span={spanKm} land={maskCoast?.landmasses} onClose={()=>setBlueprintOpen(false)} onRender={(rect,zoneId)=>{setBlueprintOpen(false);switchAtlasView("all");setDetail({rect,entryId:null,repaint:true,zoneId});}}/></DialogContent></Dialog>}
        {canDesign&&!fogOn&&<Dialog open={renderManagerOpen} onOpenChange={setRenderManagerOpen}><DialogContent className="max-w-xl max-h-[85dvh] overflow-y-auto"><DialogTitle>Render manager</DialogTitle><DialogDescription>Choose a geographic area to render independently.</DialogDescription><div className="flex flex-wrap items-center gap-2"><Button variant="outline" onClick={()=>{setRenderManagerOpen(false);setBlueprintOpen(true);}}>Edit render instructions</Button>{artworkKids.length>0&&<label className="flex flex-1 items-center gap-2 text-xs">Live child opacity<input type="range" min={0} max={1} step={.05} value={childOpacity} onChange={e=>setChildOpacity(Number(e.target.value))}/></label>}</div><RenderManager map={map} maps={renderMaps} targets={targets} canRender={!designBlocked&&!!drawImage} onRender={renderTarget} onOpen={m=>{setRenderManagerOpen(false);enter(m);}} onRefresh={()=>{setRenderManagerOpen(false);setArtworkReviewOpen(true);}} onParentRefresh={parent?()=>{setRenderManagerOpen(false);setParentReviewOpen(true);}:undefined}/></DialogContent></Dialog>}
        {canReadSecrets&&mode==="edit"&&!fogOn&&<Dialog open={artworkReviewOpen} onOpenChange={setArtworkReviewOpen}><DialogContent className="max-w-3xl max-h-[85dvh] overflow-y-auto"><DialogTitle>Artwork revisions &amp; refresh</DialogTitle><DialogDescription>Approve or restore a visual rendering independently of the original geography.</DialogDescription><ParentArtworkReview parent={map}/></DialogContent></Dialog>}
        {parent&&canReadSecrets&&mode==="edit"&&!fogOn&&<Dialog open={parentReviewOpen} onOpenChange={setParentReviewOpen}><DialogContent className="max-w-3xl max-h-[85dvh] overflow-y-auto"><DialogTitle>Parent artwork consistency</DialogTitle><DialogDescription>Review, regenerate or approve a parent visual revision without replacing the physical geography.</DialogDescription><ParentArtworkReview parent={parent} child={map}/></DialogContent></Dialog>}
        {!globeOpen&&parent && <MiniOverview parent={parent} map={map} onClick={toParent} />}
        {!globeOpen&&tool !== "select" && tool !== "edit" && tool !== "measure" && draft.length === 0 && !libraryPlacing && (
          <div className="atlas-hint pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-2"><span className="max-w-full rounded-md bg-popover/95 px-3 py-1 text-center text-xs shadow-panel">
            {tool === "marker" ? `Tap the map to place ${presetOf(presetId) ? `a ${presetOf(presetId)!.label.toLowerCase()}` : "a marker"}` : tool === "label" ? "Tap to place a label" : tool === "detail" ? (repaintSelection?"Tap two opposite corners to re-render this area":"Tap two opposite corners of the region to detail") : tool === "region" ? (regionParent ? `Adding inside ${nameOf(regionParent) || "this continent"} — draw its outline; the continent stays unchanged` : "Tap a continent to add a state or region inside it") : tool === "slice" ? (selectedF && canSlice(selLayerCat, selectedF.kind) ? `Cutting ${selectedF.label ?? "this shape"} — tap two points either side of it` : "Tap the landmass or territory you want to cut") : tool === "ai" ? "Tap a spot, or tap several points to circle an area" : tool === "area" ? "Tap to add points · tap the first point again to close" : "Tap to add route points"}</span></div>
        )}
        {!globeOpen&&tool === "edit" && !editGeom && <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center"><span className="rounded-full bg-popover/95 px-3 py-1 text-xs shadow-panel">Tap a feature, then drag its points</span></div>}

        {!globeOpen&&neighbours.filter(n=>n.side!=="bottom" || !(hint || parent && zoom<.72)).map(({ m: n, side }) => (
          <div key={n.id} className={cn("absolute z-20", side === "left" && "left-16 top-1/2 -translate-y-1/2 md:left-20", side === "right" && "right-3 top-1/2 -translate-y-1/2", side === "top" && "left-1/2 top-16 -translate-x-1/2", side === "bottom" && "bottom-24 left-1/2 -translate-x-1/2 md:bottom-24")}>
            <Button size="sm" variant="secondary" className="shadow-panel" onClick={() => enter(n)}>Continue into {n.name}</Button>
          </div>
        ))}
        {detail && url && (
          <DetailRegionPanel zoneIds={detail.zoneIds} zoneId={detail.zoneId} target={detail.target} initialRepaint={!!detail.repaint} projectId={projectId} parent={map} parentUrl={visual?visualUrl??null:url} quick={detail.quick} rect={detail.rect} onRectChange={rect=>setDetail(prev=>prev?{...prev,rect}:prev)} features={features.filter(f=>!f.is_secret&&!isFog(f)&&featureAtDate(f,false)&&(!f.layer_id||!!layerById.get(f.layer_id)?.visible))} presetEntryId={detail.entryId} onMinimizedChange={setDetailMinimized} onCreated={(child,points)=>rememberGeneratedSites(child,maps,lore,layers,points)} onClose={() => setDetail(null)} />
        )}
        {sugg.drafts.length > 0 && !detail && (
          <PlaceSuggestionsPanel projectId={projectId} map={map} drafts={sugg.drafts} setDrafts={sugg.setDrafts} layers={layers} featureCount={features.length} run={run} />
        )}
        {tool === "ai" && draft.length > 0 && (
          <AiSeedPanel projectId={projectId} map={map} imageUrl={url} geom={draft} layers={layers} featureCount={features.length} run={run}
            nearby={visible.map(nameOf).filter(Boolean)}
            onClose={() => setDraft([])} onPlaced={(id) => { setDraft([]); setTool("select"); setSelected(id); setNewId(null); }} />
        )}
        {picker && tool === "select" && (
          <div className="absolute left-1/2 top-16 z-40 w-72 -translate-x-1/2 rounded-xl border bg-popover p-2 shadow-panel">
            <div className="flex items-center px-2 pb-1"><span className="eyebrow flex-1">{picker.items.length} things here</span>
              <button aria-label="Close" onClick={() => setPicker(null)} className="rounded p-1 hover:bg-accent"><X className="h-4 w-4" /></button></div>
            <ul>{picker.items.map((f) => { const l = f.layer_id ? layerById.get(f.layer_id) : undefined; return (
              <li key={f.id}><button onClick={() => { setSelected(f.id); setNewId(null); setPicker(null);setInspectorCollapsed(f.kind==="marker"); }}
                onMouseEnter={() => setSelected(f.id)} className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-sm hover:bg-accent">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: l?.color ?? "currentColor" }} />
                <span className="flex-1 truncate">{nameOf(f) || "Untitled"}</span>
                <span className="text-xs text-muted-foreground">{f.kind === "line" ? "route" : f.kind}{l ? ` · ${l.name}` : ""}</span></button></li>); })}</ul>
          </div>
        )}
        {claim && (() => { const cf = features.find((x) => x.id === claim[0]); if (!cf) return null; return (
          <div className="absolute left-1/2 top-16 z-40 w-80 -translate-x-1/2 rounded-xl border bg-popover p-3 shadow-panel">
            <div className="flex items-center pb-2"><span className="flex-1 font-display">{cf.label?.startsWith("Region ") ? `${cf.label} — link or name it` : claim.length > 1 ? "Who claims this new piece?" : "And the other half?"}</span>
              <button aria-label="Close" onClick={() => setClaim(null)} className="rounded p-1 hover:bg-accent"><X className="h-4 w-4" /></button></div>
            <p className="pb-2 text-xs text-muted-foreground">It's highlighted on the map. Pick a realm and the land takes its name and colour.</p>
            <ul className="max-h-48 overflow-auto">{[...regions, ...realms].map((r) => (
              <li key={r.id}><Button variant="ghost" onClick={() => void assignRealm(cf.id, r.id)} className="flex h-auto w-full items-center gap-2 px-2 py-1.5 text-left text-sm">
                <span className="flex-1 truncate">{r.name}</span><span className="text-xs text-muted-foreground">{r.type}</span></Button></li>))}
              {realms.length === 0 && <li className="px-2 py-1 text-xs text-muted-foreground">No kingdoms or factions yet.</li>}</ul>
            <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); void claimWithNew(cf.id); }}>
              <input value={newRealm} onChange={(e) => setNewRealm(e.target.value)} placeholder={cf.label?.startsWith("Region ") ? "New state or region name" : "New kingdom name"} className="h-8 flex-1 rounded-md border bg-background px-2 text-sm" />
              <Button type="submit" size="sm" disabled={!newRealm.trim()}><Plus className="h-4 w-4" /></Button></form>
            <button onClick={() => setClaim((c) => (c && c.length > 1 ? c.slice(1) : null))} className="mt-2 w-full text-center text-xs text-muted-foreground hover:underline">Unclaimed for now</button>
          </div>); })()}
        {!globeOpen&&selectedF?.kind === "marker" && tool === "select" && !picker && inspectorCollapsed && <MarkerToolbar key={selectedF.id} feature={selectedF}
          details={pinEntry&&!selectedF.is_secret?<PinMapDetails key={pinEntry.id} entry={pinEntry} editable={markerEditable&&year===null&&!fogOn} scale={map.scale} spanKm={spanKm} pixels={visual?.width??map.width}/>:!selectedF.lore_entry_id&&markerEditable?<p className="rounded bg-muted p-2 text-xs">
            {stampInfo(selectedF.style.icon) ? "This stamp stays fixed to the terrain as you zoom. Use Marker options to resize it." : "Inspect this marker to link a lore entry before generating artwork."}
          </p>:undefined} name={nameOf(selectedF)} editable={markerEditable} busy={markerBusy} moving={!!markerDrag.current && !!markerPreview} layers={lensLayers}
          onClose={() => { cancelMarkerEdit(); setSelected(null); }} onCancel={cancelMarkerEdit} onInspect={() => { cancelMarkerEdit(); setInspectorCollapsed(false); }} onArtwork={!tokenPath(lore.find(e => e.id === selectedF.lore_entry_id)?.properties) && !bannerPath(groupOf(selectedF)?.properties ?? lore.find(e => e.id === selectedF.lore_entry_id)?.properties) ? () => { cancelMarkerEdit(); setInspectorCollapsed(false); } : undefined}
          onPreview={scale => setMarkerPreview({ ...selectedF, style: { ...selectedF.style, marker_scale: scale } })}
          onResize={scale => void saveMarker({ t: "update", id: selectedF.id, before: { style: selectedF.style }, after: { style: { ...selectedF.style, marker_scale: scale } } })}
          onDuplicate={singleLocationType(lore.find(e=>e.id===selectedF.lore_entry_id)?.type??"")?undefined:()=>void saveMarker({ t: "create", f: duplicateMarker(selectedF, W, H, api.current?.getView().k ?? 1, features.length) })}
          onLayer={id => void saveMarker({ t: "update", id: selectedF.id, before: { layer_id: selectedF.layer_id }, after: { layer_id: id } })}
          onDelete={() => {if(window.confirm("Remove this map marker? Its linked lore is retained."))void saveMarker({ t: "delete", f: selectedF });}} onFocus={focusSelected} onOpenChild={selectedChild?()=>enter(selectedChild):undefined} onDetail={canEditSelected&&url&&!selectedChild?detailSelected:undefined} />}
        {!globeOpen&&selectedF && selectedF.kind !== "marker" && tool === "select" && !picker && inspectorCollapsed && <Button variant="secondary" className="absolute right-3 top-32 z-30 max-w-48 truncate" onClick={() => setInspectorCollapsed(false)}>Inspect {nameOf(selectedF) || "object"}</Button>}
        {inspectorVisible && selectedF && (
          <FeaturePanel key={selectedF.id} projectId={projectId} map={map} calendar={mapCal} calendarReady={chronologyReady} year={year} feature={selectedF} layers={layers} isNew={newId === selectedF.id}
            presetType={newId === selectedF.id ? newLoreType ?? presetOf(presetId)?.loreType : undefined}
            gridRef={mapView.grid ? gridRefOf(selectedF.kind === "marker" || selectedF.kind === "label" ? [selectedF.geometry[0]] : selectedF.geometry) : null}
            onAddRegion={canDesign&&!designBlocked&&!fogOn&&selectedF.kind==="area"&&(selLayerCat==="landmass"||["country","state","region"].includes(selectedF.style?.atlas_border??""))?()=>openBorders(selectedF.id):undefined}
            splitting={sugg.busy}
            onSplitRegions={selectedF.kind === "area" && selectedF.lore_entry_id && mode === "edit" && url && ["continent", "kingdom", "region", "territory"].includes(lore.find((e) => e.id === selectedF.lore_entry_id)?.type ?? "")
              ? () => { const pid = selectedF.lore_entry_id!; const ids = relationships.filter((r) => r.rel_type === "located_within" && r.target_id === pid).map((r) => r.source_id)
                  .filter((id) => ["kingdom", "region", "territory"].includes(lore.find((e) => e.id === id)?.type ?? "") && !features.some((f) => f.kind === "area" && f.lore_entry_id === id));
                setInspectorCollapsed(true); void sugg.splitRegions(draftContext(), { entryId: pid, geometry: selectedF.geometry }, [...new Set(ids)]); }
              : undefined}
            towns={features.filter((f) => f.kind === "marker" && f.id !== selectedF.id && lore.find((e) => e.id === f.lore_entry_id)?.type === "settlement")}
            onConnectRoad={(to) => void connectRoad(selectedF, to)} readOnly={mode === "view" || !canReadSecrets || isDrawn(selectedF) || !!layerById.get(selectedF.layer_id ?? "")?.locked} spanKm={spanKm} aspect={H / W}
            onCollapse={() => setInspectorCollapsed(true)}
            onClose={() => { setSelected(null); setNewId(null); const context = previousContext.current; if (context) { setGroup(context.group); setPresetId(context.preset); setCommandsOpen(true); previousContext.current = null; } else setCommandsOpen(true); }} run={run}
            onFocus={focusSelected} onOpenChild={selectedChild?()=>enter(selectedChild):undefined} onDetail={canEditSelected&&url&&!selectedChild?detailSelected:undefined} onEditShape={beginOutline}
            onTrace={selectedF.kind === "line" ? async () => { try { await traceSelected(selectedF); } catch (e) { toast.error((e as Error).message); } } : undefined} />
        )}
        <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <AlertDialogContent>
            <AlertDialogHeader><AlertDialogTitle>Delete {map.name}?</AlertDialogTitle>
              <AlertDialogDescription>The map image and everything drawn on it will be removed. Your lore entries stay.{kids.length ? ` ${kids.length} more detailed map${kids.length > 1 ? "s" : ""} inside it will be kept as separate maps.` : ""} This can't be undone.</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={deleteMap} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete map</AlertDialogAction></AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        </div>
      </div>
    </TooltipProvider>
  );
}

function MiniOverview({ parent, map, onClick }: { parent: MapRow; map: MapRow; onClick: () => void }) {
  const { data: url } = useSignedUrl(displayArtworkPath(parent));
  const cov = coverageOf(map);
  if (!url || !parent.width || !parent.height) return null;
  const w = 132, h = (132 * parent.height) / parent.width;
  return (
    <button onClick={onClick} aria-label={`Show ${map.name} within ${parent.name}`} className="absolute bottom-3 right-3 z-20 hidden overflow-hidden rounded-lg border shadow-panel md:block" style={{ width: w, height: h }}>
      <img src={url} alt="" className="h-full w-full object-cover opacity-80" />
      {cov && <svg className="absolute inset-0" viewBox="0 0 1 1" preserveAspectRatio="none"><polygon points={cov.map((p) => p.join(",")).join(" ")} className="fill-primary/25 stroke-primary" strokeWidth={2} vectorEffect="non-scaling-stroke" /></svg>}
    </button>
  );
}

function Overlay({ spanKm, grid, visibleRect, parentGrid, placementPreview, suppressAreaFills, kidBannerOf, bannerPathOf, tokenPathOf, typeOf, realmColorOf, resourcesFor, fog, features, layers, nameOf, selected, kids, fitK, draft, tool, editGeom, setEditGeom, editId, editVertex, onEditVertex, originalOutline, ghosts, detailRect, inherited, fromChildren, parentName }: { spanKm?: number | null; grid: MapGrid | null; visibleRect: Rect | null; parentGrid: { lines: [Pt, Pt][]; labels: { at: Pt; ref: string }[] } | null; placementPreview: { point: Pt; path?: string; token?:boolean; type?:string; name: string } | null; suppressAreaFills: boolean; kidBannerOf?: (c: MapRow) => string | undefined; bannerPathOf: (f: Feature) => string | undefined; tokenPathOf: (f: Feature) => string | undefined; typeOf: (f: Feature) => string | undefined; realmColorOf: (f: Feature) => string | undefined;
  inherited: (Feature & { childGeom: Pt[]; stampProjection: StampProjection })[]; fromChildren: (Feature & { parentPt: Pt; parentGeom: Pt[]; stampProjection: StampProjection })[]; parentName: string;
  resourcesFor: (f: Feature) => string[]; ghosts: { name: string; x: number; y: number; geometry?: Pt[] }[]; detailRect: Rect | null; fog: { reveals: Pt[][]; opaque: boolean } | null;
  features: Feature[]; layers: Map<string, { color: string; opacity: number; category: string }>; nameOf: (f: Feature) => string; selected: string | null;
  kids: MapRow[]; fitK: number; draft: Pt[]; tool: Tool; editGeom: Pt[] | null; setEditGeom: (g: Pt[]) => void; editId: string | null; editVertex:number|null;onEditVertex:(i:number)=>void;originalOutline?:Pt[];
}) {
  const { k, W, H } = useViewport();
  const s = 1 / k;
  const P = (p: Pt) => `${p[0] * W},${p[1] * H}`;
  const markers = features.filter((f) => f.kind === "marker"&&!stampInfo(f.style?.icon));
  const showMarkerLabels = markers.length < 25 || k > fitK * 1.6;
  const drawOrder=(f:Feature)=>f.kind==="area"?0:stampInfo(f.style?.icon)?1:f.kind==="line"?2:3;
  const sorted = [...features].sort((a,b)=>drawOrder(a)-drawOrder(b));
  const sharedSources = new Set(features.map((f) => f.style.region_feature_id).filter(Boolean));
  const areaLabels=placeAtlasAreaLabels(sorted.filter(f=>f.kind==="area"&&layers.get(f.layer_id??"")?.category!=="fog"&&!sharedSources.has(f.id)).map(f=>({id:f.id,name:nameOf(f),geometry:editGeom&&f.id===editId?editGeom:f.geometry,proposal:!!f.style.region_proposal&&!f.lore_entry_id,selected:f.id===selected})),W*k,H*k);
  return (
    <>
      <defs>
        <clipPath id="map-stamps-clip"><rect width={W} height={H}/></clipPath>
        {fog && <>
          <mask id="fog-mask" maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}><rect width={W} height={H} fill="white" />{fog.reveals.map((r, i) => <polygon key={i} points={r.map(P).join(" ")} fill="black" />)}</mask>
          <pattern id="fog-hatch" patternUnits="userSpaceOnUse" width={22 * s} height={22 * s} patternTransform="rotate(30)"><line x1={0} y1={0} x2={0} y2={22 * s} className="stroke-muted-foreground" strokeOpacity={0.25} strokeWidth={1.2 * s} /></pattern>
        </>}
        {features.filter((f) => f.kind === "area" && f.style.pattern === "stripes").map((f) => {
          const c = f.style.color ?? layers.get(f.layer_id ?? "")?.color ?? "#c8913a";
          return <pattern key={f.id} id={`st-${f.id}`} patternUnits="userSpaceOnUse" width={14 * s} height={14 * s} patternTransform="rotate(45)">{f.style.stripe2 && <rect x={7 * s} width={7 * s} height={14 * s} fill={f.style.stripe2} opacity={0.55} />}<rect width={7 * s} height={14 * s} fill={c} opacity={0.55} /></pattern>;
        })}
      </defs>
      {kids.map((c) => {
        const cov = coverageOf(c)!; const ctr = centroid(cov);
        const bp = kidBannerOf?.(c);
        return <g key={c.id}>

          <polygon points={cov.map(P).join(" ")} fill="none" className="stroke-foreground/40" strokeWidth={1} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
          {bp && <MapBanner path={bp} name={c.name} x={ctr[0] * W - 16 * s} y={ctr[1] * H - 46 * s} size={32 * s} />}
          <text x={ctr[0] * W} y={ctr[1] * H} textAnchor="middle" fontSize={13 * s} className="font-display" fill="white" letterSpacing={1.5 * s} style={{ paintOrder: "stroke" }} stroke="rgba(0,0,0,.7)" strokeWidth={3.5 * s}>{c.name}</text>
        </g>;
      })}
      <LinkedStampArtwork links={{parents:inherited, children:fromChildren, layers}} W={W} H={H} spanKm={spanKm} clipPath="url(#map-stamps-clip)"/>
      {grid && <GridOverlay grid={grid} visible={visibleRect} />}
      {parentGrid && <ParentGridOverlay lines={parentGrid.lines} labels={parentGrid.labels} parentName={parentName} />}
      {sorted.map((f) => {
        const layer = layers.get(f.layer_id ?? ""); const color = f.style.color ?? (f.kind === "area" ? realmColorOf(f) : undefined) ?? layer?.color ?? "#c8913a";
        const op = layer?.opacity ?? 1; const sel = f.id === selected; const name = sharedSources.has(f.id) ? "" : nameOf(f);
        const geom = editGeom && f.id === editId ? editGeom : f.geometry;
        if (f.kind === "area" && layer?.category === "fog") {
          return <polygon key={f.id} points={geom.map(P).join(" ")} fill="transparent" className="stroke-muted-foreground" strokeWidth={sel ? 2.5 : 1.5} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />;
        }
        if (f.kind === "area") {
          const label=areaLabels.get(f.id),ctr=label?.point??centroid(geom);
          return <g key={f.id} opacity={op}>
            <polygon points={geom.map(P).join(" ")} fill={suppressAreaFills ? "none" : f.style.pattern === "stripes" ? `url(#st-${f.id})` : color} fillOpacity={f.style.pattern === "stripes" ? 1 : f.style.fill ?? 0.25}
              stroke={color} strokeWidth={sel ? 3 : 2} strokeDasharray={borderDash(f.style.border)} strokeLinecap={f.style.border === "dotted" ? "round" : undefined} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            {bannerPathOf(f) && <MapBanner path={bannerPathOf(f)} name={name} x={ctr[0] * W - 18 * s} y={ctr[1] * H - 48 * s} size={36 * s} />}
            {name && label && <text x={ctr[0] * W} y={ctr[1] * H} textAnchor="middle" dominantBaseline="central" fontSize={label.fontSize * s} className="font-display" fill="white" stroke="rgba(0,0,0,.7)" strokeWidth={2.5 * s} style={{ paintOrder: "stroke" }}>{name}</text>}
          </g>;
        }
        if (f.kind === "line") {
          const rs = routeStroke(f.style, color); const w = rs.width * (sel ? 1.35 : 1);
          return <g key={f.id} opacity={op}>
            {rs.casing && <polyline points={geom.map(P).join(" ")} fill="none" stroke="rgba(0,0,0,.45)" strokeWidth={w + 2.5} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />}
            {sel && !rs.casing && <polyline points={geom.map(P).join(" ")} fill="none" stroke="rgba(255,255,255,.35)" strokeWidth={w + 4} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />}
            <polyline points={geom.map(P).join(" ")} fill="none" stroke={rs.color} strokeWidth={w} strokeDasharray={rs.dash} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
            {name && k > fitK * 1.3 && <text x={geom[0][0] * W} y={geom[0][1] * H - 8 * s} fontSize={11 * s} fill="white" stroke="rgba(0,0,0,.6)" strokeWidth={3 * s} style={{ paintOrder: "stroke" }}>{name}</text>}
          </g>;
        }
        if (f.kind === "label") {
          return <text key={f.id} x={geom[0][0] * W} y={geom[0][1] * H} textAnchor="middle" fontSize={16 * s} className="font-display italic" fill={sel ? "var(--color-primary)" : "white"} stroke="rgba(0,0,0,.6)" strokeWidth={3.5 * s} style={{ paintOrder: "stroke" }} opacity={op}>{name || "Label"}</text>;
        }
        const [x, y] = [geom[0][0] * W, geom[0][1] * H];
        const ms = markerScale(f);
        const stamped=stampInfo(f.style.icon);
        const circular=!stamped&&(!!tokenPathOf(f)||(!bannerPathOf(f)&&!!typeOf(f)&&!symbolOf(f.style.icon)));
        const artworkSize = stamped ? stampSize(W,H,ms) * k : (circular ? TOKEN_DISPLAY_RADIUS*2 : bannerPathOf(f) ? 32 : 20) * ms;
        return <g key={f.id} data-marker-id={f.id} opacity={op}>
          {stamped && <StampArtwork icon={f.style.icon!} rotation={stampRotation(f.style)} point={geom[0]} scale={ms} W={W} H={H} spanKm={spanKm} clipPath="url(#map-stamps-clip)"/>}
          {(!stamped || sel || f.lore_entry_id) && <g transform={`translate(${x} ${y}) scale(${s})`}>
          {sel && (circular?<circle r={artworkSize/2+3} fill="none" className="stroke-primary" strokeWidth={1.5}/>:<rect x={-artworkSize / 2 - 3} y={-artworkSize / 2 - 3} width={artworkSize + 6} height={artworkSize + 6} rx={3} fill="none" className="stroke-primary" strokeWidth={1.5} />)}
          {!stamped && <g transform={`scale(${ms})`}>
          <MarkerArt type={typeOf(f)} token={tokenPathOf(f)} banner={bannerPathOf(f)} name={name} icon={f.style.icon} color={color} />
          </g>}
          {resourcesFor(f).slice(0, 5).map((id, i, arr) => { const r = symbolOf(id); return r ? <g key={id} transform={`translate(${(i - (arr.length - 1) / 2) * 17} 20)`}>
            <circle r={8} className="fill-background" stroke={color} strokeWidth={1.5} /><r.icon x={-5} y={-5} width={10} height={10} color={color} strokeWidth={2.5} /></g> : null; })}
          {((showMarkerLabels && !stamped) || sel) && name && <text x={artworkSize / 2 + 5} y={4} fontSize={13} fontWeight={600} fill="white" stroke="rgba(0,0,0,.65)" strokeWidth={3.5} style={{ paintOrder: "stroke" }}>{name}</text>}
          </g>}
        </g>;
      })}
      {fog && <g mask="url(#fog-mask)" pointerEvents="none" opacity={fog.opaque ? 0.96 : 0.55}>
        <rect width={W} height={H} className="fill-background" /><rect width={W} height={H} fill="url(#fog-hatch)" />
        <text x={W / 2} y={H / 2} textAnchor="middle" fontSize={22 * s} className="fill-muted-foreground font-display italic" opacity={0.7}>Terra incognita</text>
      </g>}
      {detailRect && <rect x={detailRect.x0 * W} y={detailRect.y0 * H} width={(detailRect.x1 - detailRect.x0) * W} height={(detailRect.y1 - detailRect.y0) * H} className="fill-primary/10 stroke-primary" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />}
      {inherited.length > 0 && <g opacity={0.55} pointerEvents="none" aria-label={`Outlines from ${parentName}`}>
        {inherited.map((f) => {
          if (f.kind==="marker" && stampInfo(f.style.icon)) return null;
          const c = f.style.color ?? layers.get(f.layer_id ?? "")?.color ?? "#c8913a"; const g = f.childGeom;
          if (f.kind === "area") return <polygon key={`i${f.id}`} points={g.map(P).join(" ")} fill="none" stroke={c} strokeWidth={1.5} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />;
          if (f.kind === "line") return <polyline key={`i${f.id}`} points={g.map(P).join(" ")} fill="none" stroke={c} strokeWidth={1.5} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />;
          return <g key={`i${f.id}`} transform={`translate(${g[0][0] * W} ${g[0][1] * H}) scale(${s})`}><g transform={`scale(${markerScale(f)})`}><MarkerArt type={typeOf(f)} token={tokenPathOf(f)} banner={bannerPathOf(f)} name={nameOf(f)} icon={f.style.icon} color={c} /></g>
            <text x={17 * markerScale(f) + 5} y={4} fontSize={11} fontStyle="italic" className="fill-foreground stroke-background" strokeWidth={3} style={{ paintOrder: "stroke" }}>{nameOf(f)}</text></g>;
        })}
      </g>}
      {fromChildren.length > 0 && <g pointerEvents="none" aria-label="Places from zoomed-in maps">
        {[...fromChildren].sort((a, b) => (a.kind === "area" ? 0 : a.kind === "line" ? 1 : 2) - (b.kind === "area" ? 0 : b.kind === "line" ? 1 : 2)).map((f) => { const c = f.style.color ?? layers.get(f.layer_id ?? "")?.color ?? "#c8913a"; const op = layers.get(f.layer_id ?? "")?.opacity ?? 1;
          if (f.kind==="marker" && stampInfo(f.style.icon)) return null;
          if (f.kind === "area") return <polygon key={`c${f.id}`} points={f.parentGeom.map(P).join(" ")} fill={suppressAreaFills ? "none" : c} fillOpacity={(f.style.fill ?? 0.2) * op} stroke={c} strokeOpacity={op} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />;
          if (f.kind === "line") return <polyline key={`c${f.id}`} points={f.parentGeom.map(P).join(" ")} fill="none" stroke={c} strokeOpacity={op} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />;
          return <g key={`c${f.id}`} opacity={op} transform={`translate(${f.parentPt[0] * W} ${f.parentPt[1] * H}) scale(${s})`}><g transform={`scale(${markerScale(f)})`}><MarkerArt type={typeOf(f)} token={tokenPathOf(f)} banner={bannerPathOf(f)} name={nameOf(f)} icon={f.style.icon} color={c} /></g>
            {showMarkerLabels && !stampInfo(f.style.icon) && <text x={17 * markerScale(f) + 5} y={4} fontSize={11} className="fill-foreground stroke-background" strokeWidth={3} style={{ paintOrder: "stroke" }}>{nameOf(f)}</text>}</g>; })}
      </g>}
      {ghosts.map((g, i) => (
        <g key={`g${i}`} pointerEvents="none">
          {g.geometry && <polygon points={g.geometry.map(P).join(" ")} className="fill-primary/10 stroke-primary" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />}
        <g transform={`translate(${g.x * W} ${g.y * H}) scale(${s})`}>
          <circle r={10} className="fill-primary/30 stroke-primary" strokeWidth={2} strokeDasharray="3 3" />
          <text x={14} y={4} fontSize={12} fontStyle="italic" className="fill-foreground stroke-background" strokeWidth={3.5} style={{ paintOrder: "stroke" }}>{i + 1}. {g.name}</text>
        </g></g>
      ))}
      {draft.length > 0 && tool === "detail" && (() => { const b = bbox(draft); return <g>
        <rect x={b.x0 * W} y={b.y0 * H} width={(b.x1 - b.x0) * W} height={(b.y1 - b.y0) * H} className="fill-primary/15 stroke-primary" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
        {draft.map((p, i) => <circle key={i} cx={p[0] * W} cy={p[1] * H} r={6 * s} className="fill-primary" />)}</g>; })()}
      {draft.length > 0 && tool !== "detail" && (
        <g>
          {tool === "area" || tool === "region" || tool === "ai" ? <polygon points={draft.map(P).join(" ")} className="fill-primary/20 stroke-primary" strokeWidth={2} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
            : <polyline points={draft.map(P).join(" ")} fill="none" className="stroke-primary" strokeWidth={2.5} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />}
          {(tool === "area" || tool === "region") && draft.length >= 3 && <circle cx={draft[0][0] * W} cy={draft[0][1] * H} r={14 * s} fill="none" className="stroke-primary" strokeWidth={2 * s} strokeDasharray={`${3 * s} ${3 * s}`} />}
          {draft.map((p, i) => <circle key={i} cx={p[0] * W} cy={p[1] * H} r={6 * s} className="fill-primary" stroke="white" strokeWidth={1.5 * s} />)}
        </g>
      )}
      {placementPreview && <g aria-label="Marker preview" pointerEvents="none" transform={`translate(${placementPreview.point[0] * W} ${placementPreview.point[1] * H}) scale(${s})`} opacity={0.65}>
        {placementPreview.token||!placementPreview.path?<TokenArtworkSvg path={placementPreview.token?placementPreview.path:undefined} type={placementPreview.type??""} name={placementPreview.name}/>:<MapBanner path={placementPreview.path} name={placementPreview.name} x={-16} y={-16} size={32}/>}
      </g>}
      {originalOutline&&<polyline points={[...originalOutline,...(features.find(f=>f.id===editId)?.kind==="area"?originalOutline.slice(0,1):[])].map(p=>`${p[0]*W},${p[1]*H}`).join(" ")} fill="none" stroke="white" strokeDasharray="5 5" strokeWidth={2/Math.max(.0001,k)} pointerEvents="none"/>}
      {editGeom && editGeom.map((p, i) => <Handle key={i} p={p} active={editVertex===i} onSelect={()=>onEditVertex(i)} onMove={(np) => setEditGeom(editGeom.map((q, j) => (j === i ? np : q)))} />)}
    </>
  );
}

/** Child map art composited into its coverage on the parent, feathered so it blends into the parent terrain. */
function ChildInset({ map, m, W, H,opacity=1 }: { map: MapRow; m: [number, number, number, number, number, number]; W: number; H: number;opacity?:number }) {
  const { data: url } = useSignedUrl(displayArtworkPath(map));
  if (!url) return null;
  const id = `inset-${map.id}`;
  return <g opacity={opacity} transform={`matrix(${m[0] * W} ${m[3] * H} ${m[1] * W} ${m[4] * H} ${m[2] * W} ${m[5] * H})`} pointerEvents="none">
    <defs>
      <filter id={`${id}-f`} x="-0.1" y="-0.1" width="1.2" height="1.2"><feGaussianBlur stdDeviation={0.035} /></filter>
      <mask id={`${id}-m`} maskUnits="userSpaceOnUse" x={0} y={0} width={1} height={1}><rect x={0.06} y={0.06} width={0.88} height={0.88} fill="white" filter={`url(#${id}-f)`} /></mask>
    </defs>
    <image href={url} x={0} y={0} width={1} height={1} preserveAspectRatio="none" mask={`url(#${id}-m)`} />
  </g>;
}

function SubTool({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <Button data-map-action variant="ghost" size="sm" aria-pressed={on} onClick={onClick} className={cn("h-11 shrink-0 px-3 text-xs", on ? "bg-primary/15 text-foreground ring-1 ring-primary" : "hover:bg-accent")}>{children}</Button>;
}

function MapBanner({ path, name, x, y, size }: { path?: string; name: string; x: number; y: number; size: number }) {
  const { data: url } = useSignedUrl(path);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return url && url !== failedUrl ? <image href={url} x={x} y={y} width={size} height={size} preserveAspectRatio="xMidYMid meet" aria-label={`${name} artwork`} onError={() => setFailedUrl(url)} pointerEvents="none" /> : <circle cx={x + size / 2} cy={y + size / 2} r={size / 4} className="fill-primary stroke-background" strokeWidth={2} />;
}

function MarkerArt({ type, token, banner, name, icon, color }: { type?: string; token?: string; banner?: string; name: string; icon?: string; color: string }) {
  if (token) return <TokenArtworkSvg path={token} type={type??""} name={name} fill={color}/>;
  if (banner) return <MapBanner path={banner} name={name} x={-16} y={-16} size={32} />;
  const symbol = symbolOf(icon);
  if (!symbol && type) return <GenericTokenSvg type={type} r={TOKEN_DISPLAY_RADIUS} fill={color} />;
  return symbol ? <><circle r={10} fill={color} className="stroke-background" strokeWidth={2} /><symbol.icon x={-6} y={-6} width={12} height={12} className="stroke-background" strokeWidth={2.5} /></> : <><circle r={8} fill={color} className="stroke-background" strokeWidth={2} /><circle r={2.5} className="fill-background" /></>;
}

function Handle({ p, onMove,active,onSelect }: { p: Pt; onMove: (p: Pt) => void;active:boolean;onSelect:()=>void }) {
  const { k, W, H, toNorm } = useViewport();
  const drag = useRef(false);
  return (
    <circle cx={p[0] * W} cy={p[1] * H} r={11 / k} className={active?"fill-primary stroke-background":"fill-background stroke-primary"} strokeWidth={2.5 / k} style={{ cursor: "move", touchAction: "none" }}
      onPointerDown={(e) => { e.stopPropagation();onSelect(); (e.target as Element).setPointerCapture(e.pointerId); drag.current = true; }}
      onPointerMove={(e) => { if (drag.current) { e.stopPropagation(); const n = toNorm(e.clientX, e.clientY); onMove([Math.min(1, Math.max(0, n[0])), Math.min(1, Math.max(0, n[1]))]); } }}
      onPointerUp={(e) => { e.stopPropagation(); drag.current = false; }} onPointerCancel={()=>{drag.current=false;}} />
  );
}

/** Dimmed parent map drawn around the child (in child pixel space) so panning past the edge keeps context. */
function ParentContext({ parent, map, W, H }: { parent: MapRow; map: MapRow; W: number; H: number }) {
  const { data: url } = useSignedUrl(displayArtworkPath(parent));
  const m = transformOf(map); const inv = m && invertAffine(m);
  if (!url || !inv || !parent.width || !parent.height) return null;
  const [a, b, c, d, e, f] = inv; const pW = parent.width, pH = parent.height;
  return <img src={url} alt="" aria-hidden draggable={false} className="pointer-events-none absolute left-0 top-0 max-w-none select-none opacity-40 saturate-50"
    style={{ width: pW, height: pH, transformOrigin: "0 0", transform: `matrix(${(a * W) / pW}, ${(d * H) / pW}, ${(b * W) / pH}, ${(e * H) / pH}, ${c * W}, ${f * H})` }} />;
}
