import {useEffect,useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {useReviewQueue} from "@/components/ek/ReviewQueue";
import {SparkButton} from "@/components/ek/SparkButton";
import {Button} from "@/components/ui/button";
import {loreAudioAvailability,queueLoreAudio} from "@/lib/ek/ai/lore-audio.functions";
import type {SoundBrief} from "@/lib/ek/sound-forge";
type Request={kind:"sound";brief:SoundBrief}|{kind:"music";prompt:string}|{kind:"music-pro";prompt:string};
export function QueueLoreAudio({projectId,entryId,request,disabled}:{projectId:string;entryId:string;request:Request;disabled:boolean}){
 const {owner}=useReviewQueue(),check=useServerFn(loreAudioAvailability),submit=useServerFn(queueLoreAudio),qc=useQueryClient();
 const availability=useQuery({queryKey:["lore-audio-availability",owner],enabled:!!owner,queryFn:()=>check(),staleTime:60000,retry:false});
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const pending=useRef<{signature:string;id:string}|null>(null),running=useRef(false),current=useRef(owner),mounted=useRef(true);current.current=owner;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 async function queue(){
  if(!owner||disabled||running.current||availability.isError||!availability.data?.[request.kind])return;running.current=true;setBusy(true);setNotice("");const scope=owner;
  try{
   const signature=JSON.stringify([owner,projectId,entryId,request]),id=pending.current?.signature===signature?pending.current.id:crypto.randomUUID();pending.current={signature,id};
   const r=await submit({data:{projectId,entryId,id,request}});
   if(!mounted.current||current.current!==scope)return;
   pending.current=null;setNotice(r.ok?"Queued. Collect from Spark Activity Centre.":r.error);
   void qc.invalidateQueries({queryKey:["spark-audio-jobs",owner,projectId]});
  }catch{if(mounted.current&&current.current===scope)setNotice("Submission not confirmed. Refresh Activity before retrying.");}
  finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 if(owner&&availability.isError)return <div className="space-y-1 text-xs" role="status"><p>Background audio availability could not be checked. Existing results are not changed.</p><Button type="button" size="sm" variant="outline" onClick={()=>void availability.refetch()}>Retry background audio check</Button></div>;
 if(!availability.data?.[request.kind])return null;
 return <div className="space-y-1"><SparkButton type="button" actions={[request.kind==="music-pro"?"music_pro":"write"]} disabled={busy||disabled} onClick={queue}>{busy?"Submitting…":request.kind==="music-pro"?"Generate full song in background":"Generate in background"}</SparkButton>{notice&&<p role="status" className="text-xs">{notice}</p>}</div>;
}
