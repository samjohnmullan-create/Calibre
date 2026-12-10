import {useAudioWorkStatus} from "@/components/ek/AudioWorkGuard";
import {useLoreIndex,useRelationships} from "@/lib/ek/api";
import {soundscapeCandidates,reviewedSoundscape} from "@/lib/ek/soundscape-context";
import {SparkContextInspector} from "@/components/ek/SparkContextInspector";
import {useEffect,useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {SaveWorldAudio,WorldAudioLibrary} from "@/components/ek/WorldAudioLibrary";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {QueueLoreAudio} from "./QueueLoreAudio";
import {SparkButton} from "./SparkButton";
import {soundForgeAvailability,generateSoundEffect} from "@/lib/ek/ai/sound-forge.functions";
import {readSoundBrief,writeSoundBrief,soundPrompt,SOUND_TYPES,SOUND_LABELS,type SoundBrief} from "@/lib/ek/sound-forge";
import type {Property} from "@/lib/ek/api";
export function SoundForge({projectId,entryId,name,type,summary,properties,readOnly,onChange}:{projectId:string;entryId:string;name:string;type:string;summary?:string|null;properties:Property[];readOnly:boolean;onChange:(p:Property[])=>void}){
 const [brief,setBrief]=useState<SoundBrief>(()=>readSoundBrief(properties,type)),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[audio,setAudio]=useState<string|null>(null),[error,setError]=useState("");
 const check=useServerFn(soundForgeAvailability),generate=useServerFn(generateSoundEffect),qc=useQueryClient();
 const status=useQuery({queryKey:["sound-forge-availability"],queryFn:()=>check(),enabled:open&&!readOnly,retry:false,staleTime:60000});
 const active=useRef(true),running=useRef(false),url=useRef<string|null>(null);
 const {data:entries=[]}=useLoreIndex(projectId),{data:relationships=[],isError:linksError}=useRelationships(projectId);
 const [contextOpen,setContextOpen]=useState(false),[contextYear,setContextYear]=useState(""),[contextIds,setContextIds]=useState<string[]>([]),[contextNotice,setContextNotice]=useState("");
 const root=entries.find(e=>e.id===entryId&&e.project_id===projectId),yearValid=!contextYear.trim()||Number.isSafeInteger(Number(contextYear));
 const candidates=root&&yearValid?soundscapeCandidates({...root,properties},entries,relationships,projectId,contextYear.trim()?Number(contextYear):undefined):[];
 useEffect(()=>{active.current=true;return()=>{active.current=false;if(url.current)URL.revokeObjectURL(url.current);};},[]);
 function change(patch:Partial<SoundBrief>){if(url.current)URL.revokeObjectURL(url.current);url.current=null;setAudio(null);setBrief(old=>({...old,...patch}));setError("");}
 async function audition(){
  if(readOnly||running.current||!status.data?.effects||brief.kind==="music"||!brief.prompt.trim())return;
  running.current=true;setBusy(true);setError("");
  try{const r=await generate({data:{projectId,entryId,brief}});if(!active.current)return;if(!r.ok){setError(r.error);return;}
   if(url.current)URL.revokeObjectURL(url.current);
   url.current=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.audio),c=>c.charCodeAt(0))],{type:r.mime}));setAudio(url.current);
  }catch{if(active.current)setError("Unable to generate a sound sample.");}
  finally{running.current=false;if(active.current)setBusy(false);void qc.invalidateQueries({queryKey:["coins","wallet"]});void qc.invalidateQueries({queryKey:["wallet"]});}
 }
 useAudioWorkStatus(JSON.stringify(brief)!==JSON.stringify(readSoundBrief(properties,type))||!!audio,busy);
 const locked=readOnly||busy;
 return <div className="space-y-3 min-w-0">
 <p className="text-xs text-muted-foreground">Design a sound for this lore entry. Save the brief for later reuse. Only the reviewed prompt is sent to the provider; no automatic transfer of other lore.</p>
 <label className="block text-xs">Sound type<select className="min-h-10 w-full rounded border bg-background p-2" value={brief.kind} disabled={locked} onChange={e=>change({kind:e.target.value as SoundBrief["kind"]})}>{SOUND_TYPES.map(k=><option key={k} value={k}>{SOUND_LABELS[k]}</option>)}</select></label>
 {!readOnly&&<Button type="button" variant="outline" disabled={busy} onClick={()=>{if(brief.prompt&&!window.confirm("Replace the current prompt with a lore-based suggestion?"))return;change({prompt:soundPrompt({...brief,prompt:""},{name,summary,properties})});}}>Build prompt from this entry</Button>}
 {!readOnly&&brief.kind==="ambience"&&<details className="rounded border p-3" open={contextOpen} onToggle={e=>setContextOpen(e.currentTarget.open)}><summary className="cursor-pointer font-medium text-sm">Connected environmental lore</summary><div className="mt-2 space-y-2"><p className="text-xs text-muted-foreground">Choose up to four eligible connected entries to build an editable prompt. Nothing is sent to an audio provider until you generate.</p><label className="block text-xs">World year<input type="number" step={1} className="w-full rounded border bg-background p-2" value={contextYear} disabled={locked} onChange={e=>{setContextYear(e.target.value);setContextIds([]);setContextNotice("");}} placeholder="All recorded years"/></label>{!yearValid&&<p className="text-xs text-destructive">Enter a whole-number year.</p>}{linksError&&<p className="text-xs text-destructive">Could not load relationships.</p>}{!candidates.length&&<p className="text-xs text-muted-foreground">No eligible connected environmental lore. Link places, creatures or instruments in Connections first.</p>}<div className="max-h-48 overflow-y-auto space-y-1">{candidates.map(e=><label key={e.id} className="flex gap-2 text-sm"><input type="checkbox" disabled={locked||(!contextIds.includes(e.id)&&contextIds.length>=4)} checked={contextIds.includes(e.id)} onChange={ev=>setContextIds(old=>ev.target.checked?[...old,e.id]:old.filter(id=>id!==e.id))}/><span className="break-words">{e.name} · {e.type}</span></label>)}</div><Button type="button" variant="outline" size="sm" disabled={locked||!yearValid||!contextIds.length} onClick={()=>{if(brief.prompt&&!window.confirm("Replace the current prompt with the reviewed lore context?"))return;const r=reviewedSoundscape(brief,{name,summary,properties},candidates,contextIds);change({prompt:r.prompt});setContextNotice(r.included.length+" connected entries included within the provider prompt limit. Review below.");}}>Build connected soundscape</Button>{contextNotice&&<p role="status" className="text-xs text-muted-foreground">{contextNotice}</p>}</div></details>}
 <label className="block text-xs">Reviewed sound prompt<Textarea rows={4} maxLength={450} value={brief.prompt} readOnly={locked} onChange={e=>change({prompt:e.target.value})} placeholder="Describe acoustic texture, materials, rhythm and atmosphere."/></label>
 {!readOnly&&<><Button type="button" variant="outline" disabled={busy} onClick={()=>onChange(writeSoundBrief(properties,brief))}>Save sound brief</Button><Button type="button" variant="ghost" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?"Hide audition controls":"Open audition controls"}</Button>
 {open&&<div className="space-y-2 rounded border p-3">
 <p className="text-xs">ElevenLabs Sound Effects v3 · short experimental samples</p>
 <label className="block text-xs">Duration · {brief.duration}s<input className="block w-full" type="range" min={1} max={10} step={1} disabled={busy} value={brief.duration} onChange={e=>change({duration:Number(e.target.value)})}/></label>
 <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={brief.loop} disabled={busy} onChange={e=>change({loop:e.target.checked})}/>Request a seamless loop</label>
 <label className="block text-xs">Prompt influence · {Math.round(brief.influence*100)}%<input className="block w-full" type="range" min={0} max={1} step={0.05} disabled={busy} value={brief.influence} onChange={e=>change({influence:Number(e.target.value)})}/></label>
 <SparkContextInspector scope="provider" description="The reviewed sound prompt and effect settings are sent to the provider; other lore is not transferred automatically." rows={[{label:"Subject",value:name},{label:"Engine",value:"ElevenLabs Sound Effects v3"},{label:"Duration",value:brief.duration+" seconds"},{label:"Loop",value:brief.loop?"Requested":"Off"},{label:"Prompt influence",value:Math.round(brief.influence*100)+"%"},{label:"Destination",value:"Download or private world audio library"}]}><p className="font-medium">Reviewed prompt</p><p className="whitespace-pre-wrap break-words">{brief.prompt.trim()||"No prompt yet"}</p></SparkContextInspector>
 {brief.kind==="music"?<p className="text-xs text-muted-foreground">Use Music &amp; culture in Audio Studio for Lyria composition and full songs.</p>:status.isError?<div role="status" className="space-y-1 text-xs"><p>Sound provider availability could not be checked. No generation was started.</p><Button type="button" size="sm" variant="outline" onClick={()=>void status.refetch()}>Retry provider check</Button></div>:!status.data?.effects?<p className="text-xs text-muted-foreground">{status.isPending?"Checking provider…":"ElevenLabs sound effects are not configured. Save your brief for later; no coins will be charged."}</p>:<SparkButton type="button" actions={["write"]} disabled={busy||!brief.prompt.trim()} onClick={audition}>{busy?"Generating sound…":"Generate sound audition"}</SparkButton>}
 <QueueLoreAudio projectId={projectId} entryId={entryId} request={{kind:"sound",brief}} disabled={busy||brief.kind==="music"||!brief.prompt.trim()}/>
 {audio&&<><audio controls src={audio} className="w-full" aria-label="Generated sound audition"/><a href={audio} download="sound-forge-sample.mp3" className="text-xs text-primary underline">Download MP3 for Audio Mixing Studio</a><SaveWorldAudio key={audio} projectId={projectId} url={audio} label={name+" sound"} role={brief.kind==="ambience"?"ambience":"effects"}/></>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 <p className="text-xs text-muted-foreground">One paid request per audition. Download or save to the private library when available.</p>
 <WorldAudioLibrary projectId={projectId}/>
 </div>}</>}
 </div>;
}
