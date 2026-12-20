import {useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {listAtlasMapJobs,getAtlasEdit} from "@/lib/ek/ai/atlas-map-queue.functions";
import {loadQueuedMapImage} from "@/lib/ek/ai/map-gen-client";
import type {AtlasMapJob,EditInfo} from "@/lib/ek/atlas-map-queue";

export function BackgroundEdits({projectId,mapId,land,enabled,onEnable,onReview,onFrame,disabled}:{
 projectId:string;mapId:string;land:boolean;enabled:boolean;onEnable:(v:boolean)=>void;
 onReview:(id:string)=>void;onFrame?:(info:EditInfo)=>void;disabled:boolean;
}){
 const [jobs,setJobs]=useState<AtlasMapJob[]>([]),[message,setMessage]=useState("");
 const [loading,setLoading]=useState(false);
 const client=useQueryClient();
 async function refresh(){
  setLoading(true);setJobs([]);setMessage("");
  try{
   const result=await listAtlasMapJobs({data:{projectId}});
   const rows=result.jobs.filter(j=>j.edit?.mapId===mapId&&(j.edit.kind==="draw-land")===land);
   setJobs(rows);
   if(!rows.length)setMessage(result.enabled?"No background renders for this map.":"Background rendering unavailable.");
   void client.invalidateQueries({queryKey:["spark-atlas-map-jobs"]});
  }catch{setMessage("Could not refresh renders.");}finally{setLoading(false);}
 }
 return <div className="w-full min-w-0 space-y-1 text-xs">
  <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={enabled} disabled={disabled} onChange={e=>onEnable(e.target.checked)}/>Render in background · GPT</label>
  {enabled&&<p>After submission you can leave. Return here with the same settings to review the draft.</p>}
  <Button type="button" size="sm" variant="outline" disabled={loading||disabled} onClick={refresh}>{loading?"Checking…":"Check background renders"}</Button>
  {message&&<p role="status">{message}</p>}
  {jobs.filter(j=>j.edit?.mapId===mapId).map(j=><div className="break-words border-t py-1" key={j.id}>
   {j.name} · {j.edit?.model.split("-").pop()} · {j.edit?.quality} · {new Date(j.createdAt).toLocaleString()} · {j.status}
   {j.error&&<p>{j.error}</p>}
   {j.status==="completed"&&<div className="flex flex-wrap gap-1">
    {onFrame&&j.edit?.crop&&<Button type="button" size="sm" variant="outline" disabled={disabled} onClick={()=>onFrame(j.edit!)}>Restore frame</Button>}
    <Button type="button" size="sm" disabled={disabled} onClick={()=>onReview(j.id)}>Review draft</Button>
   </div>}
  </div>)}
 </div>;
}

export function EditDownload({projectId,id}:{projectId:string;id:string}){
 const [src,setSrc]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 async function load(){
  setBusy(true);setError("");
  try{
   const result=await getAtlasEdit({data:{projectId,id}});
   if(!result)throw Error();
   setSrc(await loadQueuedMapImage(result.url,result.maxBytes,result.mime));
  }catch{setError("Draft unavailable. Refresh Activity.");}finally{setBusy(false);}
 }
 return <div className="min-w-0">
 {src?<><img src={src} alt="Unprocessed terrain draft" className="max-h-56 w-full object-contain"/><a className="underline" href={src} download={"atlas-"+id+"."+src.split(";")[0].split("/")[1]}>Download raw draft</a></>:<Button type="button" variant="outline" size="sm" disabled={busy} onClick={load}>{busy?"Loading…":"Preview raw draft"}</Button>}
 {error&&<p role="alert">{error}</p>}
 <p className="text-xs text-muted-foreground">Open the original map and check background renders in the same tool to review with geography corrections.</p>
 </div>;
}
