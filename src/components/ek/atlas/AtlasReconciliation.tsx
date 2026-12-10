import {useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {Link} from "@tanstack/react-router";
import {supabase} from "@/integrations/supabase/client";
import type {MapRow,Feature} from "@/lib/ek/api";
import {readAllPages} from "@/lib/ek/pagination";
import {reconcileChild,promotedFeature,reconciliationSnapshot,type ReconciliationItem} from "@/lib/ek/atlas-reconciliation";
import {Button} from "@/components/ui/button";
import {toast} from "sonner";
async function inspect(projectId:string,parentId:string,childId:string){
 const role=await supabase.rpc("can_edit_project",{_project:projectId});if(role.error||!role.data)throw Error("Only project editors can promote map features.");
 const [maps,entries,layers,features]=await Promise.all([
  supabase.from("maps").select("*").eq("project_id",projectId).in("id",[parentId,childId]),
  readAllPages(async(offset,size)=>{const r=await supabase.from("lore_entries").select("id,project_id,realm_id,name,type,is_secret,properties").eq("project_id",projectId).order("id").range(offset,offset+size-1);if(r.error)throw r.error;return r.data??[];}),
  readAllPages(async(offset,size)=>{const r=await supabase.from("overlay_layers").select("*").eq("project_id",projectId).order("id").range(offset,offset+size-1);if(r.error)throw r.error;return r.data??[];}),
  readAllPages(async(offset,size)=>{const r=await supabase.from("map_features").select("*").eq("project_id",projectId).in("map_id",[parentId,childId]).order("id").range(offset,offset+size-1);if(r.error)throw r.error;return r.data??[];})
 ]);
 if(maps.error)throw maps.error;const parent=maps.data?.find(m=>m.id===parentId),child=maps.data?.find(m=>m.id===childId);
 if(!parent||!child)throw Error("Parent or child map unavailable.");
 const rows=features as unknown as Feature[],parentFeatures=rows.filter(f=>f.map_id===parentId);
 return {parent,child,parentFeatures,analysis:reconcileChild({parent,child,entries,layers,parentFeatures,childFeatures:rows.filter(f=>f.map_id===childId)})};
}
export function AtlasReconciliation({parent,children,initialChildId}:{parent:MapRow;children:MapRow[];initialChildId?:string}){
 const qc=useQueryClient(),[id,setId]=useState(initialChildId??""),[report,setReport]=useState<Awaited<ReturnType<typeof inspect>>|null>(null),[chosen,setChosen]=useState<string[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[result,setResult]=useState<string[]>([]);
 const rows=report?.analysis.items??[],newRows=rows.filter(r=>r.status==="new");
 async function analyse(){if(!id||busy)return;setBusy(true);setError("");setChosen([]);setResult([]);setReport(null);try{setReport(await inspect(parent.project_id,parent.id,id));}catch(e){setError(e instanceof Error?e.message:"Could not read current features.");}finally{setBusy(false);}}
 async function approve(){
  if(!report||!chosen.length||busy||!window.confirm("Copy "+chosen.length+" reviewed feature(s) to the parent? Existing shapes and lore will remain unchanged."))return;
  setBusy(true);setError("");try{
   const latest=await inspect(parent.project_id,parent.id,id);
   if(latest.analysis.error||latest.parent.updated_at!==report.parent.updated_at||latest.child.updated_at!==report.child.updated_at||reconciliationSnapshot(latest.analysis.items,chosen)!==reconciliationSnapshot(rows,chosen))throw Error("Map features changed. Analyse the child again.");
   const selected=latest.analysis.items.filter(r=>chosen.includes(r.source.id)&&r.status==="new");
   if(selected.length!==chosen.length)throw Error("Some contributions are no longer available.");
   const now=new Date().toISOString(),sort=Math.max(-1,...latest.parentFeatures.map(f=>f.sort))+1;
   const insert=selected.map((r,i)=>promotedFeature(r,parent.id,crypto.randomUUID(),now,sort+i));
   const saved=await supabase.from("map_features").insert(insert.map(f=>({...f,style:f.style as never,geometry:f.geometry as never}))).select("id");
   if(saved.error||saved.data?.length!==insert.length)throw Error(saved.error?.message??"Save was not confirmed. Analyse again before retrying.");
   setResult(saved.data.map(f=>f.id));setChosen([]);setReport(null);
   await qc.invalidateQueries({predicate:q=>["features","entryFeatures","childFeatures","enclosingAreas","ingredient-placements","atlas-shared-context"].includes(String(q.queryKey[0]))});
   toast.success("Reviewed features copied to parent; existing geography unchanged.");
  }catch(e){setError(e instanceof Error?e.message:"Promotion failed.");}finally{setBusy(false);}
 }
 const label:Record<ReconciliationItem["status"],string>={new:"Ready to copy",existing:"Already present",conflict:"Needs review",local:"Child detail only",blocked:"Unavailable"};
 return <details className="rounded-lg border p-3 space-y-3"><summary className="cursor-pointer text-sm font-medium">Reconcile child geography &amp; placements</summary><p className="text-xs text-muted-foreground">Promote selected named, public physical features from a calibrated direct child. Parent copies retain lore identity, dates and source provenance. No existing parent shape, physical file or relationship is overwritten.</p>
 <label className="block text-xs">Child map<select value={id} disabled={busy} onChange={e=>{setId(e.target.value);setReport(null);setChosen([]);setResult([]);}} className="w-full min-h-11 rounded border bg-background p-2"><option value="">Choose a child map</option>{children.map(c=><option value={c.id} key={c.id}>{c.name} · {c.calibration_status}</option>)}</select></label>
 <Button variant="outline" disabled={busy||!id} onClick={()=>void analyse()}>{busy?"Checking…":"Analyse child"}</Button>{error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 {report&&<>{report.analysis.error?<p className="text-xs text-amber-600">{report.analysis.error}</p>:<><p className="text-xs">{newRows.length} new · {rows.filter(r=>r.status==="existing").length} existing · {rows.filter(r=>r.status==="conflict").length} conflicts · {rows.filter(r=>r.status==="local"||r.status==="blocked").length} local or unavailable</p>
 <div className="flex gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>setChosen(newRows.slice(0,100).map(r=>r.source.id))}>Select ready (up to 100)</Button><Button size="sm" variant="ghost" disabled={busy} onClick={()=>setChosen([])}>Clear</Button></div>
 <div className="max-h-72 overflow-y-auto space-y-1">{rows.slice(0,300).map(r=><div className="rounded border p-2 text-xs" key={r.source.id}><label className="flex gap-2 items-start"><input type="checkbox" checked={chosen.includes(r.source.id)} disabled={busy||r.status!=="new"||chosen.length>=100&&!chosen.includes(r.source.id)} onChange={e=>setChosen(v=>e.target.checked?[...v,r.source.id]:v.filter(x=>x!==r.source.id))}/><span><b>{r.name}</b> · {label[r.status]}<small className="block text-muted-foreground">{r.reason}</small>{r.source.valid_from!==null||r.source.valid_to!==null?<small>Period: {r.source.valid_from??"open"} – {r.source.valid_to??"open"}</small>:null}</span></label><Link className="text-primary hover:underline" to="/p/$projectId/atlas/$mapId" params={{projectId:parent.project_id,mapId:report.child.id}} search={{focus:r.source.id,year:r.source.valid_from??r.source.valid_to??undefined}}>Inspect source</Link></div>)}</div>{rows.length>300&&<p className="text-xs">Showing the first 300 review entries.</p>}
 <Button disabled={busy||!chosen.length} onClick={()=>void approve()}>Approve {chosen.length} new placements</Button></>}</>}
 {result.length>0&&<div className="rounded border p-2 text-xs"><p>{result.length} copies saved. Each is independently editable or removable on the parent.</p><Link className="text-primary hover:underline" to="/p/$projectId/atlas/$mapId" params={{projectId:parent.project_id,mapId:parent.id}} search={{focus:result[0]}}>Inspect parent copy</Link></div>}
 <p className="text-xs text-muted-foreground">World maps retain major settlements rather than every building or local landmark. Conflicts require manual resolution. This does not regenerate artwork; use artwork revisions above after reviewing geometry.</p></details>;
}
