import {useEffect,useRef,useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {getBackgroundAudio} from "@/lib/ek/ai/narration.functions";
import {groupBackgroundScenes,type BackgroundAudioJob} from "@/lib/ek/background-scene";
import {SceneAudioExport} from "./SceneAudioExport";
import {SaveWorldAudio} from "@/components/ek/WorldAudioLibrary";
export function BackgroundSceneCollection({projectId,jobs}:{projectId:string;jobs:readonly BackgroundAudioJob[]}){
 const scenes=groupBackgroundScenes(jobs);
 return <>{scenes.map(scene=><SceneResult key={scene.id+":"+scene.parts.map(p=>p.id).join(",")} projectId={projectId} scene={scene}/>)}</>;
}
function SceneResult({projectId,scene}:{projectId:string;scene:ReturnType<typeof groupBackgroundScenes>[number]}){
 const read=useServerFn(getBackgroundAudio),[clips,setClips]=useState<{id:string;url:string}[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[section,setSection]=useState(0);
 const urls=useRef<Record<string,string>>({}),mounted=useRef(true),running=useRef(false),player=useRef<HTMLAudioElement>(null),[playIndex,setPlayIndex]=useState(0);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;player.current?.pause();Object.values(urls.current).forEach(u=>URL.revokeObjectURL(u));};},[]);
 const sectionCount=Math.max(1,Math.ceil(scene.total/12)),start=section*12+1,end=Math.min(scene.total,start+11);
 const shown=scene.parts.filter(p=>(p.scenePosition??0)>=start&&(p.scenePosition??0)<=end);
 const sectionClips=shown.flatMap(p=>urls.current[p.id]?[{id:p.id,url:urls.current[p.id]!}]:[]);
 const sectionReady=shown.length===end-start+1&&shown.every((p,i)=>p.scenePosition===start+i&&p.status==="ready");
 const sectionComplete=sectionReady&&sectionClips.length===shown.length;
 async function collect(ids:readonly string[]){
  if(running.current)return;running.current=true;setBusy(true);setError("");
  try{
   const parts=scene.parts.filter(p=>p.status==="ready"&&ids.includes(p.id));
   for(const part of parts){
    if(!mounted.current)return;
    if(urls.current[part.id])continue;
    if(!part.chapterId)throw new Error("Chapter unavailable.");
    const r=await read({data:{projectId,chapterId:part.chapterId,id:part.id}});
    if(!mounted.current)return;if(!r.ok)throw new Error(r.error);
    urls.current[part.id]=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.audio),c=>c.charCodeAt(0))],{type:r.mime}));
    setClips(scene.parts.flatMap(p=>urls.current[p.id]?[{id:p.id,url:urls.current[p.id]!}]:[]));
   }
  }catch(e){if(mounted.current)setError(e instanceof Error?e.message:"Audio unavailable.");}
  finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 function play(index:number){const audio=player.current,clip=clips[index];if(!audio||!clip)return;setPlayIndex(index);audio.src=clip.url;void audio.play().catch(()=>setError("Playback blocked. Press Play to resume."));}
 return <div className="space-y-2 rounded border p-3 min-w-0"><p className="font-medium">{scene.title}</p><p className="text-xs">{scene.ready}/{scene.total} clips ready · {clips.length} loaded</p>
 <progress className="w-full" value={scene.ready} max={Math.max(1,scene.total)}/>
 {sectionCount>1&&<><label className="block text-xs">Chapter section<select className="min-h-10 w-full rounded border bg-background p-2" value={section} disabled={busy} onChange={e=>setSection(Number(e.target.value))}>{Array.from({length:sectionCount},(_,i)=><option key={i} value={i}>Section {i+1} of {sectionCount} · clips {i*12+1}–{Math.min(scene.total,i*12+12)}</option>)}</select></label><p className="text-xs text-muted-foreground">Collect and export one section at a time for long chapters, especially on mobile.</p></>}
 <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy||!shown.some(p=>p.status==="ready")} onClick={()=>collect(shown.map(p=>p.id))}>{busy?"Collecting…":sectionCount>1?"Collect this section":"Collect ready clips"}</Button>{sectionCount>1&&<Button type="button" variant="ghost" disabled={busy||!scene.ready} onClick={()=>collect(scene.parts.map(p=>p.id))}>Collect all ready clips</Button>}</div>
 {scene.complete&&clips.length===scene.total&&<div className="space-y-1 rounded border p-2"><p className="text-xs font-medium">Continuous playback · clip {playIndex+1} of {clips.length}</p><audio ref={player} controls className="w-full" onEnded={()=>{if(playIndex+1<clips.length)play(playIndex+1);}}/><Button type="button" variant="outline" onClick={()=>play(0)}>Play entire recording</Button></div>}
 <details open={sectionCount===1}><summary className="text-xs">Individual recordings</summary><div className="space-y-2 pt-2">{shown.map(p=><div key={p.id} className="rounded border p-2 space-y-1"><p className="text-xs break-words">{p.label} · {p.status}</p>{p.error&&<p className="text-xs text-destructive">{p.error}</p>}
 {urls.current[p.id]?<><audio controls className="w-full" src={urls.current[p.id]}/><a className="text-xs text-primary underline" href={urls.current[p.id]} download={"audio-part-"+String(p.scenePosition).padStart(2,"0")+".mp3"}>Download MP3</a><SaveWorldAudio key={p.id} projectId={projectId} url={urls.current[p.id]!} label={p.label} role="dialogue"/></>:p.status==="ready"&&<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>collect([p.id])}>Load clip</Button>}</div>)}</div></details>
 {sectionComplete&&(sectionCount>1||scene.complete)&&<SceneAudioExport key={scene.id+":"+section} projectId={projectId} clips={sectionClips} label={scene.title+(sectionCount>1?" · section "+(section+1)+" of "+sectionCount:"")}/>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 <p className="text-xs text-muted-foreground">Successful clips remain available if another clip fails. Individual sections must be complete before export. Each WAV export is limited to ten minutes. Save important recordings; temporary results expire after seven days.</p></div>;
}
