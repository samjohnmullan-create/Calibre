import {useEffect,useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {useReviewQueue} from "@/components/ek/ReviewQueue";
import {Button} from "@/components/ui/button";
import {SparkButton} from "@/components/ek/SparkButton";
import {chapterAudioAvailable,prepareChapterAudio,queueChapterAudio} from "@/lib/ek/ai/narration.functions";
import type {BackgroundScenePart} from "@/lib/ek/background-scene";
export function ChapterNarration({projectId,chapterId,speaker,available,beforeGenerate}:{projectId:string;chapterId:string;speaker:BackgroundScenePart["speaker"];available:boolean;beforeGenerate:()=>Promise<boolean>}){
 const {owner}=useReviewQueue(),check=useServerFn(chapterAudioAvailable),preview=useServerFn(prepareChapterAudio),submit=useServerFn(queueChapterAudio),qc=useQueryClient();
 const enabled=useQuery({queryKey:["chapter-audio-enabled",owner],queryFn:()=>check(),enabled:!!owner,retry:false,staleTime:60000}).data?.enabled===true;
 const [review,setReview]=useState<{title:string;parts:string[];snapshot:string}|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const run=useRef(false),mounted=useRef(true),pending=useRef<{snapshot:string;id:string}|null>(null);
 const scope=JSON.stringify([owner,projectId,chapterId,speaker]),current=useRef(scope);current.current=scope;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{setReview(null);setNotice("");pending.current=null;},[scope]);
 async function prepare(){
  if(run.current||!available||!owner)return;run.current=true;setBusy(true);setNotice("");setReview(null);
  try{if(!await beforeGenerate())throw new Error("Save chapter first.");if(!mounted.current||current.current!==scope)return;const r=await preview({data:{projectId,chapterId,speaker}});if(!mounted.current||current.current!==scope)return;if(!r.ok)throw new Error(r.error);setReview(r);}
  catch(e){if(mounted.current&&current.current===scope)setNotice(e instanceof Error?e.message:"Chapter preview unavailable.");}
  finally{run.current=false;if(mounted.current)setBusy(false);}
 }
 async function queue(){
  if(run.current||!review||!available||!owner)return;run.current=true;setBusy(true);setNotice("");
  try{if(!await beforeGenerate())throw new Error("Save chapter first.");if(!mounted.current||current.current!==scope)return;const sceneId=pending.current?.snapshot===review.snapshot?pending.current.id:crypto.randomUUID();pending.current={snapshot:review.snapshot,id:sceneId};
   const r=await submit({data:{projectId,chapterId,speaker,snapshot:review.snapshot,sceneId}});
   if(!mounted.current||current.current!==scope)return;if(!r.ok){setNotice(r.error);return;}
   pending.current=null;setReview(null);setNotice("Chapter queued. Collect recordings in Spark Activity Centre or below.");void qc.invalidateQueries({queryKey:["spark-audio-jobs",owner,projectId]});
  }catch{if(mounted.current&&current.current===scope)setNotice("Submission not confirmed. Refresh Activity before retrying; the request ID is retained here.");}
  finally{run.current=false;if(mounted.current)setBusy(false);}
 }
 if(!enabled)return null;
 return <div className="space-y-2 rounded border p-3 min-w-0"><h4 className="font-medium">Full chapter narration</h4>
 <p className="text-xs text-muted-foreground">Narrate the entire saved chapter with the selected voice. Review the exact ordered clips and total coin cost before submitting. Up to 15,000 characters / 60 clips. This is single-voice narration; use Scene script & cast for multi-character dialogue.</p>
 <Button type="button" variant="outline" disabled={busy||!available} onClick={prepare}>{busy?"Working…":"Review saved chapter · free"}</Button>
 {review&&<><p className="text-sm font-medium">{review.title} · {review.parts.length} clips</p><details><summary className="text-xs">Review all clips</summary><div className="max-h-64 overflow-y-auto space-y-2">{review.parts.map((p,i)=><p key={i} className="text-xs whitespace-pre-wrap break-words border-b pb-1">{i+1}. {p}</p>)}</div></details><SparkButton type="button" actions={review.parts.map(()=>"write" as const)} disabled={busy||!available} onClick={queue}>Queue entire chapter</SparkButton></>}
 {notice&&<p role="status" className="text-xs">{notice}</p>}
 </div>;
}
