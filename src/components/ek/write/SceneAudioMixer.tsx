import {useAudioWorkStatus} from "@/components/ek/AudioWorkGuard";
import {useEffect,useRef,useState} from "react";
import {mixProjectSchema,parseMixProject,validateRelink} from "@/lib/ek/audio-project";
import {SaveWorldAudio,WorldAudioLibrary} from "@/components/ek/WorldAudioLibrary";
import {Button} from "@/components/ui/button";
import {encodeSceneWav,monoSamples,MAX_EXPORT_SECONDS,EXPORT_RATE} from "@/lib/ek/scene-audio-export";
import {mixScene,mixSoundscape,MAX_LAYER_BYTES,type MixRole} from "@/lib/ek/scene-audio-mix";
const ROLES=["ambience","effects","music"] as const;
type Track={file:File|null;volume:number;startSeconds:number;loop:boolean};
const defaults:Record<MixRole,Track>={ambience:{file:null,volume:0.2,startSeconds:0,loop:true},effects:{file:null,volume:0.4,startSeconds:0,loop:false},music:{file:null,volume:0.15,startSeconds:0,loop:true}};
export function SceneAudioMixer({source,projectId,onRendered}:{source?:string;projectId:string;onRendered?:(file:File)=>void}){
 const [duration,setDuration]=useState(60),[expected,setExpected]=useState<Partial<Record<MixRole,string>>>({});
 const importRef=useRef<HTMLInputElement>(null);
 const [tracks,setTracks]=useState(defaults),[voiceVolume,setVoiceVolume]=useState(1),[result,setResult]=useState<string|null>(null),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useAudioWorkStatus(duration!==60||voiceVolume!==1||JSON.stringify(tracks)!==JSON.stringify(defaults)||ROLES.some(role=>!!tracks[role].file||!!expected[role])||!!result,busy);
 const url=useRef<string|null>(null),active=useRef(true),running=useRef(false);
 useEffect(()=>{active.current=true;return()=>{active.current=false;if(url.current)URL.revokeObjectURL(url.current);};},[]);
 function reset(){if(url.current)URL.revokeObjectURL(url.current);url.current=null;setResult(null);setNotice("");setError("");}
 function update(role:MixRole,patch:Partial<Track>){reset();setTracks(old=>({...old,[role]:{...old[role],...patch}}));}
 function attach(role:MixRole,file:File){try{validateRelink(file,expected[role]??null);update(role,{file});setExpected(old=>({...old,[role]:undefined}));}catch(e){setError((e as Error).message);}}
 function exportProject(){try{const p=mixProjectSchema.parse({version:1,projectId,duration,voiceVolume,tracks:ROLES.map(role=>({role,filename:tracks[role].file?.name??expected[role]??null,volume:tracks[role].volume,startSeconds:tracks[role].startSeconds,loop:tracks[role].loop}))});const url=URL.createObjectURL(new Blob([JSON.stringify(p,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="soundscape-project.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setError((e as Error).message);}}
 async function restore(file:File){if(running.current)return;try{if(file.size>20000)throw new Error("Mix project too large.");const p=parseMixProject(await file.text(),projectId);if(running.current)return;if(ROLES.some(role=>tracks[role].file)&&!window.confirm("Replace the current mix settings?"))return;reset();setDuration(p.duration);setVoiceVolume(p.voiceVolume);setTracks(Object.fromEntries(p.tracks.map(t=>[t.role,{file:null,volume:t.volume,startSeconds:t.startSeconds,loop:t.loop}])) as Record<MixRole,Track>);setExpected(Object.fromEntries(p.tracks.filter(t=>t.filename).map(t=>[t.role,t.filename!])));setNotice("Mix settings restored. Relink the named audio files before rendering.");}catch(e){setError(e instanceof Error?e.message:"Invalid project.");}}
 async function render(){
  if(running.current)return;running.current=true;setBusy(true);reset();
  let ctx:AudioContext|undefined;
  try{
   if((source!==undefined&&!source.startsWith("blob:"))||typeof AudioContext==="undefined")throw new Error("Local audio mixing is unavailable in this browser.");
   ctx=new AudioContext({sampleRate:EXPORT_RATE});
   const decode=async(data:ArrayBuffer)=>{const a=await ctx!.decodeAudioData(data);if(!a.length||a.duration>MAX_EXPORT_SECONDS)throw new Error("Audio must be ten minutes or shorter.");return monoSamples(Array.from({length:a.numberOfChannels},(_,i)=>a.getChannelData(i)));};
   const voice=source?await decode(await (await fetch(source)).arrayBuffer()):undefined;
   const layers=[];
   for(const role of ROLES){
    const t=tracks[role];if(!t.file)continue;
    if(t.file.size>MAX_LAYER_BYTES)throw new Error("Each imported track must be 15 MB or smaller.");
    const samples=await decode(await t.file.arrayBuffer());
    if(!active.current)return;
    layers.push({samples,volume:t.volume,startSeconds:t.startSeconds,loop:t.loop});
   }
   if(!active.current)return;
   const mixed=voice?mixScene(voice,layers,ctx.sampleRate,voiceVolume):mixSoundscape(layers,ctx.sampleRate,duration);
   const blob=new Blob([encodeSceneWav([mixed.samples],ctx.sampleRate,0)],{type:"audio/wav"});
   const next=URL.createObjectURL(blob);
   url.current=next;setResult(next);setNotice(mixed.peakReduction<1?"Peak protection reduced the overall mix level.":"Mix ready.");
  }catch(e){if(active.current)setError(e instanceof Error?e.message:"Audio could not be mixed.");}
  finally{if(ctx)await ctx.close().catch(()=>{});running.current=false;if(active.current)setBusy(false);}
 }
 return <div className="space-y-3 rounded border p-3 min-w-0">
 <h4 className="font-medium">{source?"Audio Mixing Studio":"Soundscape Mixer"}</h4><p className="text-xs text-muted-foreground">{source?"Mix audio beneath the assembled dialogue and narration. The mix ends with the scene.":"Layer ambience, effects and music into a standalone soundscape. Choose its duration below."} Import audio you have permission to use. Rendering is local and uses no Spark coins.</p>
 {source?<label className="block text-xs">Dialogue and narration volume · {Math.round(voiceVolume*100)}%<input className="block w-full" type="range" min="0" max="1" step="0.05" value={voiceVolume} disabled={busy} onChange={e=>{reset();setVoiceVolume(Number(e.target.value));}}/></label>:<label className="block text-xs">Soundscape duration (seconds)<input type="number" className="w-full rounded border bg-background p-2" min={1} max={600} step={1} value={duration} disabled={busy} onChange={e=>{reset();setDuration(Math.max(1,Math.min(600,Math.floor(Number(e.target.value)||1))));}}/></label>}
 {ROLES.map(role=>{const t=tracks[role];return <div key={role} className="space-y-2 rounded border p-2 min-w-0"><p className="text-sm font-medium capitalize">{role}</p>{expected[role]&&<div className="space-y-1 text-xs"><p className="break-words">Relink: {expected[role]}</p><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>setExpected(old=>({...old,[role]:undefined}))}>Use another source</Button></div>}<input aria-label={"Import "+role+" audio"} className="block w-full text-xs" type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;attach(role,file);}}/><WorldAudioLibrary projectId={projectId} role={role} maxBytes={MAX_LAYER_BYTES} onSelect={file=>{if(!running.current)attach(role,file);}}/>{t.file&&<><p className="text-xs break-all">{t.file.name}</p><label className="block text-xs">Volume · {Math.round(t.volume*100)}%<input className="block w-full" type="range" min="0" max="1" step="0.05" value={t.volume} disabled={busy} onChange={e=>update(role,{volume:Number(e.target.value)})}/></label><label className="block text-xs">Start (seconds)<input className="w-full rounded border bg-background p-2" type="number" min="0" max="600" step="0.1" disabled={busy} value={t.startSeconds} onChange={e=>update(role,{startSeconds:Math.max(0,Math.min(600,Number(e.target.value)||0))})}/></label><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={t.loop} disabled={busy} onChange={e=>update(role,{loop:e.target.checked})}/>Loop until mix ends</label><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>update(role,{file:null})}>Remove track</Button></>}</div>;})}
 <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={exportProject}>Save mix project</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>importRef.current?.click()}>Open mix project</Button><input ref={importRef} type="file" accept=".json,application/json" className="hidden" aria-label="Open mix project" onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void restore(file);}}/></div><p className="text-xs text-muted-foreground">Project files save settings and source filenames, not audio bytes. Relink your original recordings when reopening.</p>
 <Button type="button" variant="outline" disabled={busy||ROLES.some(role=>!!expected[role])||(!source&&!ROLES.some(role=>tracks[role].file))} onClick={render}>{busy?"Mixing audio…":"Render mix"}</Button>
 {notice&&<p role="status" className="text-xs">{notice}</p>}{error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 {result&&<><audio className="w-full" controls src={result} aria-label="Mixed scene audio"/><a href={result} download={source?"mixed-scene.wav":"soundscape.wav"} className="text-sm text-primary underline">Download mixed WAV</a><SaveWorldAudio key={result} projectId={projectId} url={result} label={source?"Mixed scene":"Soundscape"} role="mix"/>{onRendered&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>{void fetch(result).then(r=>{if(!r.ok)throw new Error("Mix unavailable.");return r.blob();}).then(blob=>{if(active.current)onRendered(new File([blob],"mixed-chapter.wav",{type:"audio/wav"}));}).catch(()=>setError("Could not use the rendered mix."));}}>Use mix as chapter recording</Button>}</>}
 <p className="text-xs text-muted-foreground">One imported clip per layer, up to 15 MB each. Mono output, maximum ten minutes. Browser decoding support varies by format; use MP3 or WAV if needed.</p></div>;
}
