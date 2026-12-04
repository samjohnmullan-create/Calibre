import {useAudioWorkStatus} from "@/components/ek/AudioWorkGuard";
import {supportedDeliveries,deliveryLabel,type Delivery} from "@/lib/ek/audio-director";
import {useEffect,useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {ChapterNarration} from "./ChapterNarration";
import {WorldAudioLibrary,SaveWorldAudio} from "@/components/ek/WorldAudioLibrary";
import {BackgroundNarration} from "./BackgroundNarration";
import {SceneNarration} from "./SceneNarration";
import {SparkButton} from "@/components/ek/SparkButton";
import {listCharacterSpeechModels} from "@/lib/ek/ai/character-voice.functions";
import {narratePassage} from "@/lib/ek/ai/narration.functions";
import {DEFAULT_VOICE,STATIC_VOICE_CATALOG,readVoiceProfile,voiceLabel,type VoiceModel,type VoiceProfile} from "@/lib/ek/character-voice";
import {MAX_NARRATION_CHARS,narrationSegments} from "@/lib/ek/narration";
import type {LoreEntry} from "@/lib/ek/api";
export function NarrationStudio({projectId,chapterId,lore,selection,openRequest,beforeGenerate}:{projectId:string;chapterId:string;lore:LoreEntry[];selection:()=>string;openRequest:number;beforeGenerate:()=>Promise<boolean>}){
 const [delivery,setDelivery]=useState<Delivery>("saved");
 const [open,setOpen]=useState(false),[text,setText]=useState(""),[speaker,setSpeaker]=useState("narrator"),[profile,setProfile]=useState<VoiceProfile>(DEFAULT_VOICE),[index,setIndex]=useState(0),[clips,setClips]=useState<Record<number,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useAudioWorkStatus(!!text.trim()||Object.keys(clips).length>0||speaker!=="narrator"||JSON.stringify(profile)!==JSON.stringify(DEFAULT_VOICE)||delivery!=="saved",busy);
 const container=useRef<HTMLElement>(null),lastRequest=useRef(0),active=useRef(true),running=useRef(false),urls=useRef<Record<number,string>>({});
 const list=useServerFn(listCharacterSpeechModels),generate=useServerFn(narratePassage),qc=useQueryClient();
 const catalogue=useQuery({queryKey:["character-speech-catalog"],queryFn:()=>list(),enabled:open,staleTime:300000,retry:false});
 const items=catalogue.data?.items??STATIC_VOICE_CATALOG;
 const speakers=lore.filter(e=>e.project_id===projectId&&["character","ruler"].includes(e.type)).flatMap(e=>{const voice=readVoiceProfile(e.properties);return voice?[{id:e.id,name:e.name,voice}]:[];});
 const selected=speaker==="narrator"?profile:speakers.find(e=>e.id===speaker)?.voice;
 const available=!!selected&&!!items.find(i=>i.id===selected.model)?.voices.includes(selected.voice);
 function reset(){Object.values(urls.current).forEach(v=>URL.revokeObjectURL(v));urls.current={};setClips({});setIndex(0);setError("");}
 function capture(){const value=selection().trim();if(!value){setError("Highlight manuscript text first, or paste text below.");return;}if(value.length>MAX_NARRATION_CHARS){setError("Select up to 2,000 characters at a time.");return;}reset();setText(value);}
 useEffect(()=>{active.current=true;return()=>{active.current=false;Object.values(urls.current).forEach(v=>URL.revokeObjectURL(v));urls.current={};};},[]);
 useEffect(()=>{if(!openRequest||openRequest===lastRequest.current)return;lastRequest.current=openRequest;setOpen(true);if(!running.current)capture();container.current?.scrollIntoView({block:"start"});},[openRequest]);
 let parts:string[]=[],validation="";
 if(text.trim()&&selected){try{parts=narrationSegments(text,selected);}catch(e){validation=(e as Error).message;}}
 async function play(){
  if(running.current||!selected||!available||!parts[index]||urls.current[index])return;
  running.current=true;setBusy(true);setError("");
  try{
   if(!await beforeGenerate())throw new Error("Save the chapter before generating narration.");
   const result=await generate({data:{projectId,chapterId,text:parts[index]!,delivery,speaker:speaker==="narrator"?{kind:"narrator",profile}:{kind:"character",entryId:speaker}}});
   if(!active.current)return;
   if(!result.ok){setError(result.error);return;}
   const bytes=Uint8Array.from(atob(result.audio),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:result.mime}));
   urls.current={...urls.current,[index]:url};setClips(urls.current);
  }catch(e){if(active.current)setError(e instanceof Error?e.message:"Narration failed.");}
  finally{running.current=false;if(active.current)setBusy(false);void qc.invalidateQueries({queryKey:["coins","wallet"]});void qc.invalidateQueries({queryKey:["wallet"]});}
 }
 return <section ref={container} className="my-3 min-w-0 rounded-lg border p-3 scroll-mt-4" aria-label="Narration Studio">
 <Button type="button" variant="ghost" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?"Hide Narration Studio":"Open Narration Studio"}</Button>
 {open&&<div className="space-y-3 pt-2">
 <p className="text-xs text-muted-foreground">Audition manuscript passages without changing the chapter. Pick a narrator or a character's saved Voice Forge profile. Each new segment uses the displayed Spark charge; replay is free during this session.</p>
 <Button type="button" variant="outline" disabled={busy} onClick={capture}>Use highlighted text</Button>
 <Textarea aria-label="Narration passage" rows={5} value={text} maxLength={MAX_NARRATION_CHARS} disabled={busy} onChange={e=>{reset();setText(e.target.value);}} placeholder="Highlight text in your manuscript or paste a passage here."/>
 <label className="block text-xs">Speaker<select className="min-h-10 w-full rounded border bg-background p-2" value={speaker} disabled={busy} onChange={e=>{reset();setDelivery("saved");setSpeaker(e.target.value);}}><option value="narrator">Narrator (choose a voice)</option>{speakers.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
 {speaker==="narrator"?<div className="grid gap-2 sm:grid-cols-2">
 <label className="block text-xs">Speech model<select className="min-h-10 w-full rounded border bg-background p-2" value={profile.model} disabled={busy} onChange={e=>{const model=e.target.value as VoiceModel,voice=items.find(i=>i.id===model)?.voices[0];if(voice){reset();setDelivery("saved");setProfile({...DEFAULT_VOICE,model,voice});}}}>{items.map(i=><option key={i.id} value={i.id}>{i.label}</option>)}</select></label>
 <label className="block text-xs">Narrator voice<select className="min-h-10 w-full rounded border bg-background p-2" value={profile.voice} disabled={busy} onChange={e=>{reset();setDelivery("saved");setProfile({...profile,voice:e.target.value});}}>{(items.find(i=>i.id===profile.model)?.voices??[]).map(v=><option key={v} value={v}>{voiceLabel(v)}</option>)}</select></label>
 </div>:<p className="text-xs text-muted-foreground">{selected?voiceLabel(selected.voice)+" · "+selected.model:"Saved voice unavailable"}</p>}
 {selected&&supportedDeliveries(selected).length>1&&<label className="block text-xs">Passage delivery<select className="min-h-10 w-full rounded border bg-background p-2" disabled={busy} value={delivery} onChange={e=>{if(Object.keys(urls.current).length&&!window.confirm("Clear temporary passage clips to change delivery?"))return;reset();setDelivery(e.target.value as Delivery);}}>{supportedDeliveries(selected).map(d=><option key={d} value={d}>{deliveryLabel(d)}</option>)}</select><span className="text-muted-foreground">Applies to immediate passage auditions; queued chapter narration uses its selected saved voice.</span></label>}
 {validation&&<p role="alert" className="text-xs text-destructive">{validation}</p>}
 {!available&&<p className="text-xs text-muted-foreground">The selected voice is not currently available.</p>}
 {!!parts.length&&<div className="space-y-2 rounded border p-2">
 <label className="block text-xs">Audio segment<select className="min-h-10 w-full rounded border bg-background p-2" value={index} disabled={busy} onChange={e=>setIndex(Number(e.target.value))}>{parts.map((_,i)=><option key={i} value={i}>Part {i+1} of {parts.length}{clips[i]?" · Generated":""}</option>)}</select></label>
 <p className="text-sm whitespace-pre-wrap break-words">{parts[index]}</p>
 {clips[index]?<><audio controls src={clips[index]} className="w-full" aria-label="Narrated passage"/><a href={clips[index]} download={"narration-part-"+(index+1)+".mp3"} className="text-xs text-primary underline">Download MP3</a><SaveWorldAudio key={clips[index]} projectId={projectId} url={clips[index]!} label="Narrated passage" role="dialogue"/></>:<SparkButton type="button" actions={["write"]} disabled={busy||!available} onClick={play}>{busy?"Generating narration…":"Generate this segment"}</SparkButton>}
 </div>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 <ChapterNarration projectId={projectId} chapterId={chapterId} speaker={speaker==="narrator"?{kind:"narrator",profile}:{kind:"character",entryId:speaker}} available={available&&!busy} beforeGenerate={beforeGenerate}/>
 <WorldAudioLibrary projectId={projectId}/>
 <BackgroundNarration key={projectId+":"+chapterId} projectId={projectId} chapterId={chapterId} text={parts[index]??""} speaker={speaker} profile={profile} available={available&&!busy} beforeGenerate={beforeGenerate}/>
 <SceneNarration projectId={projectId} chapterId={chapterId} text={text} narrator={profile} speakers={speakers} catalog={items} beforeGenerate={beforeGenerate}/>
 <p className="text-xs text-muted-foreground">AI-generated speech. Save or download recordings you want to retain. Temporary background results expire after seven days; the private library is available when enabled.</p>
 </div>}
 </section>;
}
