import {AtlasLorePlacementPanel} from "./AtlasLorePlacementPanel";
import {AtlasNamedSitesPanel,type SiteReviewAction} from "./AtlasNamedSitesPanel";
import {AtlasNamedRoutesPanel,type RouteReviewAction} from "./AtlasNamedRoutesPanel";
import {AtlasNamedWaterPanel,type WaterReviewAction} from "./AtlasNamedWaterPanel";
import {AtlasWorldInspectorPanel} from "./AtlasWorldInspectorPanel";
import {AtlasLivingGeographyPanel} from "./AtlasLivingGeographyPanel";
import {reviewNamedAtlasWater} from "@/lib/ek/ai/atlas-named-water.functions";
import {reviewNamedAtlasRoutes} from "@/lib/ek/ai/atlas-named-routes.functions";
import {reviewNamedAtlasSites} from "@/lib/ek/ai/atlas-named-sites.functions";
import {AtlasNamedGeographyPanel} from "./AtlasNamedGeographyPanel";
import {planNamedAtlasGeography} from "@/lib/ek/ai/atlas-named-geography.functions";
import {AtlasRegionOverlayPanel} from "./AtlasRegionOverlayPanel";
import {AtlasTerrainOverlayPanel} from "./AtlasTerrainOverlayPanel";
import type {TerrainPass,TerrainDensity} from "@/lib/ek/atlas-terrain-overlay";
import {generateAtlasRegionOverlay,getAtlasFinalArtwork,previewAtlasEnvironment} from "@/lib/ek/ai/atlas-region-overlay.functions";
import {DEFAULT_ATLAS_ENVIRONMENT,type AtlasEnvironmentStyle} from "@/lib/ek/atlas-environment-style";
import {AtlasCirculationPanel} from "@/components/ek/atlas/AtlasCirculationPanel";
import {AtlasSeasonalWaterPanel} from "@/components/ek/atlas/AtlasSeasonalWaterPanel";
import {developmentLayers,type DevelopmentLayer} from "@/lib/ek/atlas-overlay-proposals";
import {useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {atlasBuilderProgress,atlasBuilderStageLabels,builderStageForInspector,type AtlasBuilderStage} from "@/lib/ek/atlas-builder-stages";
import type {InspectorStage} from "@/lib/ek/atlas-world-inspector";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {cn} from "@/lib/utils";
import {SparkButton} from "@/components/ek/SparkButton";
import {mapCoinActions} from "@/lib/ek/coins";
import {atlasLayers} from "@/lib/ek/atlas-layer-model";
import {canRenderGuided,guidedPhysicalLayers,generatedGuidedLayers,nextGuidedLayer,GUIDED_PLANNING_LEASE_MS,type GuidedChange,type GuidedDraft,type GuidedRequest,type GuidedRevision,type GuidedPhysicalLayer,type GuidedPresentation} from "@/lib/ek/atlas-guided-draft";
import {changeGuidedAtlasDraft,getGuidedAtlasDraft,planGuidedAtlasDraft,repairGuidedAtlasBiomes} from "@/lib/ek/ai/atlas-guided-draft.functions";
import {physicalGrid} from "@/lib/ek/world-geography";
import {classifyBiome} from "@/lib/ek/climate";
import {DEFAULT_AXIAL_TILT,SEASON_PHASES,seasonalClimate,seasonalPhaseLabel,waterDistanceCells} from "@/lib/ek/atlas-seasonal-climate";
import {elevColor} from "@/lib/ek/elevation";
import {SURFACE_RAMPS} from "@/lib/ek/globe-survey";
import {polarIceDepth,POLAR_ICE_RGB} from "@/lib/ek/polar-settings";
import {worldPlanWarnings,plannedBiomeAt} from "@/lib/ek/world-plan";
import type {Pt} from "@/lib/ek/geometry";

type Preview="coastlines"|GuidedPhysicalLayer|"rainfall"|"circulation"|"seasonalWater"|"regions"|DevelopmentLayer;
const previewLabel=(id:Preview)=>id==="coastlines"?"Coastlines":id==="rainfall"?"Rainfall":id==="circulation"?"Circulation":id==="seasonalWater"?"Water & ice":id==="regions"?"Natural regions":atlasLayers[id].label;
const points=(pts:Pt[])=>pts.map(([x,y])=>x*1000+","+y*500).join(" ");
function LayerPreview({draft,view,blocked,onSaveClimate,onFeedback}:{draft:GuidedDraft;view:Preview;blocked:boolean;onSaveClimate:(axialTilt:number)=>void;onFeedback:(enabled:boolean)=>void}){
 const plan=draft.physical,coast=draft.request.approvedCoastlines;
 const elevationOnly=view==="elevation";
 const grid=useMemo(()=>plan?physicalGrid(elevationOnly?{...plan,lakes:[]}:plan,2,true,192):null,[plan,elevationOnly]);
 const [seasonal,setSeasonal]=useState(false);
 const [phase,setPhase]=useState(0);
 const savedTilt=plan?.seasonalClimate?.axialTilt;
 const [tilt,setTilt]=useState(savedTilt??DEFAULT_AXIAL_TILT);
 useEffect(()=>{setTilt(savedTilt??DEFAULT_AXIAL_TILT);},[savedTilt]);
 const climateOpen=draft.coastlineLocked&&draft.approved.length===2&&!draft.planning&&generatedGuidedLayers(draft).includes("climate");
 const [snow,setSnow]=useState(false);
 const climateView=view==="climate"||view==="rainfall";
 const waterDistance=useMemo(()=>grid&&climateView&&seasonal?waterDistanceCells(grid):undefined,[grid,climateView,seasonal]);
 const season=useMemo(()=>grid&&climateView&&seasonal?seasonalClimate(grid,phase,tilt,waterDistance):null,[grid,climateView,seasonal,phase,tilt,waterDistance]);
 const canvas=useRef<HTMLCanvasElement>(null);
 const raster=!!grid&&["elevation","climate","rainfall","biomes"].includes(view);
 const regions=draft.regions??[];
 const development=developmentLayers.includes(view as DevelopmentLayer)?draft.development?.[view as DevelopmentLayer]??[]:[];
 useEffect(()=>{
  const c=canvas.current;if(!c||!grid||!raster)return;
  c.width=grid.width;c.height=grid.height;const ctx=c.getContext("2d");if(!ctx)return;
  const image=ctx.createImageData(grid.width,grid.height);
  for(let i=0;i<grid.land.length;i++){
   if(!grid.land[i])continue;
   const rgb=view==="biomes"?[1,3,5].map(n=>parseInt((plannedBiomeAt(plan,[(i%grid.width+.5)/grid.width,(Math.floor(i/grid.width)+.5)/grid.height],false)??classifyBiome(grid.temperature[i],grid.rain[i],grid.heightM[i])).color.slice(n,n+2),16)):
    view==="elevation"?elevColor(grid.heightM[i],SURFACE_RAMPS.elevation):
    season&&snow?elevColor(season.snowWaterEquivalent[i],[[0,[65,83,102]],[20,[155,181,203]],[80,[218,231,239]],[250,[255,255,255]]]):
    view==="rainfall"?elevColor(season?season.precipitation[i]*SEASON_PHASES:grid.rain[i],SURFACE_RAMPS.rainfall):elevColor(season?season.temperature[i]:grid.temperature[i],SURFACE_RAMPS.temperature);
   image.data.set([...rgb,255],i*4);
  }
  ctx.putImageData(image,0,0);
 },[grid,view,raster,plan,season,snow]);
 return <div className="space-y-2">
  {climateView&&grid&&<details className="space-y-2 rounded border p-2 text-xs">
   <summary className="cursor-pointer font-medium">Annual climate model · {plan?.climateFeedback?"Circulation feedback":"Standard"}</summary>
   <p className="text-muted-foreground">Circulation feedback adds bounded effects from orbital insolation, pressure belts and upwind ocean heat to the original terrain climate. Reclassification uses these estimates, not painted colours. It is an approximate model.</p>
   <Button type="button" size="sm" variant="outline" disabled={blocked||!climateOpen} onClick={()=>{if(window.confirm("Save this annual climate model? Re-review climate and regenerate downstream proposals. Existing accepted rivers and lakes remain; reopen Hydrology separately if they need recalculation. Previous revisions remain available."))onFeedback(!plan?.climateFeedback);}}>{plan?.climateFeedback?"Return to standard model":"Use circulation feedback"}</Button>
   {!climateOpen&&<p className="text-muted-foreground">Reopen the climate layer to change its saved model.</p>}
  </details>}
  {climateView&&grid&&<details className="space-y-2 rounded border p-2 text-xs" open={seasonal||undefined}>
   <summary className="cursor-pointer font-medium">Seasonal climate {savedTilt===undefined?"preview":"· saved tilt "+savedTilt.toFixed(2)+"°"}</summary>
   <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={seasonal} onChange={e=>setSeasonal(e.target.checked)}/> Explore the orbit instead of the annual average</label>
   {seasonal&&<div className="space-y-2">
    <label className="block">Orbit · {seasonalPhaseLabel(phase)} ({phase+1}/{SEASON_PHASES})<input className="block min-h-10 w-full" type="range" min={0} max={SEASON_PHASES-1} step={1} value={phase} onChange={e=>setPhase(Number(e.target.value))}/></label>
    <label className="block">Axial tilt · {tilt.toFixed(1)}°<input className="block min-h-10 w-full" type="range" min={0} max={45} step={0.01} value={tilt} onChange={e=>setTilt(Number(e.target.value))}/></label>
    <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={snow} onChange={e=>setSnow(e.target.checked)}/> Show potential snowfall instead</label>
    <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={blocked||!climateOpen||savedTilt===tilt} onClick={()=>onSaveClimate(tilt)}>Save axial tilt to world</Button><Button type="button" size="sm" variant="ghost" onClick={()=>{setPhase(0);setTilt(savedTilt??DEFAULT_AXIAL_TILT);setSnow(false);}}>Reset preview</Button></div>
    <p className="text-muted-foreground">{!climateOpen?"Reopen Climate to save a new tilt. ":savedTilt===tilt?"This tilt is saved. ":"Preview changes are not saved until you choose Save axial tilt to world. "}Equal orbital steps, not calendar months. The saved setting travels with the world plan. Annual estimates change with tilt when circulation feedback is enabled; accepted water remains unchanged. Review climate and downstream layers before import.</p>
   </div>}
  </details>}
  <div className="relative overflow-hidden rounded border bg-white" style={{aspectRatio:"2 / 1"}}>
   <svg viewBox="0 0 1000 500" role="img" aria-label="Saved world coastline and selected geographic layer" className="absolute inset-0 h-full w-full">
    <rect width="1000" height="500" fill={view==="coastlines"?"white":"#31536c"}/>
    {view!=="coastlines"&&(["north","south"] as const).filter(p=>coast.poles[p]==="ice").map(p=>{
      const edge=p==="north"?0:500,line=Array.from({length:65},(_,i)=>{const x=1-i/64,y=polarIceDepth(x);return x*1000+","+(p==="north"?y*500:(1-y)*500);});
      return <polygon key={p} points={["0,"+edge,"1000,"+edge,...line].join(" ")} fill={"rgb("+POLAR_ICE_RGB.join(",")+")"}/>;
    })}
    {coast.rings.map((r,i)=><polygon key={i} points={points(r)} fill={view==="coastlines"?"#101010":"#c0bc99"}/>)}
    {plan&&view!=="coastlines"&&view!=="elevation"&&plan.lakes.map((l,i)=><polygon key={i} points={points(l.pts)} fill="#31536c"/>)}
   </svg>
   {raster&&<canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-label={season?(snow?"Potential seasonal snowfall":view==="rainfall"?"Seasonal precipitation intensity":"Seasonal temperature"):view+" modelled raster"}/>}
   {plan&&view!=="coastlines"&&<svg viewBox="0 0 1000 500" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
    {view==="elevation"&&<>{plan.elevation.ridges.map((r,i)=><polyline key={i} points={points(r.pts)} fill="none" stroke="#4b3f31" strokeWidth={1.5} vectorEffect="non-scaling-stroke"/>)}{plan.elevation.peaks.map((p,i)=><circle key={i} cx={p.x*1000} cy={p.y*500} r="4" fill="#fff7df" stroke="#392e22" strokeWidth="1.5"/>)}</>}
    {view==="hydrology"&&<>{plan.lakes.map((l,i)=><polygon key={i} points={points(l.pts)} fill="#45a8de" stroke="#12476b" strokeWidth="1"/>)}{plan.rivers.map((r,i)=><polyline key={i} points={points(r.pts)} stroke="#156d9e" strokeWidth="1.8" fill="none" vectorEffect="non-scaling-stroke"/>)}</>}
    {view==="biomes"&&plan.biomes.map((b,i)=><polygon key={i} points={points(b.pts)} fill="none" stroke={b.fantasy?"#c026d3":"#ffffff"} strokeDasharray="4 3" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>)}
    {development.map((f,i)=>f.kind==="line"?<polyline key={"dev"+i} points={points(f.geometry)} stroke="#eac67c" strokeWidth="2" strokeDasharray="4 2" fill="none" vectorEffect="non-scaling-stroke"/>:<g key={"dev"+i}><circle cx={f.geometry[0][0]*1000} cy={f.geometry[0][1]*500} r="5" fill={view==="resources"?"#e5b54d":"#f1e2bc"} stroke="#31352c" strokeWidth="1.6"/><text x={f.geometry[0][0]*1000+7} y={f.geometry[0][1]*500-5} fontSize="12" fill="#fff8d7" stroke="#1e293b" paintOrder="stroke" strokeWidth="2.4">{i+1}</text></g>)}
    {view==="regions"&&regions.map((r,i)=><polygon key={i} points={points(r.geometry)} fill="#f5dba522" stroke="#fff5d5" strokeDasharray="4 3" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>)}
   </svg>}
  </div>
  <p className="text-xs text-muted-foreground">{view==="coastlines"?"Black permanent land · white ocean. Polar sea ice is water, not land.":view==="elevation"?"Green lowland · brown highland · pale summits. Modelled relief, not a survey.":view==="hydrology"?"Blue rivers and lakes; review outlets and terrain warnings.":season&&snow?"Dark slate to white. Estimated potential snowfall in this orbital step (liquid water equivalent, not snow depth or accumulated cover).":view==="climate"?(season?"Cool blue to warm orange/red. Estimated seasonal temperature (°C).":"Cool blue to warm orange/red. Estimated annual temperature."):view==="rainfall"?(season?"Dry ochre to wet blue. Estimated precipitation intensity, shown on the same annualised colour scale (step rainfall × 12).":"Dry ochre to wet blue. Estimated annual rainfall."):view==="biomes"?"Modelled natural biomes; dashed outlines are proposed zones (purple for fantasy).":developmentLayers.includes(view as DevelopmentLayer)?development.length+" optional geographic proposals, not established lore.":regions.length+" proposed natural regions, calculated from this physical geography. Not political borders."}</p>
 </div>;
}
import {atlasFinalLabel,atlasFinalRequestLabel,type AtlasFinalArtist,type AtlasFinalRenderSettings} from "@/lib/ek/atlas-final-artwork";
import {StylePicker} from "./StylePicker";
export function AtlasGuidedWorkspace({projectId,owner,presentation,disabled,onRender,onBusy,onSetup,coastlineSource}:{projectId:string;owner:string|null;previewed?:boolean;presentation:GuidedPresentation|null;disabled:boolean;onRender:(revision:GuidedRevision,local:boolean|AtlasFinalArtist|"saved"|"source",artwork?:AtlasFinalRenderSettings)=>Promise<void>;onBusy:(busy:boolean)=>void;onSetup?:()=>void;coastlineSource?:ReactNode}){
 const qc=useQueryClient(),get=useServerFn(getGuidedAtlasDraft),change=useServerFn(changeGuidedAtlasDraft),plan=useServerFn(planGuidedAtlasDraft),regionImage=useServerFn(generateAtlasRegionOverlay),namedPlan=useServerFn(planNamedAtlasGeography),getOriginal=useServerFn(getAtlasFinalArtwork),previewEnvironment=useServerFn(previewAtlasEnvironment);
 const [sourcePreview,setSourcePreview]=useState<{id:string;url:string}|null>(null);
 const key=["atlas-guided-workspace",owner,projectId] as const;
 const scope=JSON.stringify([owner,projectId]),scopeRef=useRef(scope);scopeRef.current=scope;
 const query=useQuery({queryKey:key,enabled:!!owner,queryFn:()=>get({data:{projectId}}),retry:false,refetchOnWindowFocus:true,refetchInterval:q=>q.state.data?.current?.draft.planning?5000:false});
 const row=query.data?.current??null,draft=row?.draft??null;
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState(""),[view,setView]=useState<Preview>("coastlines");
 const [artistChoice,setArtistChoice]=useState<AtlasFinalArtist|null>(null),[styleChoice,setStyleChoice]=useState<string|null>(null),[artDirection,setArtDirection]=useState("");
 const finalArtist=artistChoice??draft?.finalArtwork?.artist??"seedream45",finalStyle=styleChoice??draft?.finalArtwork?.styleRef??draft?.request.styleRef??"builtin:painted";
 const [environmentChoice,setEnvironmentChoice]=useState<AtlasEnvironmentStyle|null>(null);
 const environment=environmentChoice??draft?.finalArtwork?.environment??DEFAULT_ATLAS_ENVIRONMENT;
 const [colourGuide,setColourGuide]=useState<{key:string;source:string}|null>(null);
 const colourKey=JSON.stringify([scope,row?.revision,environment]);
 const finalSettings:AtlasFinalRenderSettings={styleRef:finalStyle,direction:artDirection,environment};
 function changeEnvironment<K extends keyof AtlasEnvironmentStyle>(key:K,value:AtlasEnvironmentStyle[K]){setEnvironmentChoice({...environment,[key]:value});setColourGuide(null);}
 function openColourGuide(){
  if(!row||!canRenderGuided(row.draft))return;
  void work(async()=>{const r=await previewEnvironment({data:{projectId,expected:row.revision,environment}});if(!r.ok)throw Error(r.error);if(scopeRef.current===scope)setColourGuide({key:colourKey,source:r.source});});
 }
 const repairBiomes=useServerFn(repairGuidedAtlasBiomes);
 const reviewSites=useServerFn(reviewNamedAtlasSites),reviewRoutes=useServerFn(reviewNamedAtlasRoutes),reviewWater=useServerFn(reviewNamedAtlasWater);
 const working=useRef(false),currentScope=useRef(scope);
 useEffect(()=>{if(currentScope.current!==scope){currentScope.current=scope;setBusy(false);setNotice("");setError("");setView("coastlines");setArtistChoice(null);setStyleChoice(null);setArtDirection("");setEnvironmentChoice(null);setColourGuide(null);working.current=false;}},[scope]);
 useEffect(()=>{if(!draft?.physical)setView("coastlines");},[!!draft?.physical]);
 function accept(current:GuidedRevision){
  qc.setQueryData<Awaited<ReturnType<typeof get>>>(key,prev=>({current,history:[{revision:current.revision,createdAt:current.createdAt,coastlineLocked:current.draft.coastlineLocked,physical:!!current.draft.physical,approved:current.draft.approved.length,planning:!!current.draft.planning},...(prev?.history??[]).filter(h=>h.revision!==current.revision)].slice(0,12)}));
 }
 async function work(fn:()=>Promise<void>){
  if(working.current||disabled||!owner||query.isError||query.isPending)return;
  working.current=true;setBusy(true);onBusy(true);setNotice("");setError("");
  try{await fn();}
  catch(e){if(scopeRef.current===scope)setError(e instanceof Error?e.message:"Atlas draft operation failed.");}
  finally{void qc.invalidateQueries({queryKey:key});if(scopeRef.current===scope){working.current=false;setBusy(false);onBusy(false);}}
 }
 const blocked=busy||disabled||query.isPending||query.isError||!owner;
 function edit(action:GuidedChange){
  void work(async()=>{
   const r=await change({data:{projectId,expected:row?.revision??0,action}});
   if(!r.ok)throw Error(r.error);
   accept(r.current);
   if(scopeRef.current===scope){setNotice("Saved revision "+r.current.revision+".");if(action.kind==="capture"||action.kind==="captureAndLock"||action.kind==="restore"||action.kind==="unlock")setView("coastlines");if(action.kind==="approveTerrainOverlay")setView("climate");if(action.kind==="approveEnvironment")setView("biomes");if(action.kind==="approve"){const next=guidedPhysicalLayers[r.current.draft.approved.length];if(next)setView(next);}if(action.kind==="reopen"||action.kind==="generateLayer")setView(action.layer);if(action.kind==="generateRegions"||action.kind==="generateNaturalRegions"||action.kind==="reopenRegions")setView("regions");if(action.kind==="generateDevelopment"||action.kind==="reopenDevelopment")setView(action.layer);}
  });
 }
 function runSiteReview(action:SiteReviewAction){
  if(!row||!draft?.namedGeography?.approved||draft.approved.length!==4||draft.planning)return;
  void work(async()=>{const r=await reviewSites({data:{projectId,expected:row.revision,action}});if(!r.ok)throw Error(r.error);if(!r.current)throw Error("Site review was not saved.");accept(r.current);if(scopeRef.current===scope)setNotice(action.kind==="refresh"?"Live named places refreshed. Compatible existing positions retained; review the new and changed sites.":action.kind==="approve"?"Named site positions approved. The original artwork remains reusable.":"Named site review saved.");});
 }
 function runWaterReview(action:WaterReviewAction){
  if(!row||!draft?.namedGeography?.approved||draft.approved.length!==4||draft.planning)return;
  void work(async()=>{const r=await reviewWater({data:{projectId,expected:row.revision,action}});if(!r.ok)throw Error(r.error);if(!r.current)throw Error("Named water review was not saved.");accept(r.current);if(scopeRef.current===scope)setNotice(action.kind==="refresh"?"Named water identities matched against accepted geography. Review ambiguous or missing waters.":action.kind==="approve"?"Named water identities approved. Physical geography and saved artwork are unchanged.":"Named water review saved.");});
 }
 function runRouteReview(action:RouteReviewAction){
  if(!row||!draft?.namedGeography?.approved||!draft.namedSites?.approved||draft.approved.length!==4||draft.planning)return;
  void work(async()=>{const r=await reviewRoutes({data:{projectId,expected:row.revision,action}});if(!r.ok)throw Error(r.error);if(!r.current)throw Error("Route review was not saved.");accept(r.current);if(scopeRef.current===scope)setNotice(action.kind==="refresh"?"Named route proposals calculated from current lore and approved geography. Review viable and unresolved routes.":action.kind==="approve"?"Named routes approved; the original artwork remains reusable.":"Named route review saved.");});
 }
 function runNamedPlan(kind:"continents"|"regions"|"imageRegions"|"authored"|"reconcile",entryIds:string[]){
  if(!row||!draft||draft.physical||draft.planning||draft.regionStage!=="open")return;
  void work(async()=>{const r=await namedPlan({data:{projectId,expected:row.revision,kind,entryIds}});if(!r.ok)throw Error(r.error);accept(r.current);if(scopeRef.current===scope)setNotice(kind==="continents"?"Continent identity suggestions saved. Review the numbered outlines before approval.":kind==="authored"?"Authored coordinate proposals saved without an AI charge. Review the approximate outlines.":kind==="reconcile"?"Principal-region conflicts refined without an AI charge. Review the changed and unresolved outlines.":"Named area candidates saved. Review their layer, parent and missing entries.");});
 }
 function runRegionImage(direction:string){
  if(!row||!draft||draft.regionStage!=="open"||draft.planning||draft.physical)return;
  void work(async()=>{
   const r=await regionImage({data:{projectId,expected:row.revision,direction}});
   if(!r.ok)throw Error(r.error);
   accept(r.current);if(scopeRef.current===scope)setNotice("Region overlay clipped to your locked coastline and saved. Select and name areas before approving.");
  });
 }
 function runTerrainImage(direction:string,terrainPass:TerrainPass,terrainDensity:TerrainDensity){
  if(!row||!draft||!draft.coastlineLocked||draft.regionStage==="open"||draft.planning||draft.approved.length)return;
  void work(async()=>{
   const r=await regionImage({data:{projectId,expected:row.revision,direction,stage:"terrain",terrainPass,terrainDensity}});
   if(!r.ok)throw Error(r.error);accept(r.current);if(scopeRef.current===scope){setView("elevation");setNotice((terrainPass==="both"?"Combined terrain":terrainPass==="mountains"?"Mountain":"Lake")+" overlay saved. Review the retained features and calculated rivers.");}
  });
 }
 function runPlan(stage?:"elevation"|"biomes"){
  if(!row||!draft?.coastlineLocked||draft.planning||(!stage&&draft.physical)||stage&&nextGuidedLayer(draft)!==stage)return;
  void work(async()=>{
   const r=await plan({data:{projectId,expected:row.revision,...(stage?{stage}:{})}});
   if(!r.ok)throw Error(r.error);
   accept(r.current);if(scopeRef.current===scope){setNotice(stage?"Layer candidate saved. Review it before approval.":"Physical geography saved. Review the layers before requesting artwork.");setView(stage??"elevation");}
  });
 }
 const next=draft?.coastlineLocked?nextGuidedLayer(draft):undefined;
 const generated=draft?generatedGuidedLayers(draft):[];
 const viewedAvailable=view==="coastlines"||(view==="rainfall"||view==="circulation"||view==="seasonalWater")&&generated.includes("climate")||view==="regions"&&!!draft?.regions||generated.includes(view as GuidedPhysicalLayer)||developmentLayers.includes(view as DevelopmentLayer)&&draft?.development?.[view as DevelopmentLayer]!==undefined;
 const viewLayer=view==="rainfall"?"climate":view;
 const warnings=useMemo(()=>draft?.physical?worldPlanWarnings(draft.physical,2):[],[draft?.physical]);
 const progress=useMemo(()=>atlasBuilderProgress(draft),[draft]);
 const [selectedStage,setSelectedStage]=useState<AtlasBuilderStage|null>(null);
 const stageNavigation=useRef<HTMLOListElement>(null);
 const previousProgress=useRef<{scope:string;stage:AtlasBuilderStage}|null>(null);
 const activeStage=selectedStage&&progress.stages.some(s=>s.id===selectedStage&&s.available)?selectedStage:progress.current;
 useEffect(()=>{
  const previous=previousProgress.current;
  if(previous?.scope!==scope||previous.stage!==progress.current)setSelectedStage(null);
  if(previous?.scope===scope&&previous.stage!==progress.current)requestAnimationFrame(()=>{
   document.getElementById("atlas-builder-page-"+progress.current)?.focus({preventScroll:true});
   document.getElementById("atlas-builder-heading")?.scrollIntoView({block:"start",behavior:"smooth"});
  });
  previousProgress.current={scope,stage:progress.current};
 },[scope,progress.current]);
 useEffect(()=>{
  const nav=stageNavigation.current,button=nav?.querySelector('[aria-current="step"]');
  if(!nav||!button)return;
  const frame=nav.getBoundingClientRect(),item=button.getBoundingClientRect();
  if(item.left<frame.left)nav.scrollLeft-=frame.left-item.left;
  else if(item.right>frame.right)nav.scrollLeft+=item.right-frame.right;
 },[activeStage]);
 useEffect(()=>{
  if(activeStage==="coastlines"||activeStage==="geography")setView("coastlines");
  else if(activeStage==="terrain")setView(next&&generated.includes(next)?next:generated.at(-1)??"coastlines");
  else if(activeStage==="places")setView(draft?.regions?"regions":generated.includes("biomes")?"biomes":"coastlines");
  else setView(generated.includes("biomes")?"biomes":"coastlines");
  // Change the default preview when visiting a page, not while reviewing layers on that page.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[activeStage,scope]);
 function navigateStage(id:AtlasBuilderStage){
  if(!progress.stages.some(s=>s.id===id&&s.available))return;
  setSelectedStage(id);
  requestAnimationFrame(()=>{
   const page=document.getElementById("atlas-builder-page-"+id);
   page?.focus({preventScroll:true});
   document.getElementById("atlas-builder-heading")?.scrollIntoView({block:"start",behavior:"smooth"});
  });
 }
 function navigateInspector(stage:InspectorStage){
  const page=builderStageForInspector(stage);
  if(!page)return;
  const state=progress.stages.find(s=>s.id===page);
  if(!state?.available){setNotice(state?.lockedReason??"Complete the preceding map stage first.");return;}
  setSelectedStage(page);
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   const target=document.getElementById("atlas-review-"+stage);
   if(!target){document.getElementById("atlas-builder-heading")?.scrollIntoView({block:"start",behavior:"smooth"});return;}
   if(target instanceof HTMLDetailsElement)target.open=true;
   let parent=target.parentElement;while(parent){if(parent instanceof HTMLDetailsElement)parent.open=true;parent=parent.parentElement;}
   target.scrollIntoView({block:"start",behavior:"smooth"});
  }));
 }
 const currentIndex=progress.stages.findIndex(s=>s.id===activeStage),previousStage=progress.stages[currentIndex-1],followingStage=progress.stages[currentIndex+1];
 const pageDescription=activeStage==="coastlines"?"Review the shape of your land and oceans, then approve the coastline to keep later layers aligned.":activeStage==="geography"?"Match your continents and regions to their world lore. Each region stays within its parent landmass.":activeStage==="terrain"?"Add mountains, rivers and lakes, then review the calculated climate and biomes.":activeStage==="places"?(progress.pendingReviews.length?"Finish the named detail reviews you have already started before opening artwork. Other detail tools remain optional.":progress.regionsRequired?"Review your natural regions before artwork. Named places and the other detail tools are optional.":"Add places, routes and other details when you need them. You can continue straight to artwork."):"Choose the appearance of your reviewed world. You will preview the finished map before adding it to Atlas.";
 if(!owner)return null;
 return <section id="atlas-guided-world" className="min-w-0 max-w-full scroll-mt-20 space-y-4" aria-label="Saved guided world generation">
  <header className="flex flex-wrap items-start justify-between gap-3">
   <div className="min-w-0"><p className="text-sm font-medium">Saved world draft{row?" · revision "+row.revision:""}</p><p className="mt-1 text-xs text-muted-foreground">{draft?.sourceArtwork?"Original artwork retained · review each geographic layer":"Your approved steps are saved as you go."}</p></div>
   {onSetup&&<Button type="button" variant="outline" size="sm" disabled={busy||disabled||!!draft?.planning} onClick={onSetup}>New map settings</Button>}
  </header>
  {draft&&<nav aria-label="World builder stages" className="min-w-0">
   <ol ref={stageNavigation} className="flex gap-2 overflow-x-auto pb-1 md:grid md:grid-cols-5">{progress.stages.map((item,i)=><li key={item.id} className="min-w-36 flex-1 md:min-w-0"><button type="button" aria-current={item.id===activeStage?"step":undefined} aria-controls={"atlas-builder-page-"+item.id} title={item.lockedReason} disabled={!item.available} onClick={()=>navigateStage(item.id)} className={cn("h-full min-h-20 w-full rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",item.id===activeStage?"border-primary bg-primary/10":"bg-card hover:border-primary/50")}><span className="block text-xs text-muted-foreground">{item.complete?"✓ ":""}{i+1}{item.optional?" · Optional":""}</span><span className="mt-1 block text-sm font-medium leading-tight">{item.label}</span><span className="mt-1 block text-[11px] leading-snug text-muted-foreground">{item.lockedReason??(item.id===activeStage?"Viewing":item.complete?"Ready to revisit":item.optional?"Add when needed":"Ready to review")}</span></button></li>)}</ol>
  </nav>}
  {query.isPending?<p role="status" className="rounded-xl border p-4 text-sm">Reading saved workspace…</p>:query.isError?<div className="space-y-3 rounded-xl border p-4"><p role="alert" className="text-sm text-destructive">Could not read the saved workspace. It has not been replaced.</p><Button type="button" variant="outline" disabled={query.isFetching} onClick={()=>void query.refetch()}>Retry saved workspace</Button></div>:<>
   {row&&draft?<>
    {draft.planning&&<div role="status" className="space-y-2 rounded border p-2 text-xs">
     <p>{draft.planning.stage==="regionOverlay"?(draft.request.focusEntryId?"Geographic proposal":"Region overlay"):draft.planning.stage==="terrainOverlay"?"Mountain and lake overlay":draft.planning.stage==="finalArtwork"?"Final artwork":draft.planning.stage?atlasLayers[draft.planning.stage].label:"Combined terrain"} planning is recorded as in progress. Do not submit a duplicate paid request. Refresh to check its saved result.</p>
     {Date.now()-draft.planning.startedAt>=GUIDED_PLANNING_LEASE_MS&&<Button type="button" size="sm" variant="outline" disabled={blocked} onClick={()=>{if(window.confirm("The recorded request is old. Check your coin history first. Recover the workspace without automatically retrying the paid request?"))edit({kind:"recover"});}}>Recover interrupted planning</Button>}
    </div>}

    {draft.error&&<p role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{draft.error}</p>}
    <div id="atlas-builder-heading" className="scroll-mt-24 rounded-xl bg-muted/40 p-4"><p className="text-xs text-muted-foreground">Step {currentIndex+1} of {progress.stages.length}{activeStage==="places"&&!progress.regionsRequired&&!progress.pendingReviews.length?" · Optional":""}</p><h4 className="mt-1 font-display text-xl">{atlasBuilderStageLabels[activeStage]}</h4><p className="mt-1 text-sm text-muted-foreground">{pageDescription}</p></div>
    <div className={cn("grid min-w-0 gap-4",activeStage!=="geography"&&"lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]")}>
     {activeStage!=="geography"&&<aside className="min-w-0 self-start space-y-3 rounded-xl border bg-card p-3 lg:sticky lg:top-24 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto" aria-label="Map preview">
      <label className="block space-y-1.5"><span className="text-sm font-medium">Map preview</span><select aria-label="Preview map layer" value={view} onChange={e=>setView(e.target.value as Preview)} className="min-h-11 w-full rounded-lg border bg-background p-2 text-sm">{(["coastlines",...generated,...(generated.includes("climate")?["rainfall","circulation","seasonalWater"]:[]),...(draft.regions?["regions"]:[]),...developmentLayers.filter(id=>draft.development?.[id]!==undefined)] as Preview[]).map(id=><option key={id} value={id}>{previewLabel(id)}</option>)}</select></label>
    {viewedAvailable&&view==="seasonalWater"&&draft.physical?<AtlasSeasonalWaterPanel key={scope} terrain={{geography:draft.physical,elevation:draft.physical.elevation,latitudes:draft.physical.latitudes,spanKm:draft.physical.spanKm??40000,seasonalClimate:draft.physical.seasonalClimate,climateFeedback:draft.physical.climateFeedback}}/>:viewedAvailable&&view==="circulation"&&draft.physical?<AtlasCirculationPanel key={scope} geography={draft.physical} latitudes={draft.physical.latitudes} axialTilt={draft.physical.seasonalClimate?.axialTilt} basins={draft.namedGeography?.approved?draft.namedGeography.areas.filter(a=>a.kind==="marine"&&a.layer==="ocean").map(a=>({entryId:a.entryId,name:a.name,geometry:a.geometry})):[]}/>:viewedAvailable?<LayerPreview key={scope} draft={draft} view={view} blocked={blocked} onSaveClimate={axialTilt=>edit({kind:"setSeasonalClimate",settings:{version:1,axialTilt}})} onFeedback={enabled=>edit({kind:"setClimateFeedback",enabled})}/>:<p className="rounded border p-3 text-xs">This layer has no candidate yet. Generate it in this step using the approved geography.</p>}

     </aside>}
     <div className="min-w-0 space-y-3">
      <section id="atlas-builder-page-coastlines" hidden={activeStage!=="coastlines"} tabIndex={-1} aria-label="Coastline review" className="min-w-0 space-y-3 outline-none">
    <details className="space-y-1 text-xs" open>
     <summary className="cursor-pointer font-medium">Land & oceans · {draft.coastlineLocked?"Approved and locked":"Draft"}</summary>
     {draft.coastlineLocked?<Button type="button" size="sm" variant="outline" disabled={blocked||!!draft.planning} onClick={()=>{if(window.confirm("Unlock the coastline? The current physical draft and downstream approvals will be cleared from the active revision. Earlier revisions stay in history."))edit({kind:"unlock"});}}>Unlock coastline</Button>:<Button type="button" size="sm" disabled={blocked||view!=="coastlines"} onClick={()=>edit({kind:"lock"})}>Approve silhouette &amp; continue</Button>}
    </details>
    {draft.sourceArtwork&&<details className="min-w-0 space-y-2 rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Original artwork · {draft.sourceArtwork.width} × {draft.sourceArtwork.height}</summary><Button type="button" size="sm" variant="outline" disabled={blocked} onClick={()=>void work(async()=>{const original=draft.sourceArtwork;if(!original)return;const r=await getOriginal({data:{projectId,expected:row.revision,sourceArtwork:true}});if(!r.ok)throw Error(r.error);if(scopeRef.current===scope)setSourcePreview({id:original.id,url:r.source});})}>Open saved original · free</Button>{sourcePreview?.id===draft.sourceArtwork.id&&<img src={sourcePreview.url} alt="Original native world artwork" className="block w-full rounded border"/>}</details>}

       {coastlineSource&&!draft.sourceArtwork&&<details className="min-w-0 rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Original coastline image</summary><div className="mt-3 space-y-2">{coastlineSource}</div></details>}
      </section>
      <section id="atlas-builder-page-geography" hidden={activeStage!=="geography"} tabIndex={-1} aria-label="Continent and region review" className="min-w-0 space-y-3 outline-none">
    {draft.coastlineLocked&&!draft.planning&&!!draft.request.focusEntryId&&(!draft.physical||draft.namedGeography)&&<details id="atlas-review-geography" key={"named:"+String(draft.regionStage==="open")} open className="scroll-mt-20 min-w-0 rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Named continents &amp; regions · {draft.namedGeography?.approved?"Approved":"Review"}</summary><div className="mt-2"><AtlasNamedGeographyPanel key={scope+":"+draft.request.focusEntryId} draft={draft} projectId={projectId} blocked={blocked} onChange={edit} onPlan={runNamedPlan}/></div></details>}
    {draft.coastlineLocked&&!draft.planning&&draft.namedGeography&&!draft.namedGeography.approved&&!draft.physical&&<Button type="button" variant="ghost" size="sm" disabled={blocked} onClick={()=>{if(window.confirm("Leave named geography and use the anonymous planning overlay instead? Current named candidates are cleared from this revision; earlier revisions are retained."))edit({kind:"openRegionOverlay"});}}>Alternative · anonymous planning areas</Button>}
    {draft.request.focusEntryId&&!draft.namedGeography?<details className="rounded border p-2" open={draft.regionOverlay?.version===1||undefined}><summary className="cursor-pointer text-sm font-medium">{draft.regionOverlay?"Saved colour regions":"Alternative · colour planning regions"}</summary>{draft.coastlineLocked&&!draft.planning&&!draft.namedGeography&&(!draft.physical||draft.regionOverlay)&&<AtlasRegionOverlayPanel key={scope+":"+JSON.stringify(draft.request.approvedCoastlines)} coast={draft.request.approvedCoastlines} overlay={draft.regionOverlay} stage={draft.regionStage} blocked={blocked} editable={!draft.physical} onGenerate={runRegionImage} onChange={overlay=>edit({kind:"setRegionOverlay",overlay})} onApprove={()=>edit({kind:"approveRegionOverlay"})} onSkip={()=>edit({kind:"skipRegionOverlay"})} onOpen={()=>edit({kind:"openRegionOverlay"})} onRepair={()=>edit({kind:"repairRegionOverlay"})}/>}</details>:draft.coastlineLocked&&!draft.planning&&!draft.namedGeography&&(!draft.physical||draft.regionOverlay)&&<AtlasRegionOverlayPanel key={scope+":"+JSON.stringify(draft.request.approvedCoastlines)} coast={draft.request.approvedCoastlines} overlay={draft.regionOverlay} stage={draft.regionStage} blocked={blocked} editable={!draft.physical} onGenerate={runRegionImage} onChange={overlay=>edit({kind:"setRegionOverlay",overlay})} onApprove={()=>edit({kind:"approveRegionOverlay"})} onSkip={()=>edit({kind:"skipRegionOverlay"})} onOpen={()=>edit({kind:"openRegionOverlay"})} onRepair={()=>edit({kind:"repairRegionOverlay"})}/>}

       {draft.coastlineLocked&&draft.regionStage==="open"&&!draft.namedGeography&&!draft.regionOverlay&&!draft.planning&&<div className="space-y-2 rounded-xl border p-3"><p className="text-sm text-muted-foreground">No regions to add yet? You can build terrain now and add more detail later in Atlas.</p><Button type="button" variant="outline" className="min-h-11 h-auto whitespace-normal" disabled={blocked} onClick={()=>edit({kind:"skipRegionOverlay"})}>Continue to terrain without regions</Button></div>}
       {draft.physical&&!draft.namedGeography&&!draft.regionOverlay&&<p className="rounded-xl border p-4 text-sm text-muted-foreground">This draft continued without an initial region overlay. Its saved natural regions are available in Places.</p>}
      </section>
      <section id="atlas-builder-page-terrain" hidden={activeStage!=="terrain"} tabIndex={-1} aria-label="Terrain and environment review" className="min-w-0 space-y-3 outline-none">
       {!draft.planning&&draft.coastlineLocked&&draft.regionStage!=="open"&&<>
     {(!draft.approved.length||draft.terrainOverlay)&&<details key={"terrain:"+String(draft.approved.length===0)} open={draft.approved.length===0||undefined} className="min-w-0 rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Mountains, rivers &amp; lakes · {draft.approved.length>=2?"Reviewed":"Review terrain"}</summary><div className="mt-2"><AtlasTerrainOverlayPanel key={scope+":"+JSON.stringify(draft.request.approvedCoastlines)} coast={draft.request.approvedCoastlines} overlay={draft.terrainOverlay} physical={draft.physical} blocked={blocked} editable={!draft.approved.length} onGenerate={runTerrainImage} onCalculate={!draft.physical?()=>edit({kind:"generateLayer",layer:"elevation",seed:crypto.getRandomValues(new Uint32Array(1))[0]}):undefined} onApprove={()=>{if(window.confirm("Approve the reviewed mountain and lake candidate, and calculate climate and natural biomes?"))edit({kind:"approveTerrainOverlay"});}}/></div></details>}
     {draft.terrainOverlay&&draft.approved.length===2&&generated.length===4&&<div className="space-y-2 rounded border p-2"><p className="text-xs font-medium">Climate and natural biomes are calculated. Review their previews.</p><Button type="button" size="sm" disabled={blocked||view!=="climate"&&view!=="biomes"&&view!=="rainfall"} onClick={()=>{if(window.confirm("Approve the calculated environment? Climate and biomes remain editable through advanced layer controls."))edit({kind:"approveEnvironment"});}}>Approve environment</Button></div>}
     <details id="atlas-review-terrain" className="scroll-mt-20 space-y-2 rounded border p-2" open={!!next&&!draft.terrainOverlay&&(draft.approved.length>0||!!draft.physical||!!draft.error||!!error)||undefined}><summary className="cursor-pointer text-sm font-medium">Individual physical layers · {draft.approved.length}/4 approved</summary>
     {next&&<div className="space-y-2 rounded-lg border p-3">
      <h4 className="font-medium text-sm">Next · {atlasLayers[next].label}</h4>
      <p className="text-xs text-muted-foreground">{next==="elevation"?"Build connected mountain belts and relief from the approved land, or let Spark plan just the named elevation features from your lore.":next==="hydrology"?"Calculate downhill rivers and plausible inland lakes from approved elevation and preliminary rainfall. No elevation changes.":next==="climate"?"Calculate the annual temperature and rainfall fields from accepted terrain and water.": "Classify natural environments from climate, or ask Spark to propose lore-aware and fantasy biome zones."}</p>
      <Button type="button" className="h-auto min-h-11 w-full whitespace-normal" variant="outline" disabled={blocked} onClick={()=>edit({kind:"generateLayer",layer:next,seed:crypto.getRandomValues(new Uint32Array(1))[0]})}>{generated.includes(next)?"Regenerate":"Generate"} {next==="elevation"?"elevation":next==="hydrology"?"rivers & lakes":next==="climate"?"climate":"natural biomes"} · free</Button>
      {(next==="elevation"||next==="biomes")&&<SparkButton type="button" actions={["write"]} className="w-full" disabled={blocked} onClick={()=>runPlan(next)}>Spark · {next==="elevation"?"lore-aware elevation only":"lore-aware biome zones only"}</SparkButton>}
      {generated.includes(next)&&<p className="text-xs text-muted-foreground">Regenerating this open layer replaces its current candidate and later candidates, never approved upstream layers. Earlier revisions are retained.</p>}
      {!draft.physical&&<details className="rounded border p-2 text-xs"><summary>Alternative · combined physical planning</summary><p className="my-2 text-muted-foreground">One legacy Spark request produces a candidate for all four physical layers. Keep this screen open during paid planning.</p><SparkButton type="button" actions={["write"]} className="w-full" disabled={blocked} onClick={()=>runPlan()}>Plan all physical layers together</SparkButton></details>}
      {generated.includes(next)&&<Button type="button" size="sm" variant="ghost" onClick={()=>setView(next)}>Review current candidate</Button>}
     </div>}
     <div className="space-y-1.5">{guidedPhysicalLayers.map(id=>{
      const approved=draft.approved.includes(id),available=generated.includes(id);
      return <div key={id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-xs">
       <span className="font-medium">{atlasLayers[id].label} · {approved?"Approved":id===next?available?"Review next":"Generate next":"Awaiting previous layers"}</span>
       {approved?<Button type="button" size="sm" variant="ghost" disabled={blocked} onClick={()=>{if(window.confirm("Reopen this layer and its downstream approvals? The saved candidate remains in place. Dependent overlay proposals and lore bindings will need review."))edit({kind:"reopen",layer:id});}}>Reopen</Button>:id===next&&available?<Button type="button" size="sm" disabled={blocked||viewLayer!==id} onClick={()=>edit({kind:"approve",layer:id})}>Approve layer</Button>:null}
      </div>;
     })}</div>
     {draft.physical?.biomeZoneReview&&<div className="rounded border p-2 text-xs space-y-1" role="status"><p className="font-medium">Lore biome placement review</p><p>{draft.physical.biomeZoneReview.accepted} accepted zone(s). Natural climate biomes remain underneath.</p>{draft.physical.biomeZoneReview.adjusted.length>0&&<p>Clipped to approved dry land: {draft.physical.biomeZoneReview.adjusted.join(", ")}.</p>}{draft.physical.biomeZoneReview.omitted.length>0&&<><p className="font-medium">Not placed:</p><ul className="list-disc pl-4">{draft.physical.biomeZoneReview.omitted.map((z,i)=><li key={i}>{z.kind} · {({"unknown":"unknown or ambiguous biome","unsupported-fantasy":"not supported by selected lore","invalid-outline":"invalid outline","outside-dry-land":"insufficient dry-land area","outside-parent-continent":"outside its approved parent continent or insufficient dry land","geometry-budget":"boundary budget exceeded"})[z.reason]}</li>)}</ul><p>Review omitted lore before approving. Existing coastlines, water and terrain have not changed.</p></>}</div>}
     {warnings.length>0&&<details className="rounded border p-2 text-xs"><summary className="cursor-pointer">Physical model review notes ({warnings.length})</summary><ul className="mt-1 list-disc space-y-1 pl-4">{warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
     {draft.physical&&<details className="rounded border p-2 text-xs"><summary>Replace all physical candidates</summary><p className="my-2 text-muted-foreground">Reopen elevation before discarding the whole candidate. Saved coastline and previous revisions remain.</p><Button type="button" variant="outline" size="sm" disabled={blocked||draft.approved.length>0} onClick={()=>{if(window.confirm("Discard this physical candidate from the active revision? Earlier revisions remain saved."))edit({kind:"discardPhysical"});}}>Discard physical draft</Button></details>}
     </details>

       </>}
      </section>
      <section id="atlas-builder-page-places" hidden={activeStage!=="places"} tabIndex={-1} aria-label="Places and optional map details" className="min-w-0 space-y-3 outline-none">
       {progress.pendingReviews.length>0&&<div className="space-y-2 rounded-xl border bg-card p-3"><p className="text-sm font-medium">Ready for your review</p><div className="flex flex-wrap gap-2">{progress.pendingReviews.map(item=><Button key={item.stage} type="button" variant="outline" size="sm" className="min-h-11" onClick={()=>navigateInspector(item.stage)}>{item.label}</Button>)}</div></div>}
       {!draft.planning&&draft.coastlineLocked&&draft.regionStage!=="open"&&<>
     {draft.approved.length===4&&<details className="space-y-2 rounded-xl border p-3" open={progress.regionsRequired||undefined}>
      <summary className="cursor-pointer text-sm font-medium">Natural regions · {draft.regionsApproved?"Reviewed":draft.request.regionDensity==="off"?"Skipped":progress.regionsRequired?"Review needed":draft.regions?"Draft ready · optional":"Optional"}</summary>
      {draft.regionTraceReview&&<div className="rounded border p-2 space-y-1 text-xs" role="status"><p className="font-medium">Approved colour conversion · {(draft.regionTraceReview.coverage*100).toFixed(1)}% of marked land represented</p><p>{draft.regionTraceReview.covered.toLocaleString()} / {draft.regionTraceReview.marked.toLocaleString()} marked cells represented as editable areas. The original colour overlay is unchanged.</p>{draft.regionTraceReview.missingLabels.length>0&&<p>Independent regions with no editable part: {draft.regionTraceReview.missingLabels.join(", ")}{(draft.regionTraceReview.missingCount??0)>draft.regionTraceReview.missingLabels.length?" and "+((draft.regionTraceReview.missingCount??0)-draft.regionTraceReview.missingLabels.length)+" more":""}.</p>}{draft.regionTraceReview.coverage<.95&&<p>Some small or complex parts could not fit the editable geometry budget. Review the recovered outlines before approval; no missing parts were reassigned.</p>}</div>}
      <p className="text-xs text-muted-foreground">{draft.regionStage==="approved"&&draft.regionOverlay?"Convert your approved coloured overlay to editable vector areas. Separate disconnected pieces receive separate anchors. Review the traced outlines; they are not political ownership.":"Draft natural regions follow the accepted geography, not kingdoms or cultural claims. Once named geography is approved, these anonymous areas are optional; generate them only if you need additional planning or political placement anchors."}</p>
      {draft.request.regionDensity!=="off"&&<><Button type="button" variant="outline" className="w-full h-auto min-h-11 whitespace-normal" disabled={blocked||!!draft.regionsApproved} onClick={()=>edit({kind:"generateRegions"})}>{draft.regionStage==="approved"&&draft.regionOverlay?"Trace approved overlay into regions":(draft.regions?"Regenerate":"Generate")+" natural regions"} · free</Button>{draft.regionStage==="approved"&&draft.regionOverlay&&!draft.regionsApproved&&<Button type="button" variant="ghost" size="sm" disabled={blocked} onClick={()=>{if(window.confirm("Use independently calculated natural regions instead of the approved image overlay for editable areas? The original image mask is kept."))edit({kind:"generateNaturalRegions"});}}>Alternative · calculate natural regions</Button>}{draft.regions&&<><Button type="button" size="sm" variant="ghost" onClick={()=>setView("regions")}>Review {draft.regions.length} regions</Button>{draft.regionsApproved?<Button type="button" size="sm" variant="ghost" disabled={blocked} onClick={()=>{if(window.confirm("Reopen natural regions? Dependent development proposals and region/site lore placements will be cleared from this revision. Earlier revisions and continent links are retained."))edit({kind:"reopenRegions"});}}>Reopen regions</Button>:<Button type="button" size="sm" disabled={blocked||view!=="regions"} onClick={()=>edit({kind:"approveRegions"})}>Approve regions</Button>}</>}</>}
     </details>}
     {draft.approved.length===4&&(draft.request.regionDensity==="off"||draft.regionsApproved||draft.namedGeography?.approved)&&<details className="space-y-2 rounded border p-3"><summary className="cursor-pointer text-sm font-medium">Optional · resources, civilisation &amp; trade</summary>
      <p className="text-xs text-muted-foreground">Generate draft map features based on terrain, climate, water and resources. Resource candidates are distributed across viable reviewed non-polar landmasses first, then by biome diversity. No new lore entries, political ownership, confirmed deposits or populations are invented. Only approved proposals are imported.</p>
      {developmentLayers.map(id=>{const d=draft.development,approved=!!d?.approved.includes(id),next=developmentLayers[d?.approved.length??0]===id,candidates=d?.[id];
       return <div key={id} className="space-y-2 rounded border p-2 text-xs"><strong>{atlasLayers[id].label} · {approved?"Approved":next?"Open":"Awaiting previous layer"}</strong>
       {next&&!approved&&<Button type="button" variant="outline" size="sm" disabled={blocked} onClick={()=>edit({kind:"generateDevelopment",layer:id})}>{candidates?"Regenerate":"Generate"} proposals · free</Button>}
       {candidates&&<><Button type="button" variant="ghost" size="sm" onClick={()=>setView(id)}>Review {candidates.length} proposals</Button>{view===id&&<ol className="list-decimal space-y-1 pl-4">{candidates.map((f,i)=><li key={i}><b>{f.label}</b> · {f.note}</li>)}</ol>}</>}
       {approved?<Button type="button" variant="ghost" size="sm" disabled={blocked} onClick={()=>{if(window.confirm("Reopen this layer? Dependent proposals and their lore placements will be cleared from the active revision, but history is retained."))edit({kind:"reopenDevelopment",layer:id});}}>Reopen</Button>:next&&candidates&&<Button type="button" size="sm" disabled={blocked||view!==id} onClick={()=>edit({kind:"approveDevelopment",layer:id})}>Approve proposals</Button>}</div>;
      })}
      <p className="text-xs text-muted-foreground">Political boundaries and cultural claims must be established from lore and history. Use the existing-lore placement step below or edit the political and influence layers after import rather than treating geographic suitability as ownership.</p>
     </details>}
     {draft.approved.length===4&&draft.namedGeography?.approved&&draft.physical&&!draft.planning&&<details id="atlas-review-water" className="scroll-mt-24 space-y-3 rounded-xl border p-3" open={!!draft.namedWater&&!draft.namedWater.approved||undefined}><summary className="cursor-pointer text-sm font-medium">Named water · {draft.namedWater?.approved?"Reviewed":draft.namedWater?"Review needed":"Optional"}</summary><div className="pt-2"><AtlasNamedWaterPanel key={scope+":"+draft.namedGeography.worldEntryId} projectId={projectId} revision={row.revision} draft={draft} disabled={blocked} onReview={runWaterReview}/></div></details>}
     {draft.approved.length===4&&draft.namedGeography?.approved&&draft.physical&&!draft.planning&&<details id="atlas-review-sites" className="scroll-mt-24 space-y-3 rounded-xl border p-3" open={!!draft.namedSites&&!draft.namedSites.approved||undefined}><summary className="cursor-pointer text-sm font-medium">Named places · {draft.namedSites?.approved?"Reviewed":draft.namedSites?"Review needed":"Optional"}</summary><div className="pt-2"><AtlasNamedSitesPanel key={scope+":"+draft.namedGeography.worldEntryId} projectId={projectId} revision={row.revision} draft={draft} disabled={blocked} onReview={runSiteReview}/></div></details>}
     {draft.approved.length===4&&draft.namedGeography?.approved&&draft.namedSites?.approved&&draft.physical&&!draft.planning&&<details id="atlas-review-routes" className="scroll-mt-24 space-y-3 rounded-xl border p-3" open={!!draft.namedRoutes&&!draft.namedRoutes.approved||undefined}><summary className="cursor-pointer text-sm font-medium">Named routes · {draft.namedRoutes?.approved?"Reviewed":draft.namedRoutes?"Review needed":"Optional"}</summary><div className="pt-2"><AtlasNamedRoutesPanel key={scope+":"+draft.namedGeography.worldEntryId} projectId={projectId} revision={row.revision} draft={draft} disabled={blocked} onReview={runRouteReview}/></div></details>}
     {draft.approved.length===4&&<details id="atlas-review-bindings" className="scroll-mt-24 space-y-3 rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Lore placements · {draft.loreBindings?.approved?"Reviewed":"Optional"}</summary><div className="pt-2"><AtlasLorePlacementPanel key={draft.loreBindings?.realmId??"unassigned"} draft={draft} revision={row.revision} projectId={projectId} disabled={blocked} onChange={edit}/></div></details>}
     
     {draft.approved.length===4&&draft.namedGeography?.approved&&draft.physical&&!draft.planning&&<details id="atlas-review-living" className="scroll-mt-24 space-y-3 rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Living geography · Optional</summary><div className="pt-2"><AtlasLivingGeographyPanel key={scope+":"+draft.namedGeography.worldEntryId} projectId={projectId} revision={row.revision} draft={draft} disabled={blocked}/></div></details>}

       </>}
      </section>
      <section id="atlas-builder-page-artwork" hidden={activeStage!=="artwork"} tabIndex={-1} aria-label="Final map artwork" className="min-w-0 space-y-3 outline-none">
       {progress.pendingReviews.length>0&&<div role="status" className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4"><h5 className="font-medium">Finish your started reviews</h5><p className="text-sm text-muted-foreground">Your geography is ready. Approve these saved detail reviews before opening artwork for import.</p><div className="flex flex-wrap gap-2">{progress.pendingReviews.map(item=><Button key={item.stage} type="button" variant="outline" className="min-h-11" onClick={()=>navigateInspector(item.stage)}>Review {item.label.toLowerCase()}</Button>)}</div></div>}
       {!draft.planning&&<>
     {canRenderGuided(draft)&&!progress.pendingReviews.length&&<div className="space-y-2 rounded border p-2">
      <p className="text-xs font-medium">Approved geography ready. No further terrain planning charge is needed.</p>
      <h4 className="font-medium text-sm">Artwork &amp; import</h4>
      {draft.namedGeography?.approved&&!!draft.physical?.customBiomes?.length&&<div className="space-y-1 rounded border p-2 text-xs"><p>If a named biome no longer fits its parent continent, repair only those zones. Coastlines, elevation, water and other reviewed geography remain saved. Lore records are not deleted.</p><Button type="button" variant="outline" className="w-full min-h-11 whitespace-normal" disabled={blocked} onClick={()=>{if(!window.confirm("Repair incompatible named biome zones? Atlas clips valid intersections and leaves unplaceable zones in lore for review. If geography changes, final artwork must be rendered again. No Spark coins are charged."))return;void work(async()=>{const r=await repairBiomes({data:{projectId,expected:row.revision}});if(!r.ok)throw Error(r.error);accept(r.current);if(scopeRef.current===scope)setNotice(r.changed?"Named biome repair saved. Review the placement report above, then preview or generate artwork again.":"All named biome zones already fit their approved parent land.");});}}>Repair named biomes · free</Button></div>}
      {draft.sourceArtwork&&<><p className="text-xs text-muted-foreground">Reuse the original native artwork that this draft was traced from. The alignment check still protects all reviewed layers.</p><Button type="button" className="w-full min-h-11 whitespace-normal" disabled={blocked} onClick={()=>void onRender(row,"source")}>Review original artwork · free</Button></>}
      {draft.finalArtwork&&<Button type="button" variant="outline" className="w-full h-auto min-h-11 whitespace-normal" disabled={blocked} onClick={()=>void onRender(row,"saved")}>Open saved original · {atlasFinalLabel(draft.finalArtwork.artist)} · {draft.finalArtwork.width} × {draft.finalArtwork.height} · free</Button>}
      <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal" disabled={blocked} onClick={()=>void onRender(row,true,finalSettings)}>Render geography-locked map · free</Button>
      <details open={!draft.sourceArtwork&&!draft.finalArtwork||undefined} className="space-y-2 rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Generate {draft.sourceArtwork||draft.finalArtwork?"replacement":"final"} artwork</summary><p className="text-xs text-muted-foreground">The artist receives the approved geography and local environment colours. AI artwork may still drift. Atlas checks alignment and falls back to the free geography-locked map if the result is unsuitable. No automatic paid retry.</p>
      <label className="block space-y-1 text-xs"><span>Image model</span><select aria-label="Final image model" className="h-11 w-full min-w-0 rounded border bg-background px-2 text-sm" value={finalArtist} disabled={blocked} onChange={e=>setArtistChoice(e.target.value as AtlasFinalArtist)}>{(["seedream45","seedream55","gpt","tencent"] as const).map(a=><option key={a} value={a}>{atlasFinalLabel(a)} · {atlasFinalRequestLabel(a)}</option>)}</select></label>
      <div className="space-y-1 text-xs"><p>Art style</p><StylePicker projectId={projectId} value={finalStyle} onChange={setStyleChoice}/></div>
      {(finalStyle==="builtin:parchment"||finalStyle==="builtin:sketch"||finalStyle==="builtin:topographic"||finalStyle==="builtin:modern")&&<div className="rounded border p-2 space-y-1 text-xs"><p>This style intentionally restrains colour or texture. For vivid tropical greens, red sand and turquoise shores, use Painted fantasy atlas or Satellite-like realism.</p><Button type="button" size="sm" variant="outline" disabled={blocked} onClick={()=>setStyleChoice("builtin:painted")}>Use colourful painted atlas</Button></div>}
      <details className="space-y-2 rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Environmental appearance</summary>
       <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="min-w-0 block space-y-1 text-xs"><span>Biome contrast</span><select className="h-10 w-full min-w-0 rounded border bg-background px-2" value={environment.biomeContrast} disabled={blocked} onChange={e=>changeEnvironment("biomeContrast",e.target.value as AtlasEnvironmentStyle["biomeContrast"])}><option value="subtle">Subtle</option><option value="balanced">Balanced</option><option value="strong">Strong</option></select></label>
        <label className="min-w-0 block space-y-1 text-xs"><span>Coastal water</span><select className="h-10 w-full min-w-0 rounded border bg-background px-2" value={environment.coastalWater} disabled={blocked} onChange={e=>changeEnvironment("coastalWater",e.target.value as AtlasEnvironmentStyle["coastalWater"])}><option value="off">Uniform</option><option value="normal">Natural gradients</option><option value="vivid">Vivid shallow water</option></select></label>
        <label className="min-w-0 block space-y-1 text-xs"><span>Beaches &amp; coastal materials</span><select className="h-10 w-full min-w-0 rounded border bg-background px-2" value={environment.coastalMaterials??"visible"} disabled={blocked} onChange={e=>changeEnvironment("coastalMaterials",e.target.value as AtlasEnvironmentStyle["coastalMaterials"])}><option value="off">No added beach accents</option><option value="natural">Subtle natural shores</option><option value="visible">Visible sandy beaches</option></select><span className="block text-muted-foreground">Sand on gentle shores, rock on steep coasts, muted river mouths. Width is exaggerated for map readability only.</span></label>
        <label className="min-w-0 block space-y-1 text-xs"><span>Terrain material variation</span><select className="h-10 w-full min-w-0 rounded border bg-background px-2" value={environment.paletteRichness} disabled={blocked} onChange={e=>changeEnvironment("paletteRichness",e.target.value as AtlasEnvironmentStyle["paletteRichness"])}><option value="low">Low</option><option value="medium">Medium</option><option value="high">Rich &amp; varied</option></select></label>
        <label className="min-w-0 block space-y-1 text-xs"><span>Arid terrain palette</span><select className="h-10 w-full min-w-0 rounded border bg-background px-2" value={environment.aridTerrain} disabled={blocked} onChange={e=>changeEnvironment("aridTerrain",e.target.value as AtlasEnvironmentStyle["aridTerrain"])}><option value="neutral">Pale sand / ochre</option><option value="mixed">Mixed sand &amp; red desert</option><option value="red">Predominantly red sand</option></select></label>
        <label className="min-w-0 block space-y-1 text-xs"><span>Tropical richness</span><select className="h-10 w-full min-w-0 rounded border bg-background px-2" value={environment.tropicalRichness} disabled={blocked} onChange={e=>changeEnvironment("tropicalRichness",e.target.value as AtlasEnvironmentStyle["tropicalRichness"])}><option value="low">Restrained</option><option value="medium">Rich greens</option><option value="lush">Lush &amp; vivid</option></select></label>
       </div>
       <Button type="button" size="sm" variant="ghost" disabled={blocked} onClick={()=>{setEnvironmentChoice({...DEFAULT_ATLAS_ENVIRONMENT});setColourGuide(null);}}>Reset to rich natural colours</Button>
       <p className="text-xs text-muted-foreground">Red sand is a visual treatment for existing desert biomes. Shallows are modelled, not surveyed reefs. Authored biome colours remain authoritative.</p>
      </details>
      <Button type="button" variant="outline" className="min-h-11 w-full whitespace-normal" disabled={blocked} onClick={openColourGuide}>Preview exact artist colour guide · free</Button>
      {colourGuide?.key===colourKey&&<div className="space-y-1"><img src={colourGuide.source} alt="The registered climate and coastal colour reference sent to the image model" className="block w-full rounded border"/><p className="text-xs text-muted-foreground">This is the actual full-colour input to the artist, not the final illustrated artwork. The selected art medium may use more muted tones.</p></div>}
      <label className="block space-y-1 text-xs"><span>Extra visual direction (optional)</span><textarea className="w-full rounded border bg-background p-2 text-sm" rows={2} maxLength={500} disabled={blocked} placeholder="e.g. lush tropical forests, iron-red southern desert, clear aqua coastal shelves" value={artDirection} onChange={e=>setArtDirection(e.target.value)}/></label>
      <SparkButton type="button" actions={mapCoinActions("4096x2048")} className="w-full h-auto min-h-11 whitespace-normal" disabled={blocked} onClick={()=>{if(window.confirm("Generate final artwork with "+atlasFinalLabel(finalArtist)+" ("+atlasFinalRequestLabel(finalArtist)+") and the chosen style? High-resolution map coins apply. Approved geography remains unchanged."))void onRender(row,finalArtist,finalSettings);}}>Generate AI artwork candidate · {atlasFinalLabel(finalArtist)}</SparkButton>
      </details>
      <details><summary className="cursor-pointer text-xs">Alternative artwork generator</summary><SparkButton type="button" actions={mapCoinActions(draft.request.size)} variant="outline" className="mt-2 w-full" disabled={blocked} onClick={()=>void onRender(row,false)}>Render with selected legacy model</SparkButton></details>
     </div>}

       </>}
      </section>
     </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3">
     {previousStage?.available?<Button type="button" variant="ghost" onClick={()=>navigateStage(previousStage.id)}>Back to {previousStage.label.toLowerCase()}</Button>:<span className="text-xs text-muted-foreground">Review this step, then approve it to continue.</span>}
     {followingStage?.available&&<Button type="button" variant="outline" className="min-h-11 h-auto whitespace-normal" onClick={()=>navigateStage(followingStage.id)}>Continue to {followingStage.label.toLowerCase()}</Button>}
    </div>
    <details className="min-w-0 rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Saved details, checks &amp; history</summary><div className="mt-3 space-y-3">
    <details className="min-w-0 space-y-1 rounded border p-2 text-xs">
     <summary className="cursor-pointer font-medium">{draft.request.label} · saved draft details</summary><p>Revision {row.revision}</p>
     <p>{draft.request.size} · {draft.request.spanKm.toLocaleString()} km across · {draft.request.continentCount} requested major continents</p>
     <p>North: {draft.request.approvedCoastlines.poles.north} · south: {draft.request.approvedCoastlines.poles.south}</p>
     <p className="text-muted-foreground">Active saved draft. Updated {new Date(row.createdAt).toLocaleString()}.</p>
     <p>Artwork: {draft.request.artworkModel??"Tencent HY Image 3.5"} · style {draft.request.styleRef.startsWith("builtin:")?draft.request.styleRef.slice(8):"custom"} · natural regions {draft.request.regionDensity}</p>
     <Button type="button" variant="outline" size="sm" disabled={blocked||!!draft.planning||!presentation||(presentation.size===draft.request.size&&presentation.styleRef===draft.request.styleRef&&(presentation.artworkModel??undefined)===draft.request.artworkModel&&presentation.regionDensity===draft.request.regionDensity)} onClick={()=>{if(presentation)edit({kind:"presentation",settings:presentation});}}>Use current artwork &amp; region settings</Button>
     <p className="text-muted-foreground">Change settings in New map settings → Advanced settings, return to this draft, then apply them here. Existing physical approvals remain locked.</p>
     {onSetup&&<Button type="button" variant="ghost" size="sm" disabled={blocked||!!draft.planning} onClick={onSetup}>Open new map settings</Button>}
    </details>

     {!!draft.request.focusEntryId&&!draft.planning&&<AtlasWorldInspectorPanel key={scope+":"+draft.request.focusEntryId} projectId={projectId} revision={row.revision} disabled={blocked} onNavigate={navigateInspector}/>}
    <details className="rounded border p-2 text-xs"><summary className="cursor-pointer font-medium">Recent saved revisions</summary><div className="mt-2 space-y-1.5">{(query.data?.history??[]).map(h=><div key={h.revision} className="flex flex-wrap items-center justify-between gap-1"><span>#{h.revision} · {h.planning?"Planning":h.physical?h.approved+"/4 physical layers":h.coastlineLocked?"Locked coastline":"Coastline draft"}</span>{h.revision!==row.revision&&!h.planning&&<Button type="button" size="sm" variant="ghost" disabled={blocked||!!draft.planning} onClick={()=>{if(window.confirm("Restore revision "+h.revision+" as a new current revision? All later revisions are retained."))edit({kind:"restore",revision:h.revision});}}>Restore</Button>}</div>)}</div></details>

     <Button type="button" variant="ghost" size="sm" disabled={busy||query.isFetching} onClick={()=>void query.refetch()}>Refresh saved workspace</Button>
    </div></details>
   </>:<p className="rounded-xl border p-4 text-sm text-muted-foreground">Create a coastline in World setup to start your saved draft.</p>}
  </>}
  {busy&&<p role="status" className="text-sm text-muted-foreground">Saving or planning this revision…</p>}{notice&&<p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}{error&&error!==draft?.error&&<p role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
 </section>;
}
