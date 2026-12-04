import {supportedDeliveries,deliveryLabel,type Delivery} from "@/lib/ek/audio-director";
import {useEffect,useRef,useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQueryClient} from "@tanstack/react-query";
import {SaveWorldAudio} from "@/components/ek/WorldAudioLibrary";
import {Button} from "@/components/ui/button";
import {SparkButton} from "./SparkButton";
import {generateVoiceSample} from "@/lib/ek/ai/character-voice.functions";
import {splitSpeech,voiceLabel,type VoiceProfile} from "@/lib/ek/character-voice";

export function SpokenReply({projectId,entryId,text,profile,onBeforeSend}:{projectId:string;entryId:string;text:string;profile:VoiceProfile;onBeforeSend:()=>Promise<void>}){
 const [delivery,setDelivery]=useState<Delivery>("saved");
 const deliveries=supportedDeliveries(profile);
 const [open,setOpen]=useState(false),[index,setIndex]=useState(0),[audio,setAudio]=useState<Record<number,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const cache=useRef<Record<number,string>>({}),active=useRef(true),running=useRef(false);
 const request=useServerFn(generateVoiceSample),qc=useQueryClient();
 useEffect(()=>{active.current=true;return()=>{active.current=false;Object.values(cache.current).forEach(url=>URL.revokeObjectURL(url));cache.current={};};},[]);
 let segments:string[]=[];let invalid="";
 try{segments=splitSpeech(text,profile);}catch(e){invalid=(e as Error).message;}
 async function generate(){
  if(running.current||cache.current[index]||!segments[index])return;
  running.current=true;setBusy(true);setError("");
  try{
   await onBeforeSend();
   const result=await request({data:{projectId,entryId,text:segments[index]!,delivery}});
   if(!active.current)return;
   if(!result.ok){setError(result.error);return;}
   const bytes=Uint8Array.from(atob(result.audio),c=>c.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:result.mime}));
   cache.current={...cache.current,[index]:url};setAudio(cache.current);
  }catch{if(active.current)setError("Could not generate speech. Please try again.");}
  finally{running.current=false;if(active.current)setBusy(false);void qc.invalidateQueries({queryKey:["coins","wallet"]});void qc.invalidateQueries({queryKey:["wallet"]});}
 }
 return <div className="mt-2 min-w-0 space-y-2">
 <Button type="button" size="sm" variant="outline" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?"Hide voice player":"Listen to reply"}</Button>
 {open&&<div className="space-y-2 rounded border p-2">
 <p className="text-xs text-muted-foreground">{voiceLabel(profile.voice)} · AI-generated speech using the saved character voice.</p>
 {deliveries.length>1&&<label className="block text-xs">Delivery<select className="min-h-10 w-full rounded border bg-background p-2" disabled={busy} value={delivery} onChange={e=>{if(Object.keys(cache.current).length&&!window.confirm("Change delivery and clear these temporary clips? Download or save them first."))return;Object.values(cache.current).forEach(v=>URL.revokeObjectURL(v));cache.current={};setAudio({});setDelivery(e.target.value as Delivery);setError("");}}>{deliveries.map(d=><option key={d} value={d}>{deliveryLabel(d)}</option>)}</select></label>}
 {invalid?<p role="alert" className="text-xs text-destructive">{invalid}</p>:<>
 {segments.length>1&&<label className="block text-xs">Reply segment<select className="w-full min-h-10 rounded border bg-background p-2" disabled={busy} value={index} onChange={e=>{setIndex(Number(e.target.value));setError("");}}>{segments.map((_,i)=><option key={i} value={i}>Part {i+1} of {segments.length}{audio[i]?" · Generated":""}</option>)}</select></label>}
 <p className="whitespace-pre-wrap break-words text-xs">{segments[index]}</p>
 {audio[index]?<><audio controls className="w-full" src={audio[index]} aria-label="Spoken character reply"/><a className="text-xs text-primary underline" href={audio[index]} download={"character-reply-"+(index+1)+".mp3"}>Save MP3</a><SaveWorldAudio key={audio[index]} projectId={projectId} url={audio[index]!} label={"Character reply "+(index+1)} role="dialogue"/></>:<SparkButton type="button" actions={["write"]} disabled={busy||!segments.length} onClick={generate}>{busy?"Generating speech…":"Generate speech"}</SparkButton>}
 <p className="text-xs text-muted-foreground">Each new segment is charged separately. Replay is free while this reply remains on screen; download MP3 files to reuse later.</p>
 </>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </div>}
 </div>;
}
