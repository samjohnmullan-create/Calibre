import { useEffect,useMemo,useRef,useState } from "react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { loadWater } from "@/lib/ek/map-files";
import { followDownhill, profileRiver } from "@/lib/ek/sculpt-river";
import { heightfield,matchesMapArtwork,type ElevationModel } from "@/lib/ek/elevation";
import type { WorldPlan } from "@/lib/ek/world-plan";
import type { Pt } from "@/lib/ek/geometry";
import type { MapRow } from "@/lib/ek/api";
import { addWaterFeature,assessRivers,hydrologyPath,hydrologySchema,removeWaterFeature,reverseRiver,seedHydrology,updateWaterFeature,waterFeature,type Hydrology,type WaterAction,type WaterKind,type WaterSelection } from "@/lib/ek/hydrology";
import { Button } from "@/components/ui/button";
import { RiverSize } from "./RiverSize";
import { Input } from "@/components/ui/input";
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from "@/components/ui/select";

type EditorAction=WaterAction|{type:"follow"};
const outletMessages={
  water:"The river reached a water body.",
  lake:"The river reached a lake.",
  confluence:"This tributary joins an existing river.",
  sink:"The river stops in a closed basin. Consider adding a lake or revising the terrain.",
  limit:"The route stops at the 40-point limit. Review this reach before continuing.",
};

