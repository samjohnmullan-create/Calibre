import {sceneAudioContext} from "@/lib/ek/studio-handoff";
import {SparkContextInspector} from "@/components/ek/SparkContextInspector";
import {readCulturalMusic,culturalMusicPrompt} from "@/lib/ek/cultural-music";
import {instrumentLyriaPrompt} from "@/lib/ek/instrument-forge";
import {useEffect,useRef,useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQueryClient} from "@tanstack/react-query";
import {SaveWorldAudio,WorldAudioLibrary} from "@/components/ek/WorldAudioLibrary";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {SongwritingStudio} from "./SongwritingStudio";
import {QueueLoreAudio} from "./QueueLoreAudio";
import {SparkButton} from "./SparkButton";
import {generateMusicClip} from "@/lib/ek/ai/music-forge.functions";
import {readMusicBrief,writeMusicBrief,buildMusicPrompt,type MusicBrief} from "@/lib/ek/music-forge";
import type {Property,LoreEntry} from "@/lib/ek/api";
export function MusicForge({projectId,entryId,name,summary,properties,entries,readOnly,onChange,instrument=false}:{instrument?:boolean;projectId:string;entryId:string;name:string;summary?:string|null;properties:Property[];entries:LoreEntry[];readOnly:boolean;onChange:(p:Property[])=>void}){
 const [brief,setBrief]=useState<MusicBrief>(()=>readMusicBrief(properties)),[busy,setBusy]=useState(false),[sample,setSample]=useState<string|null>(null),[error,setError]=useState("");
 const request=useServerFn(generateMusicClip),qc=useQueryClient(),running=useRef(false),active=useRef(true),url=useRef<string|null>(null);
 const cultural=readCulturalMusic(properties),sceneContext=sceneAudioContext(properties,entries,projectId);
 const instruments=entries.filter(e=>e.project_id===projectId&&e.type==="instrument"&&!e.is_secret);
 useEffect(()=>{active.current=true;return()=>{active.current=false;if(url.current)URL.revokeObjectURL(url.current);};},[]);
 function patch(p:Partial<MusicBrief>){setBrief(old=>({...old,...p}));}
 async function generate(){
  if(readOnly||running.current||!brief.prompt.trim())return;
  running.current=true;setBusy(true);setError("");
  try{
   const r=await request({data:{projectId,entryId,prompt:brief.prompt}});
   if(!active.current)return;
   if(!r.ok){setError(r.error);return;}
   if(url.current)URL.revokeObjectURL(url.current);
   url.current=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.audio),c=>c.charCodeAt(0))],{type:r.mime}));setSample(url.current);
  }catch{if(active.current)setError("Music preview could not finish.");}
  finally{running.current=false;if(active.current)setBusy(false);void qc.invalidateQueries({queryKey:["coins","wallet"]});void qc.invalidateQueries({queryKey:["wallet"]});}
 }
 const locked=readOnly||busy;
 return <div className="min-w-0 space-y-3">
 <p className="text-xs text-muted-foreground">Create a short original musical audition. Genre, mood, tempo and linked instrument descriptions shape the reviewed prompt; they are not exact synthesis controls. Only the prompt is sent to the model.</p>
 <label className="block text-xs">Genre<Input value={brief.genre} maxLength={100} readOnly={locked} onChange={e=>patch({genre:e.target.value})}/></label>
 <label className="block text-xs">Mood<Input value={brief.mood} maxLength={100} readOnly={locked} onChange={e=>patch({mood:e.target.value})}/></label>
 <label className="block text-xs">Approximate tempo · {brief.tempo} BPM<input className="block w-full" type="range" min={40} max={220} value={brief.tempo} disabled={locked} onChange={e=>patch({tempo:Number(e.target.value)})}/></label>
 <div className="space-y-1"><p className="text-xs font-medium">Fictional instruments (up to four)</p>{instruments.length?<div className="max-h-44 overflow-y-auto space-y-2">{instruments.map(i=><label key={i.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={brief.instrumentIds.includes(i.id)} disabled={locked||(!brief.instrumentIds.includes(i.id)&&brief.instrumentIds.length>=4)} onChange={e=>patch({instrumentIds:e.target.checked?[...brief.instrumentIds,i.id]:brief.instrumentIds.filter(id=>id!==i.id)})}/>{i.name}</label>)}</div>:<p className="text-xs text-muted-foreground">Create a Musical instrument lore entry to use its acoustic description here.</p>}</div>
 {cultural&&!readOnly&&<Button type="button" variant="outline" disabled={busy} onClick={()=>{if(brief.prompt&&!window.confirm("Replace the current prompt?"))return;patch({prompt:culturalMusicPrompt(cultural,entries,projectId,name),instrumentIds:cultural.instruments.filter(i=>instruments.some(e=>e.id===i.id)).slice(0,4).map(i=>i.id)});}}>Build ensemble / tradition composition</Button>}
 {instrument&&!readOnly&&<Button type="button" variant="outline" disabled={busy} onClick={()=>{if(brief.prompt&&!window.confirm("Replace the reviewed music prompt?"))return;patch({prompt:(instrumentLyriaPrompt(properties,name)+" Mood: "+brief.mood+". Tempo: "+brief.tempo+" BPM. Style: "+brief.genre).slice(0,1600)});}}>Build instrument audition</Button>}
 {!readOnly&&<Button type="button" variant="outline" disabled={busy} onClick={()=>{if(brief.prompt&&!window.confirm("Replace the reviewed music prompt?"))return;patch({prompt:buildMusicPrompt(brief,{name,summary},instruments)});}}>Build lore-aware music prompt</Button>}
 {sceneContext&&!readOnly&&<div className="rounded border p-2 space-y-2"><p className="text-xs break-words">Scene context: {sceneContext}</p><Button type="button" variant="outline" disabled={busy} onClick={()=>{if(brief.prompt&&!window.confirm("Replace the current music prompt with a scene score?"))return;patch({prompt:("Original cinematic score for this scene. Reflect its pacing and atmosphere, without narration or imitation. "+sceneContext+". "+buildMusicPrompt(brief,{name,summary},instruments)).slice(0,1600)});}}>Build scene soundtrack prompt</Button></div>}
 <label className="block text-xs">Reviewed music prompt<Textarea rows={5} maxLength={1600} value={brief.prompt} readOnly={locked} onChange={e=>patch({prompt:e.target.value})}/></label>
 <SparkContextInspector scope="provider" description="Only the reviewed prompt is sent to Lyria. Changing genre, tempo or selected instruments does not update that prompt until you rebuild or edit it." rows={[{label:"Subject",value:name},{label:"Model",value:"Lyria 3 Clip · approx. 30 seconds"},{label:"Selected instruments (prompt-building only)",value:brief.instrumentIds.map(id=>instruments.find(e=>e.id===id)?.name??"Unavailable").join(", ")||"None"},{label:"Destination",value:"Download or save to private world audio library"}]}><div className="rounded border p-2"><p className="font-medium">Reviewed prompt sent to model</p><p className="mt-1 whitespace-pre-wrap break-words">{brief.prompt.trim()||"No prompt yet"}</p></div></SparkContextInspector>
 {!readOnly&&<div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>onChange(writeMusicBrief(properties,brief))}>Save music brief</Button><SparkButton type="button" actions={["write"]} disabled={busy||!brief.prompt.trim()} onClick={generate}>{busy?"Generating music…":"Generate Lyria preview"}</SparkButton></div>}
 {!readOnly&&<QueueLoreAudio projectId={projectId} entryId={entryId} request={{kind:"music",prompt:brief.prompt}} disabled={busy||!brief.prompt.trim()}/>}
 <p className="text-xs text-muted-foreground">Experimental Lyria 3 Clip · approximately 30 seconds · one paid Spark request. MP3 output only; provider format compatibility is not yet confirmed.</p>
 {sample&&<><audio controls src={sample} className="w-full" aria-label="Generated music"/><a className="text-xs text-primary underline" href={sample} download="music-forge-preview.mp3">Download music MP3</a><SaveWorldAudio key={sample} projectId={projectId} url={sample} label={name+" music"} role="music"/></>}
 <SongwritingStudio key={entryId} projectId={projectId} entryId={entryId} brief={brief} name={name} summary={summary} instruments={instruments} properties={properties} readOnly={readOnly} onChange={onChange}/>
 {!readOnly&&<WorldAudioLibrary projectId={projectId} role="music"/>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </div>;
}
