import {useEffect,useRef,useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {QueueScene} from "./QueueScene";
import {SceneAudioExport} from "./SceneAudioExport";
import {SparkButton} from "@/components/ek/SparkButton";
import {narratePassage} from "@/lib/ek/ai/narration.functions";
import {buildSceneScript,sceneAudioPlan,missingSceneParts,completeScenePlaylist,UNASSIGNED,type ScriptLine,type ScriptSpeaker} from "@/lib/ek/scene-narration";
import {supportedDeliveries,deliveryLabel,type Delivery} from "@/lib/ek/audio-director";
import type {VoiceProfile,SpeechCatalogItem} from "@/lib/ek/character-voice";

export function SceneNarration({projectId,chapterId,text,narrator,speakers,catalog,beforeGenerate}:{projectId:string;chapterId:string;text:string;narrator:VoiceProfile;speakers:ScriptSpeaker[];catalog:SpeechCatalogItem[];beforeGenerate:()=>Promise<boolean>}){
 const [lines,setLines]=useState<ScriptLine[]>([]),[approved,setApproved]=useState(false),[clips,setClips]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [progress,setProgress]=useState<{done:number;total:number}|null>(null),[playing,setPlaying]=useState(false),[playIndex,setPlayIndex]=useState(0),[playError,setPlayError]=useState("");
 const stopRequested=useRef(false),player=useRef<HTMLAudioElement>(null);
 const urls=useRef<Record<string,string>>({}),running=useRef(false),active=useRef(true),request=useServerFn(narratePassage),qc=useQueryClient();
 const version=JSON.stringify([text,narrator,speakers.map(s=>[s.id,s.name,s.voice])]);
 function clear(){stopRequested.current=true;player.current?.pause();setPlaying(false);setPlayIndex(0);setPlayError("");Object.values(urls.current).forEach(u=>URL.revokeObjectURL(u));urls.current={};setClips({});setApproved(false);}
 useEffect(()=>{active.current=true;return()=>{active.current=false;stopRequested.current=true;player.current?.pause();Object.values(urls.current).forEach(u=>URL.revokeObjectURL(u));urls.current={};};},[]);
 function prepare(){try{clear();setLines(buildSceneScript(text,speakers));setError("");}catch(e){setError((e as Error).message);}}
 let plan:ReturnType<typeof sceneAudioPlan>=[],validation="";
 if(lines.length){try{plan=sceneAudioPlan(lines,narrator,speakers);}catch(e){validation=(e as Error).message;}}
 const currentVersion=useRef(version);
 useEffect(()=>{currentVersion.current=version;clear();setLines([]);setError("");},[version]);
 const ready=!!plan.length&&plan.every(p=>catalog.some(m=>m.id===p.profile.model&&m.voices.includes(p.profile.voice)));
 const pending=missingSceneParts(plan,clips),playlist=completeScenePlaylist(plan,clips);
 async function generateParts(parts:typeof plan){
  if(running.current||!approved||!ready||!parts.length)return;
  running.current=true;stopRequested.current=false;setBusy(true);setError("");setProgress({done:0,total:parts.length});const snapshot=version;
  try{
   if(!await beforeGenerate())throw new Error("Save the chapter before generating audio.");
   let done=0;
   for(const part of parts){
    if(stopRequested.current||!active.current||currentVersion.current!==snapshot)break;
    if(urls.current[part.id]){done++;setProgress({done,total:parts.length});continue;}
    const result=await request({data:{projectId,chapterId,text:part.text,delivery:part.delivery,speaker:part.speaker==="narrator"?{kind:"narrator",profile:part.baseProfile}:{kind:"character",entryId:part.speaker}}});
    if(!active.current||currentVersion.current!==snapshot)break;
    if(!result.ok){setError(result.error+" — queue paused; generated clips are retained.");break;}
    const bytes=Uint8Array.from(atob(result.audio),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:result.mime}));
    urls.current={...urls.current,[part.id]:url};setClips(urls.current);
    done++;setProgress({done,total:parts.length});
   }
  }catch(e){if(active.current&&currentVersion.current===snapshot)setError(e instanceof Error?e.message:"Audio generation failed.");}
  finally{running.current=false;if(active.current){setBusy(false);setProgress(null);}void qc.invalidateQueries({queryKey:["coins","wallet"]});void qc.invalidateQueries({queryKey:["wallet"]});}
 }
 function playPart(index:number){
  const audio=player.current,part=playlist[index];
  if(!audio||!part){setPlaying(false);return;}
  setPlayIndex(index);setPlayError("");audio.src=part.url;setPlaying(true);
  void audio.play().catch(()=>{setPlaying(false);setPlayError("Playback was blocked or unavailable. Press Play to resume.");});
 }
 return <div className="min-w-0 space-y-3 rounded-lg border p-3">
 <h4 className="font-medium">Scene script & cast</h4>
 <p className="text-xs text-muted-foreground">Detect double-quoted dialogue and suggest speakers only from explicit nearby speech attribution. Review every assignment; uncertain speakers remain unassigned. Preparing the script is free and does not edit the manuscript. Choose a supported emotional delivery for each line. Changing assignments or delivery resets generated scene clips; download any clips you want to retain first.</p>
 <Button type="button" variant="outline" disabled={busy||!text.trim()} onClick={prepare}>Prepare scene script</Button>
 {lines.length>0&&<><p className="text-xs">{lines.filter(l=>l.kind==="dialogue").length} dialogue blocks · {lines.filter(l=>l.speaker===UNASSIGNED).length} need assignment</p>
 <div className="max-h-96 overflow-y-auto space-y-2">{lines.filter(l=>l.text.trim()).map(line=>{const base=line.speaker==="narrator"?narrator:speakers.find(s=>s.id===line.speaker)?.voice;const deliveries=base?supportedDeliveries(base):[];return <div key={line.id} className="space-y-1 rounded border p-2"><p className="text-xs font-medium">{line.kind==="dialogue"?"Dialogue":"Narration"} · {line.reason}</p><p className="text-sm whitespace-pre-wrap break-words">{line.text}</p><select aria-label={"Speaker for line "+(line.id+1)} className="w-full min-h-10 rounded border bg-background p-2 text-sm" disabled={busy} value={line.speaker} onChange={e=>{clear();setLines(old=>old.map(l=>l.id===line.id?{...l,speaker:e.target.value,delivery:"saved",reason:"Author assigned"}:l));}}><option value={UNASSIGNED}>Unassigned — choose speaker</option><option value="narrator">Narrator</option>{speakers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
 {base&&<label className="block text-xs">Audio direction<select aria-label={"Delivery for line "+(line.id+1)} className="w-full min-h-10 rounded border bg-background p-2 text-sm" disabled={busy||deliveries.length<2} value={line.delivery??"saved"} onChange={e=>{clear();setLines(old=>old.map(l=>l.id===line.id?{...l,delivery:e.target.value as Delivery}:l));}}>{deliveries.map(d=><option key={d} value={d}>{deliveryLabel(d)}</option>)}</select></label>}
 {base&&deliveries.length===1&&<p className="text-xs text-muted-foreground">This voice has no supported delivery variants in this adapter.</p>}
 </div>;})}</div>
 {validation&&<p role="alert" className="text-xs text-destructive">{validation}</p>}
 {!validation&&!ready&&<p className="text-xs text-muted-foreground">Some assigned voices are not currently available.</p>}
 <Button type="button" variant="outline" disabled={busy||!ready||approved} onClick={()=>setApproved(true)}>{approved?"Script approved":"Approve speaker assignments"}</Button>
 {approved&&<><QueueScene projectId={projectId} chapterId={chapterId} disabled={busy||!ready} beforeGenerate={beforeGenerate} parts={plan.map(p=>({text:p.text,delivery:p.delivery,speaker:p.speaker==="narrator"?{kind:"narrator",profile:p.baseProfile}:{kind:"character",entryId:p.speaker}}))}/><p className="text-xs text-muted-foreground">{Object.keys(clips).length} of {plan.length} segments generated. Generate up to 12 missing segments per batch; the displayed total is the cost of that batch. Completed clips are retained if you stop or a request fails. Keep this page open: this is not a background job.</p>
 <div className="flex flex-wrap items-center gap-2">{pending.length>0&&<SparkButton type="button" actions={pending.map(()=>"write" as const)} disabled={busy||!ready} onClick={()=>generateParts(pending)}>Generate next {pending.length} {pending.length===1?"segment":"segments"}</SparkButton>}{busy&&<Button type="button" variant="outline" onClick={()=>{stopRequested.current=true;}}>Stop after current clip</Button>}</div>
 {progress&&<div role="status" className="space-y-1 text-xs"><p>{progress.done} of {progress.total} completed in this batch</p><progress className="w-full" value={progress.done} max={progress.total}/></div>}
 {playlist.length>0&&<div className="space-y-2 rounded border p-3"><p className="text-sm font-medium">Play complete scene</p><p className="text-xs text-muted-foreground">Clip {playIndex+1} of {playlist.length} · continuous playback in script order</p><audio ref={player} controls className="w-full" aria-label="Complete scene playback" onEnded={()=>{if(playIndex+1<playlist.length)playPart(playIndex+1);else setPlaying(false);}} onPause={()=>setPlaying(false)} onPlay={()=>setPlaying(true)}/><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={()=>playPart(0)}>Play from beginning</Button><Button type="button" variant="outline" onClick={()=>{if(player.current?.src&&player.current.paused){void player.current.play().catch(()=>setPlayError("Playback unavailable."));}else if(!player.current?.src)playPart(playIndex);else player.current?.pause();}}>{playing?"Pause":"Resume"}</Button></div>{playError&&<p role="alert" className="text-xs text-destructive">{playError}</p>}<p className="text-xs text-muted-foreground">No additional coins for playback.</p><SceneAudioExport key={JSON.stringify(playlist)} clips={playlist} projectId={projectId}/></div>}<div className="space-y-2">{plan.map((part,i)=><div key={part.id} className="rounded border p-2 space-y-2"><p className="text-xs font-medium">Part {i+1} · {part.speaker==="narrator"?"Narrator":speakers.find(s=>s.id===part.speaker)?.name} · {deliveryLabel(part.delivery)}</p><p className="text-xs whitespace-pre-wrap break-words">{part.text}</p>{clips[part.id]?<><audio controls src={clips[part.id]} className="w-full" aria-label={"Scene audio part "+(i+1)}/><a href={clips[part.id]} download={"scene-part-"+String(i+1).padStart(2,"0")+".mp3"} className="text-xs text-primary underline">Download MP3</a></>:<SparkButton type="button" actions={["write"]} disabled={busy||!ready} onClick={()=>generateParts([part])}>Generate part {i+1}</SparkButton>}</div>)}</div></>}
 </>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </div>;
}