export function useHydrology({map,spanKm=map.span_km??null,active,readForPlanning=false,interactive,canEdit,terrainBusy,elevation,plan,mask,gw,gh}:{readForPlanning?:boolean;spanKm?:number|null;map:MapRow;active:boolean;interactive:boolean;canEdit:boolean;terrainBusy:boolean;elevation:ElevationModel|null|undefined;plan:WorldPlan|null|undefined;mask:Uint8Array|null|undefined;gw:number;gh:number}){
 const qc=useQueryClient(),path=hydrologyPath(map.project_id,map.id),queryKey=["hydrology",path];
 const query=useQuery({queryKey,queryFn:()=>loadWater(path),enabled:active||readForPlanning,staleTime:60_000});
 const saved=query.data;
 const base=useMemo(()=>map.image_path?matchesMapArtwork(saved,map.image_path)?saved!:seedHydrology(map.image_path,plan):null,[saved,map.image_path,plan]);
 const [draft,setDraft]=useState<Hydrology|null>(null);
 const preview=draft?.sourceImagePath===map.image_path?draft:null;
 const current=preview??base;
 const basis=useRef("");
 const [selection,setSelection]=useState<WaterSelection|null>(null);
 const [action,setAction]=useState<EditorAction|null>(null);
 const [points,setPoints]=useState<Pt[]>([]);
 const [past,setPast]=useState<Hydrology[]>([]);
 const [future,setFuture]=useState<Hydrology[]>([]);
 const [busy,setBusy]=useState(false);
 const writing=useRef(false);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const [approval,setApproval]=useState("");
 const setApproved=(v:boolean)=>setApproval(v?JSON.stringify([preview,elevation,!!mask,warnings]):"");
 const [vertex,setVertex]=useState("0");
 const blocked=query.isError||query.isPending||terrainBusy;
 const editActive=!!preview&&active&&interactive&&canEdit&&!blocked;
 const selected=current&&selection?waterFeature(current,selection):null;
 const aspect=map.width&&map.height?map.width/map.height:1;
 const reports=useMemo(()=>active&&current&&!blocked?assessRivers(current,elevation,mask?{mask,width:gw,height:gh}:null,aspect,map.scale==="world"):[],[active,current,blocked,elevation,mask,gw,gh,aspect,map.scale]);
 const report=selection?.kind==="river"?reports[selection.index]:undefined;
 const needHeights=action?.type==="follow"||!!report;
 const heights=useMemo(()=>active&&!blocked&&needHeights&&elevation&&mask?heightfield(elevation,mask,gw,gh,aspect):null,[active,blocked,needHeights,elevation,mask,gw,gh,aspect]);
 const falls=useMemo(()=>{
  if(!report||!selected||!heights||!mask)return [];
  try{return profileRiver(heights,mask,gw,gh,selected.pts,spanKm).falls;}
  catch{return [];}
 },[report,selected,heights,mask,gw,gh,spanKm]);
 const warnings=reports.flatMap((r,i)=>r.warnings.map(w=>(current?.rivers[i]?.name||"River "+(i+1))+": "+w));
 const approved=approval===JSON.stringify([preview,elevation,!!mask,warnings]);
 useEffect(()=>{if(!draft)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[draft]);
 function discard(){setMessage("");setDraft(null);setSelection(null);setAction(null);setPoints([]);setPast([]);setFuture([]);setApproved(false);setError("");}
 function begin(){if(!base||blocked||!canEdit||busy)return;discard();basis.current=JSON.stringify(saved??null);setDraft(base);setMessage("");}
 function proposeRivers(rivers:Hydrology["rivers"]){
  if(!canEdit||blocked||busy||writing.current||preview||!base||!map.image_path)throw Error("Finish any existing water draft and load current water data first.");
  if(base.rivers.length+rivers.length>80)throw Error("Water feature limit reached. Review existing rivers first.");
  const next=hydrologySchema.parse({...base,rivers:[...base.rivers,...rivers]});
  discard();basis.current=JSON.stringify(saved??null);setDraft(next);setPast([base]);setMessage("Review proposed downhill courses. Existing water features were retained.");
 }
 function commit(next:Hydrology,s?:WaterSelection|null,merge=false){if(!editActive||!preview||busy)return;setMessage("");if(!merge)setPast(old=>[...old.slice(-39),preview]);setFuture([]);setDraft(next);if(s!==undefined)setSelection(s);setApproved(false);setError("");}
 function arm(a:EditorAction|null){setMessage("");setAction(a);setPoints([]);setError("");}
 function tap(p:Pt){
  if(!editActive||!preview)return false;
  if(!action||busy)return true;
  if(p.some(n=>!Number.isFinite(n)||n<0||n>1)){setError("Tap inside the artwork.");return true;}
  try{
   if(action.type==="follow"){
    if(!mask||!heights)throw Error("Load saved elevation and the coastline before tracing a river.");
    const route=followDownhill(heights,mask,gw,gh,p,preview);
    const next=addWaterFeature(preview,"river",route.points);
    commit(next.model,next.selection);arm(null);setVertex("0");
    setMessage(outletMessages[route.outlet]+" Review this draft before saving.");
   }else if(action.type==="move"){
    const f=waterFeature(preview,action.selection);if(!f)throw new Error("Select a feature.");
    commit(updateWaterFeature(preview,action.selection,{pts:f.pts.map((v,i)=>i===action.vertex?p:v)}));arm(null);
   }else if(points.length>=40)setError("Finish the shape or undo a point (40-point limit).");
   else if(points.some(v=>Math.hypot(v[0]-p[0],v[1]-p[1])<.000001))setError("Choose a distinct point.");
   else{setPoints(old=>[...old,p]);setError("");}
  }catch(e){setError((e as Error).message);}
  return true;
 }
 function finish(){if(!preview||action?.type!=="draw"||!editActive||busy)return;try{const next=addWaterFeature(preview,action.kind,points);commit(next.model,next.selection);arm(null);setVertex("0");}catch(e){setError((e as Error).message);}}
 function changeHistory(redo:boolean){
  if(!preview||!editActive||busy||action)return;
  const next=redo?future[0]:past.at(-1);if(!next)return;
  if(redo){setPast(old=>[...old.slice(-39),preview]);setFuture(old=>old.slice(1));}
  else{setFuture(old=>[preview,...old].slice(0,40));setPast(old=>old.slice(0,-1));}
  setDraft(next);setMessage("");setSelection(null);setApproved(false);setError("");
 }
 async function save(){
  if(!preview||!editActive||action||writing.current||(warnings.length&&!approved))return;
  writing.current=true;setBusy(true);setError("");setMessage("");
  try{
   const {data,error}=await supabase.from("maps").select("image_path").eq("project_id",map.project_id).eq("id",map.id).single();
   if(error||data?.image_path!==preview.sourceImagePath)throw new Error("Map artwork changed. Reload before saving.");
   if(JSON.stringify(await loadWater(path))!==basis.current)throw new Error("Saved rivers changed. Discard and reload this draft before editing.");
   const checked=hydrologySchema.parse(preview);
   const upload=await supabase.storage.from("project-files").upload(path,new Blob([JSON.stringify(checked)],{type:"application/json"}),{upsert:true,contentType:"application/json"});
   if(upload.error)throw new Error("Water data could not be saved.");
   qc.setQueryData(queryKey,checked);discard();setMessage("Rivers and lakes saved.");
  }catch(e){setError((e as Error).message);}finally{writing.current=false;setBusy(false);}
 }
 const label=(kind:WaterKind,index:number)=>waterFeature(current!,{kind,index})?.name||(kind==="river"?"River ":"Lake ")+(index+1);
 const panel=active?<section className="space-y-3 text-xs">
  <p className="text-muted-foreground">Rivers run from source to mouth. Review their courses against saved elevation. This is an estimated drainage check, not a rainfall or fluid simulation.</p>
  {query.isPending?<p>Loading rivers and lakes…</p>:query.isError?<p role="alert">Could not read saved water data. <button type="button" className="underline" onClick={()=>void query.refetch()}>Retry</button></p>:<>
   {saved&&base&&!matchesMapArtwork(saved,map.image_path)&&<p role="status">Older water data belongs to different artwork and is hidden.</p>}
   <p className="font-medium">{current?.rivers.length??0} rivers · {current?.lakes.length??0} lakes · {preview?"Unsaved draft":saved&&matchesMapArtwork(saved,map.image_path)?"Saved water layer":plan?"Accepted world plan":"No saved water features"}</p>
   {!elevation&&<p className="text-muted-foreground">Save elevation to enable uphill-flow checks.</p>}
   {canEdit&&!preview&&<Button type="button" className="min-h-11 w-full" disabled={blocked||!base||!interactive} onClick={begin}>Edit rivers &amp; lakes · Free</Button>}
   {preview&&canEdit&&<>
    <div className="flex flex-wrap gap-2">{(["river","lake"] as const).map(kind=><Button key={kind} type="button" size="sm" variant="outline" disabled={busy||!editActive} onClick={()=>arm({type:"draw",kind})}>+ {kind==="river"?"River":"Lake"}</Button>)}</div>
    <Button type="button" variant="outline" className="min-h-11 w-full" disabled={busy||!editActive||!elevation||!mask||preview.rivers.length>=80} onClick={()=>arm({type:"follow"})}>Follow downhill</Button>
    {action&&<div className="space-y-2 rounded border p-2"><p role="status">{action.type==="follow"?"Tap a source on land. Atlas follows saved slopes until the river reaches water, another river or a basin. Elevation stays unchanged.":action.type==="move"?"Tap the new point on the map.":action.kind==="river"?"Tap from the river's source toward its mouth.":"Trace the lake's shoreline."} {action.type==="draw"&&"("+points.length+" points)"}</p><div className="flex flex-wrap gap-1">{action.type==="draw"&&<><Button type="button" size="sm" variant="outline" disabled={!points.length||busy} onClick={()=>setPoints(p=>p.slice(0,-1))}>Undo point</Button><Button type="button" size="sm" disabled={busy||points.length<(action.kind==="river"?2:3)} onClick={finish}>Finish</Button></>}<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>arm(null)}>Cancel</Button></div></div>}
   </>}
   {current&&<Select value={selected&&selection?selection.kind+":"+selection.index:"none"} disabled={!!action||busy} onValueChange={v=>{const [kind,index]=v.split(":");setSelection(kind==="river"||kind==="lake"?{kind,index:Number(index)}:null);setVertex("0");}}>
    <SelectTrigger aria-label="Water feature" className="h-11"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="none">Select water feature</SelectItem>{current.rivers.map((_,i)=><SelectItem key={"r"+i} value={"river:"+i}>{label("river",i)}</SelectItem>)}{current.lakes.map((_,i)=><SelectItem key={"l"+i} value={"lake:"+i}>{label("lake",i)}</SelectItem>)}</SelectContent>
   </Select>}
   {selected&&selection&&<div className="space-y-2 rounded border p-2">
    {preview&&canEdit&&<><label className="block">Name<Input key={selection.kind+":"+selection.index+":"+selected.name} defaultValue={selected.name} maxLength={60} disabled={busy||!!action||!editActive} className="mt-1 h-10" onBlur={e=>{if(e.currentTarget.value!==selected.name){try{commit(updateWaterFeature(preview,selection,{name:e.currentTarget.value}));}catch(error){setError((error as Error).message);}}}}/></label>
    {selection.kind==="river"&&<RiverSize width={preview.rivers[selection.index].width} disabled={busy||!!action||!editActive} onChange={(width,merge)=>commit(updateWaterFeature(preview,selection,{width}),selection,merge)}/>}
    <div className="flex flex-wrap gap-1"><Select value={Number(vertex)<selected.pts.length?vertex:"0"} disabled={busy||!!action||!editActive} onValueChange={setVertex}><SelectTrigger aria-label="Water control point" className="h-10"><SelectValue/></SelectTrigger><SelectContent>{selected.pts.map((_,i)=><SelectItem key={i} value={String(i)}>Point {i+1}{selection.kind==="river"?(i===0?" · Source":i===selected.pts.length-1?" · Mouth":""):""}</SelectItem>)}</SelectContent></Select>
    <Button type="button" size="sm" variant="outline" disabled={busy||!!action||!editActive} onClick={()=>arm({type:"move",selection,vertex:Math.min(Number(vertex),selected.pts.length-1)})}>Move point</Button>
    {selection.kind==="river"&&<Button type="button" size="sm" variant="outline" disabled={busy||!!action||!editActive} onClick={()=>commit(reverseRiver(preview,selection.index))}>Reverse flow</Button>}
    <Button type="button" size="sm" variant="outline" disabled={busy||!!action||!editActive} onClick={()=>commit(removeWaterFeature(preview,selection),null)}>Remove</Button></div></>}
    {falls.length>0&&<p className="rounded border p-2">Possible waterfall{falls.length>1?"s":""} · {falls.length} steep {falls.length===1?"drop":"drops"} along this course. Largest estimated drop {Math.max(...falls.map(f=>f.dropM))} m. Check the gold marks on the map.</p>}
    {report&&<><p className="font-medium">Estimated flow</p><p>Source: {report.startM===null?"Unknown":Math.round(report.startM)+" m"} · Mouth: {report.endM===null?"Unknown":Math.round(report.endM)+" m"}</p><p>{report.outlet}</p>{report.warnings.map(w=><p key={w} className="text-muted-foreground">{w}</p>)}{!report.warnings.length&&<p>No obvious course or outlet conflict detected.</p>}</>}
   </div>}
   {!!warnings.length&&<details><summary className="cursor-pointer font-medium">Drainage review ({warnings.length} warnings)</summary><ul className="mt-2 space-y-1">{warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
   {preview&&canEdit&&<><div className="flex flex-wrap gap-1"><Button type="button" size="sm" variant="outline" disabled={!past.length||busy||!!action||!editActive} onClick={()=>changeHistory(false)}>Undo</Button><Button type="button" size="sm" variant="outline" disabled={!future.length||busy||!!action||!editActive} onClick={()=>changeHistory(true)}>Redo</Button></div>
    {!!warnings.length&&<label className="flex items-start gap-2"><input type="checkbox" checked={approved} disabled={busy} onChange={e=>setApproved(e.target.checked)}/>I reviewed the drainage warnings.</label>}
    <div className="flex flex-wrap gap-2"><Button type="button" size="sm" disabled={busy||!editActive||!!action||!!warnings.length&&!approved} onClick={()=>void save()}>Save water data</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={discard}>Discard draft</Button></div></>}
  </>}
  {error&&<p role="alert" className="text-destructive">{error}</p>}{message&&<p role="status">{message}</p>}
 </section>:null;
 // Keep the SVG in map proportions so horizontal and vertical reaches have the same width.
 const viewWidth=1000*aspect;
 const coords=(pts:Pt[])=>pts.map(([x,y])=>`${x*viewWidth},${y*1000}`).join(" ");
 const chosen=(kind:WaterKind,index:number)=>selection?.kind===kind&&selection.index===index;
 const overlay=active&&!blocked&&current?<svg aria-label="Atlas rivers and lakes" viewBox={`0 0 ${viewWidth} 1000`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
  {current.lakes.map((l,i)=><polygon key={i} points={coords(l.pts)} stroke={chosen("lake",i)?"#fff":l.painted?"none":"#7dd3fc"} fill={l.painted?"#38bdf8":"#38bdf855"} strokeWidth={2} vectorEffect="non-scaling-stroke"/>)}
  {current.rivers.map((r,i)=>{
   const width=r.width===undefined?undefined:r.width*1000;
   const effect=width===undefined?"non-scaling-stroke":undefined;
   return <g key={i} strokeLinecap="round" strokeLinejoin="round">
    <polyline points={coords(r.pts)} fill="none" stroke="#172b41" strokeWidth={width===undefined?4:width*1.15} vectorEffect={effect}/>
    <polyline points={coords(r.pts)} fill="none" stroke={chosen("river",i)?"#fff":reports[i]?.warnings.some(w=>w.includes("uphill"))?"#f59e0b":"#38bdf8"} strokeWidth={width??2.5} vectorEffect={effect}/>
    <circle cx={r.pts[0][0]*viewWidth} cy={r.pts[0][1]*1000} r={4} fill="#f8fafc"/><circle cx={r.pts.at(-1)![0]*viewWidth} cy={r.pts.at(-1)![1]*1000} r={4} fill="#38bdf8"/>
   </g>;
  })}
  {selected?.pts.map(([x,y],i)=><circle key={i} cx={x*viewWidth} cy={y*1000} r={4} stroke="#172b41" fill="#fff" vectorEffect="non-scaling-stroke"/>)}
  {falls.map(({point,dropM},i)=><circle key={"drop-"+i} cx={point[0]*viewWidth} cy={point[1]*1000} r={6} stroke="#472900" fill="#facc57" vectorEffect="non-scaling-stroke"><title>Possible waterfall · {dropM} m drop</title></circle>)}
  {action?.type==="draw"&&<g><polyline points={coords(points)} fill="none" stroke="#67e8f9" strokeWidth={3} vectorEffect="non-scaling-stroke" strokeDasharray="5 3"/>{points.map(([x,y],i)=><circle key={i} cx={x*viewWidth} cy={y*1000} r={4} fill="#67e8f9"/>)}</g>}
 </svg>:null;
 return {panel,overlay,tap,editActive,proposeRivers,readyForProposal:!blocked&&!preview&&!busy&&!!base,hasDraft:!!preview,hint:editActive?(action?.type==="follow"?"Follow downhill · tap the river source":action?.type==="move"?"Move water point":action?.type==="draw"?"Trace "+action.kind+" · "+points.length+" points":"Water draft · unsaved"):null};
}
