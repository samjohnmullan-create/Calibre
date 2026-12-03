import {useEffect,useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {BackgroundSceneCollection} from "./BackgroundSceneCollection";
import {SaveWorldAudio} from "@/components/ek/WorldAudioLibrary";
import {Button} from "@/components/ui/button";
import {SparkButton} from "@/components/ek/SparkButton";
import {backgroundAudioAvailable,listBackgroundAudio,queueNarration,getBackgroundAudio} from "@/lib/ek/ai/narration.functions";
import type {VoiceProfile} from "@/lib/ek/character-voice";
import {supabase} from "@/integrations/supabase/client";
export function BackgroundNarration({projectId,chapterId,text,speaker,profile,available,beforeGenerate}:{projectId:string;chapterId:string;text:string;speaker:string;profile:VoiceProfile;available:boolean;beforeGenerate:()=>Promise<boolean>}){
 const qc=useQueryClient(),check=useServerFn(backgroundAudioAvailable),list=useServerFn(listBackgroundAudio),enqueue=useServerFn(queueNarration),read=useServerFn(getBackgroundAudio);
 const [owner,setOwner]=useState<string|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[recording,setRecording]=useState<{id:string;url:string}|null>(null);
 const url=useRef<string|null>(null),running=useRef(false),mounted=useRef(true),account=useRef<string|null>(null),pending=useRef<{signature:string;id:string}|null>(null);
 useEffect(()=>{mounted.current=true;const {data}=supabase.auth.onAuthStateChange((_event,session)=>{const next=session?.user.id??null;if(next===account.current)return;account.current=next;setOwner(next);setNotice("");setRecording(null);pending.current=null;if(url.current)URL.revokeObjectURL(url.current);url.current=null;});return()=>{mounted.current=false;data.subscription.unsubscribe();if(url.current)URL.revokeObjectURL(url.current);};},[]);
 const enabled=useQuery({queryKey:["durable-audio-enabled",owner],enabled:!!owner,queryFn:()=>check(),staleTime:60000,retry:false}).data?.enabled===true;
 const key=["spark-audio-jobs",owner,projectId];
 const q=useQuery({queryKey:key,queryFn:()=>list({data:{projectId}}),enabled:enabled&&!!owner,refetchInterval:q=>q.state.data?.some(j=>j.status==="queued"||j.status==="running")?8000:30000,gcTime:0,staleTime:0,retry:false});
 async function start(){
  if(!enabled||!owner||!available||!text.trim()||running.current)return;
  running.current=true;setBusy(true);setNotice("");
  const scope=owner;
  try{
   if(!await beforeGenerate())throw new Error("Save the chapter before queuing audio.");
   if(!mounted.current||account.current!==scope)return;
   const signature=JSON.stringify([projectId,chapterId,text,speaker,profile]);
   const id=pending.current?.signature===signature?pending.current.id:crypto.randomUUID();
   pending.current={signature,id};
   const r=await enqueue({data:{projectId,chapterId,id,text,speaker:speaker==="narrator"?{kind:"narrator",profile}:{kind:"character",entryId:speaker}}});
   if(!mounted.current||account.current!==scope)return;
   if(!r.ok){pending.current=null;setNotice(r.error);return;}
   pending.current=null;setNotice("Audio queued. Return to this chapter to collect it.");
   void qc.invalidateQueries({queryKey:key});
  }catch{if(mounted.current&&account.current===scope)setNotice("Submission not confirmed. Refresh the queue before retrying; the same request ID is retained in this session.");}
  finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 async function listen(id:string){
  if(running.current||!owner)return;running.current=true;setBusy(true);setNotice("");
  const scope=owner;
  try{const r=await read({data:{projectId,chapterId,id}});if(!mounted.current||account.current!==scope)return;if(!r.ok){setNotice(r.error);return;}
   if(url.current)URL.revokeObjectURL(url.current);url.current=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.audio),c=>c.charCodeAt(0))],{type:r.mime}));setRecording({id,url:url.current});
  }catch{if(mounted.current&&account.current===scope)setNotice("Recording unavailable.");}
  finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 if(!enabled)return null;
 const jobs=(q.data??[]).filter(j=>j.chapterId===chapterId);
 return <div className="space-y-2 border-t pt-3 min-w-0">
 <h4 className="font-medium">Background narration</h4><p className="text-xs text-muted-foreground">Queue one selected segment. You can leave this chapter while it runs. Return to collect the result within seven days. No automatic paid retries.</p>
 <SparkButton type="button" actions={["write"]} disabled={busy||!available||!text.trim()} onClick={start}>Queue selected segment</SparkButton>
 {q.isError&&<p role="alert" className="text-xs text-destructive">Audio queue could not be refreshed.</p>}
 <Button type="button" variant="outline" size="sm" disabled={busy||q.isFetching} onClick={()=>void q.refetch()}>Refresh audio jobs</Button>
 <BackgroundSceneCollection key={owner+":"+projectId+":"+chapterId} projectId={projectId} jobs={jobs}/>
 {jobs.filter(j=>!j.sceneId).map(j=><div key={j.id} className="rounded border p-2 space-y-1"><p className="text-sm">{j.label} · {j.status}</p><p className="text-xs text-muted-foreground">{new Date(j.createdAt).toLocaleString()}</p>{j.error&&<p className="text-xs text-destructive">{j.error}</p>}{j.status==="ready"&&<Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>listen(j.id)}>Load recording</Button>}{recording?.id===j.id&&<><audio controls src={recording.url} className="w-full"/><a className="text-xs text-primary underline" href={recording.url} download="background-narration.mp3">Download MP3</a><SaveWorldAudio key={recording.url} projectId={projectId} url={recording.url} label={j.label} role="dialogue"/></>}</div>)}
 {notice&&<p role="status" className="text-xs">{notice}</p>}</div>;
}
