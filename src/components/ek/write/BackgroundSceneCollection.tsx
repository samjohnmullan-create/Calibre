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
 const read=useServerFn(getBackgroundAudio),[clips,setClips]=useState<{id:string;url:string}[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const urls=useRef<Record<string,string>>({}),mounted=useRef(true),running=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;Object.values(urls.current).forEach(u=>URL.revokeObjectURL(u));};},[]);
 async function collect(all:boolean,id?:string){
  if(running.current)return;running.current=true;setBusy(true);setError("");
  try{
   const parts=scene.parts.filter(p=>p.status==="ready"&&(all||p.id===id));
   for(const part of parts){
    if(!mounted.current)return;
    if(urls.current[part.id])continue;
    const r=await read({data:{projectId,chapterId:part.chapterId,id:part.id}});
    if(!mounted.current)return;if(!r.ok)throw new Error(r.error);
    urls.current[part.id]=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.audio),c=>c.charCodeAt(0))],{type:r.mime}));
    setClips(scene.parts.flatMap(p=>urls.current[p.id]?[{id:p.id,url:urls.current[p.id]!}]:[]));
   }
  }catch(e){if(mounted.current)setError(e instanceof Error?e.message:"Audio unavailable.");}
  finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 return <div className="space-y-2 rounded border p-3 min-w-0"><p className="font-medium">{scene.title}</p><p className="text-xs">{scene.ready}/{scene.total} clips ready · {clips.length} loaded</p>
 <progress className="w-full" value={scene.ready} max={Math.max(1,scene.total)}/>
 <Button type="button" variant="outline" disabled={busy||!scene.ready} onClick={()=>collect(true)}>{busy?"Collecting…":"Collect ready clips"}</Button>
 {scene.parts.map(p=><div key={p.id} className="rounded border p-2 space-y-1"><p className="text-xs break-words">{p.label} · {p.status}</p>{p.error&&<p className="text-xs text-destructive">{p.error}</p>}
 {urls.current[p.id]?<><audio controls className="w-full" src={urls.current[p.id]}/><a className="text-xs text-primary underline" href={urls.current[p.id]} download={"scene-part-"+p.scenePosition+".mp3"}>Download MP3</a><SaveWorldAudio key={p.id} projectId={projectId} url={urls.current[p.id]!} label={p.label} role="dialogue"/></>:p.status==="ready"&&<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>collect(false,p.id)}>Load clip</Button>}</div>)}
 {scene.complete&&clips.length===scene.total&&<SceneAudioExport projectId={projectId} clips={clips}/>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 <p className="text-xs text-muted-foreground">If any clip fails, successful clips remain available. Full scene export requires every part. Results expire after seven days.</p></div>;
}
