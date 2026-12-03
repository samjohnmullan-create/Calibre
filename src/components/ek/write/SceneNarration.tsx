import {useEffect,useRef,useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {SparkButton} from "@/components/ek/SparkButton";
import {narratePassage} from "@/lib/ek/ai/narration.functions";
import {buildSceneScript,sceneAudioPlan,UNASSIGNED,type ScriptLine,type ScriptSpeaker} from "@/lib/ek/scene-narration";
import type {VoiceProfile,SpeechCatalogItem} from "@/lib/ek/character-voice";

export function SceneNarration({projectId,chapterId,text,narrator,speakers,catalog,beforeGenerate}:{projectId:string;chapterId:string;text:string;narrator:VoiceProfile;speakers:ScriptSpeaker[];catalog:SpeechCatalogItem[];beforeGenerate:()=>Promise<boolean>}){
 const [lines,setLines]=useState<ScriptLine[]>([]),[approved,setApproved]=useState(false),[clips,setClips]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const urls=useRef<Record<string,string>>({}),running=useRef(false),active=useRef(true),request=useServerFn(narratePassage),qc=useQueryClient();
 const version=JSON.stringify([text,narrator,speakers.map(s=>[s.id,s.name,s.voice])]);
 function clear(){Object.values(urls.current).forEach(u=>URL.revokeObjectURL(u));urls.current={};setClips({});setApproved(false);}
 useEffect(()=>{active.current=true;return()=>{active.current=false;Object.values(urls.current).forEach(u=>URL.revokeObjectURL(u));urls.current={};};},[]);
 function prepare(){try{clear();setLines(buildSceneScript(text,speakers));setError("");}catch(e){setError((e as Error).message);}}
 let plan:ReturnType<typeof sceneAudioPlan>=[],validation="";
 if(lines.length){try{plan=sceneAudioPlan(lines,narrator,speakers);}catch(e){validation=(e as Error).message;}}
 const currentVersion=useRef(version);
 useEffect(()=>{currentVersion.current=version;clear();setLines([]);setError("");},[version]);
 const ready=!!plan.length&&plan.every(p=>catalog.some(m=>m.id===p.profile.model&&m.voices.includes(p.profile.voice)));
 async function generate(part:typeof plan[number]){
  if(running.current||!approved||!ready||urls.current[part.id])return;
  running.current=true;setBusy(true);setError("");const snapshot=version;
  try{
   if(!await beforeGenerate())throw new Error("Save the chapter before generating audio.");
   const result=await request({data:{projectId,chapterId,text:part.text,speaker:part.speaker==="narrator"?{kind:"narrator",profile:part.profile}:{kind:"character",entryId:part.speaker}}});
   if(!active.current||currentVersion.current!==snapshot)return;
   if(!result.ok){setError(result.error);return;}
   const bytes=Uint8Array.from(atob(result.audio),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:result.mime}));
   urls.current={...urls.current,[part.id]:url};setClips(urls.current);
  }catch(e){if(active.current)setError(e instanceof Error?e.message:"Audio generation failed.");}
  finally{running.current=false;if(active.current)setBusy(false);void qc.invalidateQueries({queryKey:["coins","wallet"]});void qc.invalidateQueries({queryKey:["wallet"]});}
 }
 return <div className="min-w-0 space-y-3 rounded-lg border p-3">
 <h4 className="font-medium">Scene script & cast</h4>
 <p className="text-xs text-muted-foreground">Detect double-quoted dialogue and suggest speakers only from explicit nearby speech attribution. Review every assignment; uncertain speakers remain unassigned. Preparing the script is free and does not edit the manuscript.</p>
 <Button type="button" variant="outline" disabled={busy||!text.trim()} onClick={prepare}>Prepare scene script</Button>
 {lines.length>0&&<><p className="text-xs">{lines.filter(l=>l.kind==="dialogue").length} dialogue blocks · {lines.filter(l=>l.speaker===UNASSIGNED).length} need assignment</p>
 <div className="max-h-96 overflow-y-auto space-y-2">{lines.filter(l=>l.text.trim()).map(line=><div key={line.id} className="space-y-1 rounded border p-2"><p className="text-xs font-medium">{line.kind==="dialogue"?"Dialogue":"Narration"} · {line.reason}</p><p className="text-sm whitespace-pre-wrap break-words">{line.text}</p><select aria-label={"Speaker for line "+(line.id+1)} className="w-full min-h-10 rounded border bg-background p-2 text-sm" disabled={busy} value={line.speaker} onChange={e=>{clear();setLines(old=>old.map(l=>l.id===line.id?{...l,speaker:e.target.value,reason:"Author assigned"}:l));}}><option value={UNASSIGNED}>Unassigned — choose speaker</option><option value="narrator">Narrator</option>{speakers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></div>)}</div>
 {validation&&<p role="alert" className="text-xs text-destructive">{validation}</p>}
 {!validation&&!ready&&<p className="text-xs text-muted-foreground">Some assigned voices are not currently available.</p>}
 <Button type="button" variant="outline" disabled={busy||!ready||approved} onClick={()=>setApproved(true)}>{approved?"Script approved":"Approve speaker assignments"}</Button>
 {approved&&<><p className="text-xs text-muted-foreground">{plan.length} audio segments. Generate each separately at the displayed Spark price. Replay generated clips for free during this session.</p><div className="space-y-2">{plan.map((part,i)=><div key={part.id} className="rounded border p-2 space-y-2"><p className="text-xs font-medium">Part {i+1} · {part.speaker==="narrator"?"Narrator":speakers.find(s=>s.id===part.speaker)?.name}</p><p className="text-xs whitespace-pre-wrap break-words">{part.text}</p>{clips[part.id]?<><audio controls src={clips[part.id]} className="w-full" aria-label={"Scene audio part "+(i+1)}/><a href={clips[part.id]} download={"scene-part-"+String(i+1).padStart(2,"0")+".mp3"} className="text-xs text-primary underline">Download MP3</a></>:<SparkButton type="button" actions={["write"]} disabled={busy||!ready} onClick={()=>generate(part)}>Generate part {i+1}</SparkButton>}</div>)}</div></>}
 </>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </div>;
}
