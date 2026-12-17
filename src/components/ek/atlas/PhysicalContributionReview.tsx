import {useState,useMemo} from "react";
import {useQueryClient,type QueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import type {MapRow} from "@/lib/ek/api";
import {featuresQuery,layersQuery,qk,useSignedUrl} from "@/lib/ek/api";
import {loadDetailPhysical} from "@/lib/ek/atlas-detail-files";
import {loadElevation,loadWater} from "@/lib/ek/map-files";
import {elevationPath,matchesMapArtwork} from "@/lib/ek/elevation";
import {hydrologyPath,seedHydrology} from "@/lib/ek/hydrology";
import {worldMaskCoast} from "@/lib/ek/atlas-world-masks";
import {physicalContributionTransform,waterContributions,appendWaterContributions,elevationContribution} from "@/lib/ek/atlas-physical-contributions";
import {displayArtworkPath} from "@/lib/ek/atlas-visual-revisions";
import {Button} from "@/components/ui/button";
import {toast} from "sonner";
async function inspect(qc:QueryClient,parent:MapRow,child:MapRow){
 const role=await supabase.rpc("can_edit_project",{_project:parent.project_id});
 if(role.error||!role.data)throw Error("Only world editors can synchronise physical terrain.");
 const latest=await supabase.from("maps").select("*").eq("project_id",parent.project_id).in("id",[parent.id,child.id]);
 const p=latest.data?.find(m=>m.id===parent.id),c=latest.data?.find(m=>m.id===child.id);
 if(latest.error||!p||!c||!p.image_path||!c.image_path||!physicalContributionTransform(p,c))throw Error("Calibrate the child in the same world before synchronising.");
 const ep=elevationPath(p.project_id,p.id),wp=hydrologyPath(p.project_id,p.id);
 const [pp,cp,rawElevation,rawWater,features,layers]=await Promise.all([
  loadDetailPhysical(p,null),loadDetailPhysical(c,null),loadElevation(ep),loadWater(wp),
  qc.fetchQuery({...featuresQuery(p.id),staleTime:0}),
  qc.fetchQuery({...layersQuery(p.project_id),staleTime:0}),
 ]);
 if(rawElevation&&!matchesMapArtwork(rawElevation,p.image_path)||rawWater&&!matchesMapArtwork(rawWater,p.image_path))throw Error("The current physical files belong to an older map. Review the source before synchronising.");
 const coast=p.scale==="world"?worldMaskCoast(p,features,layers,pp.plan,pp.water):pp.plan;
 if(!coast?.landmasses?.length)throw Error("Register parent coastlines before synchronising physical data.");
 const water=rawWater??seedHydrology(p.image_path,pp.plan);
 const items=cp.water?waterContributions(p,c,water,cp.water,coast.landmasses):[];
 const relief=pp.elevation&&cp.elevation?elevationContribution(p,c,pp.elevation,cp.elevation,coast.landmasses,water.lakes.map(l=>l.pts)):null;
 const signature=JSON.stringify([p.updated_at,c.updated_at,p.image_path,c.image_path,c.transform,pp.elevation,cp.elevation,water,cp.water,coast.landmasses,features.map(f=>[f.id,f.updated_at]),layers.map(l=>[l.id,l.category])]);
 return {p,c,ep,wp,water,items,relief,signature};
}
export function PhysicalContributionReview({parent,children,initialChildId}:{parent:MapRow;children:MapRow[];initialChildId?:string}){
 const qc=useQueryClient(),[id,setId]=useState(initialChildId??""),[report,setReport]=useState<Awaited<ReturnType<typeof inspect>>|null>(null),[chosen,setChosen]=useState<string[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const child=children.find(c=>c.id===id);
 const image=useSignedUrl(report?displayArtworkPath(parent):null);
 const heat=useMemo(()=>{
  if(!report?.relief)return null;
  const {width,height,changes,maxChange}=report.relief;
  const c=document.createElement("canvas");c.width=width;c.height=height;
  const g=c.getContext("2d");if(!g)return null;
  const pixels=g.createImageData(width,height);
  for(let i=0;i<changes.length;i++){const change=changes[i];if(!change)continue;const j=i*4;pixels.data[j]=change>0?248:35;pixels.data[j+1]=change>0?106:133;pixels.data[j+2]=change>0?35:248;pixels.data[j+3]=Math.round(65+190*Math.abs(change)/maxChange);}
  g.putImageData(pixels,0,0);return c.toDataURL();
 },[report]);

 async function review(){
  if(!child||busy)return;setBusy(true);setReport(null);setError("");setChosen([]);
  try{setReport(await inspect(qc,parent,child));}catch(e){setError(e instanceof Error?e.message:"Unable to read physical data.");}finally{setBusy(false);}
 }
 async function save(kind:"water"|"elevation"){
  if(!child||!report||busy)return;
  if(!window.confirm(kind==="water"?"Copy the selected new water features to the parent? Existing waterways remain unchanged.":"Blend the reviewed child elevations into the parent relief? The child, coastline and artwork remain unchanged."))return;
  setBusy(true);setError("");
  try{
   const fresh=await inspect(qc,parent,child);
   if(fresh.signature!==report.signature)throw Error("Terrain or placement changed. Analyse the child again.");
   const selected=fresh.items.filter(i=>i.status==="ready"&&chosen.includes(i.id));
   const model=kind==="water"?selected.length?appendWaterContributions(fresh.water,selected):null:fresh.relief?.model;
   if(!model)throw Error("No eligible contributions selected.");
   const path=kind==="water"?fresh.wp:fresh.ep;
   const saved=await supabase.storage.from("project-files").upload(path,new Blob([JSON.stringify(model)],{type:"application/json"}),{upsert:true,contentType:"application/json"});
   if(saved.error)throw saved.error;
   await qc.invalidateQueries({predicate:q=>["hydrology","elevation","parent-visual-physical","detail-physical","journey-physical","atlas-shared-context"].includes(String(q.queryKey[0]))});
   await qc.invalidateQueries({queryKey:qk.maps(parent.project_id)});
   setReport(null);setChosen([]);toast.success("Parent physical data updated. Review and render the parent artwork when ready.");
  }catch(e){setError(e instanceof Error?e.message:"Could not save the parent terrain.");}finally{setBusy(false);}
 }
 return <details className="rounded-lg border p-3 space-y-3"><summary className="cursor-pointer text-sm font-medium">Synchronise physical terrain from child</summary>
 <p className="text-xs text-muted-foreground">Review large enough lakes, rivers and relief before refreshing artwork. Existing waterways and coastlines are protected; overlapping or clipped courses stay local for manual review.</p>
 <label className="block text-xs">Child map<select className="min-h-11 w-full rounded border bg-background p-2" value={id} disabled={busy} onChange={e=>{setId(e.target.value);setReport(null);setChosen([]);}}><option value="">Select a child</option>{children.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
 <Button variant="outline" disabled={!child||busy} onClick={()=>void review()}>{busy?"Working…":"Analyse physical changes"}</Button>
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 {report&&<div className="space-y-2">{image.data&&<div className="relative overflow-hidden rounded border" style={{aspectRatio:(parent.width??1)/(parent.height??1)}}><img src={image.data} alt="Parent map" className="absolute inset-0 size-full"/>{heat&&<img src={heat} alt="Elevation changes: orange higher, blue lower" className="absolute inset-0 size-full opacity-75"/>}<svg className="absolute inset-0 size-full" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label="Projected water locations">{report.items.filter(i=>i.status==="ready").map(i=>i.kind==="lake"?<polygon key={i.id} points={i.pts.map(p=>p.map(n=>n*1000).join(",")).join(" ")} fill={chosen.includes(i.id)?"#27b5ef":"#31dada55"} stroke="#a5f3fc" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>:<polyline key={i.id} points={i.pts.map(p=>p.map(n=>n*1000).join(",")).join(" ")} fill="none" stroke={chosen.includes(i.id)?"#27b5ef":"#b0f7ff"} strokeWidth="2" vectorEffect="non-scaling-stroke"/>)}</svg></div>}<p className="text-xs text-muted-foreground">Orange = raised relief, blue = lowered relief; cyan = proposed waterways.</p><p className="text-xs font-medium">Water at parent scale</p>{!report.items.length&&<p className="text-xs text-muted-foreground">No child water features available.</p>}{report.items.map(i=><label className="flex items-center gap-2 text-xs" key={i.id}><input type="checkbox" disabled={busy||i.status!=="ready"} checked={chosen.includes(i.id)} onChange={e=>setChosen(v=>e.target.checked?[...v,i.id]:v.filter(id=>id!==i.id))}/>{i.name} · {i.status==="ready"?"New":i.status}</label>)}
 <Button disabled={busy||!chosen.length} onClick={()=>void save("water")}>Copy selected water features</Button>
 <div className="border-t pt-2"><p className="text-xs font-medium">Elevation</p>{report.relief?<><p className="text-xs">{report.relief.changed} parent terrain samples · maximum change {report.relief.maxChange} m. Applies a feathered correction at the parent resolution.</p><Button variant="outline" disabled={busy||!image.data||!heat} onClick={()=>void save("elevation")}>Approve parent relief update</Button></>:<p className="text-xs text-muted-foreground">No meaningful parent-scale relief change or saved elevation available.</p>}</div>
 </div>}</details>;
}
