import {useEffect,useRef,useState} from "react";
import {SceneAudioMixer} from "./SceneAudioMixer";
import {SaveWorldAudio} from "@/components/ek/WorldAudioLibrary";
import {Button} from "@/components/ui/button";
import {encodeSceneWav,monoSamples,MAX_EXPORT_SECONDS,MAX_EXPORT_CLIPS,EXPORT_RATE} from "@/lib/ek/scene-audio-export";

export function SceneAudioExport({clips,projectId,label="Narrated scene"}:{projectId:string;clips:readonly {id:string;url:string}[];label?:string}){
 const filename=(label.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,80)||"narration")+".wav";
 const [gap,setGap]=useState(200),[busy,setBusy]=useState(false),[result,setResult]=useState<string|null>(null),[error,setError]=useState(""),[progress,setProgress]=useState(0);
 const mounted=useRef(true),running=useRef(false),download=useRef<string|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(download.current)URL.revokeObjectURL(download.current);};},[]);
 function reset(){if(download.current)URL.revokeObjectURL(download.current);download.current=null;setResult(null);}
 async function assemble(){
  if(running.current)return;
  if(!clips.length||clips.length>MAX_EXPORT_CLIPS){setError("Select a smaller scene for export.");return;}
  running.current=true;setBusy(true);setError("");setProgress(0);reset();
  let context:AudioContext|undefined;
  try{
   if(typeof AudioContext==="undefined")throw new Error("Your browser does not support local audio assembly. Download individual clips instead.");
   context=new AudioContext({sampleRate:EXPORT_RATE});
   const rate=context.sampleRate,decoded:Float32Array[]=[];let frames=0;
   for(const clip of clips){
    if(!mounted.current)return;
    if(!clip.url.startsWith("blob:"))throw new Error("Only local generated clips can be exported.");
    const r=await fetch(clip.url);if(!r.ok)throw new Error("A clip could not be loaded.");
    const data=await r.arrayBuffer();if(data.byteLength>1500000)throw new Error("An audio clip exceeds the size limit.");
    const audio=await context.decodeAudioData(data);
    frames+=audio.length;
    if(frames+Math.round(rate*gap/1000)*(clips.length-1)>rate*MAX_EXPORT_SECONDS)throw new Error("The assembled scene would exceed ten minutes.");
    decoded.push(monoSamples(Array.from({length:audio.numberOfChannels},(_,i)=>audio.getChannelData(i))));
    if(mounted.current)setProgress(decoded.length);
   }
   if(!mounted.current)return;
   const wave=encodeSceneWav(decoded,rate,gap),url=URL.createObjectURL(new Blob([wave],{type:"audio/wav"}));
   download.current=url;setResult(url);
  }catch(e){if(mounted.current)setError(e instanceof Error?e.message:"Unable to assemble audio. Download individual clips instead.");}
  finally{if(context)await context.close().catch(()=>{});running.current=false;if(mounted.current)setBusy(false);}
 }
 return <div className="space-y-2 rounded border p-3 min-w-0">
 <p className="text-sm font-medium">Export recording</p>
 <p className="text-xs text-muted-foreground">Combine all generated dialogue and narration in order into one WAV recording on this device. No extra Spark coins. Limit: ten minutes, 120 clips.</p>
 <label className="block text-xs">Pause between clips<select className="min-h-10 w-full rounded border bg-background p-2" disabled={busy} value={gap} onChange={e=>{reset();setGap(Number(e.target.value));}}>{[0,100,200,350,500,750,1000].map(v=><option key={v} value={v}>{v===0?"No added pause":v+" ms"}</option>)}</select></label>
 <Button type="button" variant="outline" disabled={busy} onClick={assemble}>{busy?"Assembling "+progress+" / "+clips.length:"Assemble WAV"}</Button>
 {result&&<div className="space-y-2"><audio controls src={result} className="w-full" aria-label="Combined scene WAV"/><a href={result} download={filename} className="text-sm text-primary underline">Download WAV recording</a><SaveWorldAudio key={result} projectId={projectId} url={result} label="Narrated scene" role="scene"/></div>}
 {result&&<SceneAudioMixer key={result} source={result} projectId={projectId}/>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 <p className="text-xs text-muted-foreground">Mono PCM, lossless after decoding the original clips. Mix music, effects and ambience after assembling the scene. Export may use substantial memory on mobile.</p>
 </div>;
}
