import {useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {useReviewQueue} from "@/components/ek/ReviewQueue";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {SparkButton} from "@/components/ek/SparkButton";
import {backgroundAudioAvailable,queueBackgroundScene} from "@/lib/ek/ai/narration.functions";
import {MAX_BACKGROUND_SCENE_PARTS,type BackgroundScenePart} from "@/lib/ek/background-scene";
export function QueueScene({projectId,chapterId,parts,disabled,beforeGenerate}:{projectId:string;chapterId:string;parts:BackgroundScenePart[];disabled:boolean;beforeGenerate:()=>Promise<boolean>}){
 const {owner}=useReviewQueue(),check=useServerFn(backgroundAudioAvailable),submit=useServerFn(queueBackgroundScene),qc=useQueryClient();
 const enabled=useQuery({queryKey:["durable-audio-enabled",owner],enabled:!!owner,queryFn:()=>check(),staleTime:60000,retry:false}).data?.scenes===true;
 const [label,setLabel]=useState("Narrated scene"),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const running=useRef(false),pending=useRef<{signature:string;id:string}|null>(null),current=useRef(owner);current.current=owner;
 const valid=parts.length>0&&parts.length<=MAX_BACKGROUND_SCENE_PARTS&&parts.reduce((n,p)=>n+p.text.trim().length,0)<=2000;
 async function queue(){
  if(!owner||!valid||disabled||running.current||!label.trim())return;running.current=true;setBusy(true);setNotice("");const scope=owner;
  try{
   if(!await beforeGenerate())throw new Error("Save chapter before submitting.");
   if(current.current!==scope)return;
   const signature=JSON.stringify([scope,projectId,chapterId,label,parts]),sceneId=pending.current?.signature===signature?pending.current.id:crypto.randomUUID();
   pending.current={signature,id:sceneId};
   const r=await submit({data:{projectId,chapterId,label,parts,sceneId}});
   if(current.current!==scope)return;
   if(!r.ok){setNotice(r.error);pending.current=null;return;}
   pending.current=null;setNotice("Scene queued. Collect it from Spark Activity or the chapter's background audio list.");
   void qc.invalidateQueries({queryKey:["spark-audio-jobs",owner,projectId]});
  }catch{if(current.current===scope)setNotice("Submission not confirmed. Refresh Activity before trying again; the same request ID is retained in this session.");}
  finally{running.current=false;setBusy(false);}
 }
 if(!enabled)return null;
 return <div className="rounded border p-3 space-y-2"><p className="text-sm font-medium">Generate entire scene in background</p><p className="text-xs text-muted-foreground">Submit all approved voices in script order. Maximum 12 clips and 2,000 characters. The cost shown covers each segment; no automatic paid retries. Collect your scene from Activity or return to this chapter.</p>
 <label className="block text-xs">Scene title<Input maxLength={60} value={label} disabled={busy} onChange={e=>setLabel(e.target.value)}/></label>
 {valid?<SparkButton type="button" actions={parts.map(()=>"write" as const)} disabled={disabled||busy||!label.trim()} onClick={queue}>{busy?"Submitting…":"Queue all "+parts.length+" clips"}</SparkButton>:<p className="text-xs text-muted-foreground">Choose a shorter passage for a background scene.</p>}
 {notice&&<p role="status" className="text-xs">{notice}</p>}</div>;
}
