import {useEffect,useMemo,useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {SparkButton} from "@/components/ek/SparkButton";
import {mapCoinActions} from "@/lib/ek/coins";
import {atlasLayers} from "@/lib/ek/atlas-layer-model";
import {canRenderGuided,guidedPhysicalLayers,GUIDED_PLANNING_LEASE_MS,type GuidedChange,type GuidedDraft,type GuidedRequest,type GuidedRevision,type GuidedPhysicalLayer,type GuidedPresentation} from "@/lib/ek/atlas-guided-draft";
import {changeGuidedAtlasDraft,getGuidedAtlasDraft,planGuidedAtlasDraft} from "@/lib/ek/ai/atlas-guided-draft.functions";
import {physicalGrid} from "@/lib/ek/world-geography";
import {classifyBiome} from "@/lib/ek/climate";
import {elevColor} from "@/lib/ek/elevation";
import {SURFACE_RAMPS} from "@/lib/ek/globe-survey";
import {polarIceDepth,POLAR_ICE_RGB} from "@/lib/ek/polar-settings";
import {worldPlanWarnings,plannedBiomeAt} from "@/lib/ek/world-plan";
import {proposeWorldRegions} from "@/lib/ek/world-regions";
import type {Pt} from "@/lib/ek/geometry";

type Preview="coastlines"|GuidedPhysicalLayer|"rainfall"|"regions";
const points=(pts:Pt[])=>pts.map(([x,y])=>x*1000+","+y*500).join(" ");
function LayerPreview({draft,view}:{draft:GuidedDraft;view:Preview}){
 const plan=draft.physical,coast=draft.request.approvedCoastlines;
 const elevationOnly=view==="elevation";
 const grid=useMemo(()=>plan?physicalGrid(elevationOnly?{...plan,lakes:[]}:plan,2,true,192):null,[plan,elevationOnly]);
 const canvas=useRef<HTMLCanvasElement>(null);
 const raster=!!grid&&["elevation","climate","rainfall","biomes"].includes(view);
 const regions=useMemo(()=>plan&&view==="regions"?proposeWorldRegions(plan,draft.request.regionDensity,2,true):[],[plan,view,draft.request.regionDensity]);
 useEffect(()=>{
  const c=canvas.current;if(!c||!grid||!raster)return;
  c.width=grid.width;c.height=grid.height;const ctx=c.getContext("2d");if(!ctx)return;
  const image=ctx.createImageData(grid.width,grid.height);
  for(let i=0;i<grid.land.length;i++){
   if(!grid.land[i])continue;
   const rgb=view==="biomes"?[1,3,5].map(n=>parseInt((plannedBiomeAt(plan,[(i%grid.width+.5)/grid.width,(Math.floor(i/grid.width)+.5)/grid.height],false)??classifyBiome(grid.temperature[i],grid.rain[i],grid.heightM[i])).color.slice(n,n+2),16)):
    view==="elevation"?elevColor(grid.heightM[i],SURFACE_RAMPS.elevation):
    view==="rainfall"?elevColor(grid.rain[i],SURFACE_RAMPS.rainfall):elevColor(grid.temperature[i],SURFACE_RAMPS.temperature);
   image.data.set([...rgb,255],i*4);
  }
  ctx.putImageData(image,0,0);
 },[grid,view,raster,plan]);
 return <div className="space-y-2">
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
   {raster&&<canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-label={view+" modelled raster"}/>}
   {plan&&view!=="coastlines"&&<svg viewBox="0 0 1000 500" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
    {view==="elevation"&&<>{plan.elevation.ridges.map((r,i)=><polyline key={i} points={points(r.pts)} fill="none" stroke="#4b3f31" strokeWidth={1.5} vectorEffect="non-scaling-stroke"/>)}{plan.elevation.peaks.map((p,i)=><circle key={i} cx={p.x*1000} cy={p.y*500} r="4" fill="#fff7df" stroke="#392e22" strokeWidth="1.5"/>)}</>}
    {view==="hydrology"&&<>{plan.lakes.map((l,i)=><polygon key={i} points={points(l.pts)} fill="#45a8de" stroke="#12476b" strokeWidth="1"/>)}{plan.rivers.map((r,i)=><polyline key={i} points={points(r.pts)} stroke="#156d9e" strokeWidth="1.8" fill="none" vectorEffect="non-scaling-stroke"/>)}</>}
    {view==="biomes"&&plan.biomes.map((b,i)=><polygon key={i} points={points(b.pts)} fill="none" stroke={b.fantasy?"#c026d3":"#ffffff"} strokeDasharray="4 3" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>)}
    {view==="regions"&&regions.map((r,i)=><polygon key={i} points={points(r.geometry)} fill="#f5dba522" stroke="#fff5d5" strokeDasharray="4 3" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>)}
   </svg>}
  </div>
  <p className="text-xs text-muted-foreground">{view==="coastlines"?"Black permanent land · white ocean. Polar sea ice is water, not land.":view==="elevation"?"Green lowland · brown highland · pale summits. Modelled relief, not a survey.":view==="hydrology"?"Blue rivers and lakes; review outlets and terrain warnings.":view==="climate"?"Cool blue to warm orange/red. Estimated annual temperature.":view==="rainfall"?"Dry ochre to wet blue. Estimated annual rainfall.":view==="biomes"?"Modelled natural biomes; dashed outlines are proposed zones (purple for fantasy).":regions.length+" proposed natural regions, calculated from this physical geography. Not political borders."}</p>
 </div>;
}
export function AtlasGuidedWorkspace({projectId,owner,candidate,presentation,disabled,onRender,onBusy}:{projectId:string;owner:string|null;candidate:GuidedRequest|null;presentation:GuidedPresentation|null;disabled:boolean;onRender:(revision:GuidedRevision,local:boolean)=>Promise<void>;onBusy:(busy:boolean)=>void}){
 const qc=useQueryClient(),get=useServerFn(getGuidedAtlasDraft),change=useServerFn(changeGuidedAtlasDraft),plan=useServerFn(planGuidedAtlasDraft);
 const key=["atlas-guided-workspace",owner,projectId] as const;
 const scope=JSON.stringify([owner,projectId]),scopeRef=useRef(scope);scopeRef.current=scope;
 const query=useQuery({queryKey:key,enabled:!!owner,queryFn:()=>get({data:{projectId}}),retry:false,refetchOnWindowFocus:true,refetchInterval:q=>q.state.data?.current?.draft.planning?5000:false});
 const row=query.data?.current??null,draft=row?.draft??null;
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState(""),[view,setView]=useState<Preview>("coastlines");
 const working=useRef(false),currentScope=useRef(scope);
 useEffect(()=>{if(currentScope.current!==scope){currentScope.current=scope;setBusy(false);setNotice("");setError("");setView("coastlines");working.current=false;}},[scope]);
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
   if(scopeRef.current===scope){setNotice("Saved revision "+r.current.revision+".");if(action.kind==="capture"||action.kind==="restore"||action.kind==="unlock")setView("coastlines");if(action.kind==="approve"){const next=guidedPhysicalLayers[r.current.draft.approved.length];if(next)setView(next);}if(action.kind==="reopen")setView(action.layer);}
  });
 }
 function runPlan(){
  if(!row||!draft?.coastlineLocked||draft.physical||draft.planning)return;
  void work(async()=>{
   const r=await plan({data:{projectId,expected:row.revision}});
   if(!r.ok)throw Error(r.error);
   accept(r.current);if(scopeRef.current===scope){setNotice("Physical geography saved. Review the layers before requesting artwork.");setView("elevation");}
  });
 }
 const next=draft?.physical?guidedPhysicalLayers[draft.approved.length]:undefined;
 const viewLayer=view==="rainfall"?"climate":view;
 const warnings=useMemo(()=>draft?.physical?worldPlanWarnings(draft.physical,2):[],[draft?.physical]);
 if(!owner)return null;
 return <section id="atlas-guided-world" className="scroll-mt-20 space-y-3 rounded-lg border p-3" aria-label="Saved guided world generation">
  <div><h3 className="font-display text-lg">Guided world · saved layers</h3><p className="text-xs text-muted-foreground">One personal cloud workspace per project. Save a coastline, lock it, then review physical layers before spending coins on artwork. Reopen this workspace on another device.</p></div>
  {query.isPending?<p role="status" className="text-xs">Reading saved workspace…</p>:query.isError?<p role="alert" className="text-sm text-destructive">Could not read the saved workspace. It has not been replaced.</p>:<>
   {row&&draft?<>
    <div className="space-y-1 rounded border p-2 text-xs">
     <p className="font-medium">{draft.request.label} · revision {row.revision}</p>
     <p>{draft.request.size} · {draft.request.spanKm.toLocaleString()} km across · {draft.request.continentCount} requested major continents</p>
     <p>North: {draft.request.approvedCoastlines.poles.north} · south: {draft.request.approvedCoastlines.poles.south}</p>
     <p className="text-muted-foreground">Uses saved geography settings, not the current form below. Updated {new Date(row.createdAt).toLocaleString()}.</p>
     <p>Artwork: {draft.request.artworkModel??"Tencent HY Image 3.5"} · style {draft.request.styleRef.startsWith("builtin:")?draft.request.styleRef.slice(8):"custom"} · natural regions {draft.request.regionDensity}</p>
     <Button type="button" variant="outline" size="sm" disabled={blocked||!!draft.planning||!presentation||(presentation.size===draft.request.size&&presentation.styleRef===draft.request.styleRef&&(presentation.artworkModel??undefined)===draft.request.artworkModel&&presentation.regionDensity===draft.request.regionDensity)} onClick={()=>{if(presentation)edit({kind:"presentation",settings:presentation});}}>Use current artwork &amp; region settings</Button>
     <p className="text-muted-foreground">Change style, model, globe resolution or proposed-region density in the form below, then save those presentation settings here. Existing physical approvals remain locked.</p>
    </div>
    <div className="flex flex-wrap gap-1.5">
     {(["coastlines",...(draft.physical?[...guidedPhysicalLayers,"rainfall","regions"]:[])] as Preview[]).map(id=><Button key={id} type="button" size="sm" variant={view===id?"secondary":"outline"} aria-pressed={view===id} onClick={()=>setView(id)}>{id==="rainfall"?"Rainfall":id==="regions"?"Natural regions":atlasLayers[id].label}</Button>)}
    </div>
    <LayerPreview draft={draft} view={view}/>
    <div className="space-y-1 text-xs">
     <p className="font-medium">Land & oceans · {draft.coastlineLocked?"Approved and locked":"Draft"}</p>
     {draft.coastlineLocked?<Button type="button" size="sm" variant="outline" disabled={blocked||!!draft.planning} onClick={()=>{if(window.confirm("Unlock the coastline? The current physical draft and downstream approvals will be cleared from the active revision. Earlier revisions stay in history."))edit({kind:"unlock"});}}>Unlock coastline</Button>:<Button type="button" size="sm" disabled={blocked||view!=="coastlines"} onClick={()=>edit({kind:"lock"})}>Approve & lock coastline</Button>}
    </div>
    {draft.planning?<div role="status" className="space-y-2 rounded border p-2 text-xs">
     <p>Terrain planning is recorded as in progress. Do not submit a duplicate paid request. Refresh to check its saved result.</p>
     {Date.now()-draft.planning.startedAt>=GUIDED_PLANNING_LEASE_MS&&<Button type="button" size="sm" variant="outline" disabled={blocked} onClick={()=>{if(window.confirm("The recorded request is old. Check your coin history first. Recover the workspace without automatically retrying the paid request?"))edit({kind:"recover"});}}>Recover interrupted planning</Button>}
    </div>:draft.coastlineLocked&&!draft.physical?<div className="space-y-2">
     <p className="text-xs text-muted-foreground">One existing Spark terrain-planning call produces a candidate for elevation, water and biome review. Climate is calculated locally. Keep this screen open for the planning request.</p>
     <SparkButton type="button" actions={["write"]} className="w-full" disabled={blocked} onClick={runPlan}>Plan physical geography only</SparkButton>
    </div>:draft.physical&&<>
     <div className="space-y-1.5">{guidedPhysicalLayers.map(id=>{
      const approved=draft.approved.includes(id);
      return <div key={id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-xs">
       <span className="font-medium">{atlasLayers[id].label} · {approved?"Approved":id===next?"Review next":"Awaiting previous layers"}</span>
       {approved?<Button type="button" size="sm" variant="ghost" disabled={blocked} onClick={()=>{if(window.confirm("Reopen this layer and its downstream approvals? The saved candidate remains in place."))edit({kind:"reopen",layer:id});}}>Reopen</Button>:id===next?<Button type="button" size="sm" disabled={blocked||viewLayer!==id} onClick={()=>edit({kind:"approve",layer:id})}>Approve layer</Button>:null}
      </div>;
     })}</div>
     {warnings.length>0&&<details className="rounded border p-2 text-xs"><summary className="cursor-pointer">Physical model review notes ({warnings.length})</summary><ul className="mt-1 list-disc space-y-1 pl-4">{warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
     <p className="text-xs text-muted-foreground">Approval is a review checkpoint, not a guarantee of physical accuracy. To replace the combined physical candidate, reopen elevation first. Natural regions are generated as editable proposals after physical approval.</p>
     <Button type="button" variant="outline" size="sm" disabled={blocked||draft.approved.length>0} onClick={()=>{if(window.confirm("Discard this physical candidate from the active revision? Earlier revisions remain saved."))edit({kind:"discardPhysical"});}}>Discard physical draft</Button>
     {canRenderGuided(draft)&&<div className="space-y-2 rounded border p-2">
      <p className="text-xs font-medium">All physical layers approved. Artwork can use this exact plan without another terrain-planning charge.</p>
      <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal" disabled={blocked} onClick={()=>void onRender(row,true)}>Preview geography-locked terrain · free</Button>
      <SparkButton type="button" actions={mapCoinActions(draft.request.size)} className="w-full" disabled={blocked} onClick={()=>void onRender(row,false)}>Render final artwork only</SparkButton>
     </div>}
    </>}
    {draft.error&&<p role="alert" className="text-xs text-destructive">{draft.error}</p>}
    <details className="rounded border p-2 text-xs"><summary className="cursor-pointer font-medium">Recent saved revisions</summary><div className="mt-2 space-y-1.5">{(query.data?.history??[]).map(h=><div key={h.revision} className="flex flex-wrap items-center justify-between gap-1"><span>#{h.revision} · {h.planning?"Planning":h.physical?h.approved+"/4 physical layers":h.coastlineLocked?"Locked coastline":"Coastline draft"}</span>{h.revision!==row.revision&&!h.planning&&<Button type="button" size="sm" variant="ghost" disabled={blocked||!!draft.planning} onClick={()=>{if(window.confirm("Restore revision "+h.revision+" as a new current revision? All later revisions are retained."))edit({kind:"restore",revision:h.revision});}}>Restore</Button>}</div>)}</div></details>
   </>:<p className="text-xs text-muted-foreground">Generate a valid coastline in the controls below to start a saved workspace.</p>}
   <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal" disabled={blocked||!candidate||!!draft?.coastlineLocked||!!draft?.planning} onClick={()=>{if(candidate&&(!draft||window.confirm("Save the current coastline and settings as a new draft revision? Earlier revisions remain available.")))edit({kind:"capture",request:candidate});}}>{draft?"Save current coastline as new draft":"Save current coastline draft"}</Button>
   {draft?.coastlineLocked&&<p className="text-xs text-muted-foreground">Unlock the saved coastline before replacing it with a new preview.</p>}
  </>}
  <Button type="button" variant="ghost" size="sm" disabled={busy||query.isFetching} onClick={()=>void query.refetch()}>Refresh saved workspace</Button>
  {busy&&<p role="status" className="text-xs">Saving or planning this revision…</p>}{notice&&<p role="status" className="text-xs">{notice}</p>}{error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </section>;
}
