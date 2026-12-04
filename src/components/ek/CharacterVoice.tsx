import {useAudioWorkStatus} from "@/components/ek/AudioWorkGuard";
import {SparkContextInspector} from "@/components/ek/SparkContextInspector";
import {useEffect,useRef,useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQueryClient,useQuery} from "@tanstack/react-query";
import type {Property} from "@/lib/ek/api";
import {SaveWorldAudio,WorldAudioLibrary} from "@/components/ek/WorldAudioLibrary";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {SparkButton} from "./SparkButton";
import {generateVoiceSample,listCharacterSpeechModels} from "@/lib/ek/ai/character-voice.functions";
import {DEFAULT_AUDITION,DEFAULT_VOICE,STATIC_VOICE_CATALOG,voiceLabel,speechText,parsePronunciationRules,readVoiceProfile,writeVoiceProfile,type VoiceProfile,type VoiceModel} from "@/lib/ek/character-voice";
export function CharacterVoice({projectId,entryId,properties,readOnly,onChange}:{projectId:string;entryId:string;properties:Property[];readOnly:boolean;onChange:(p:Property[])=>void}){
 const saved=readVoiceProfile(properties);
 const [profile,setProfile]=useState<VoiceProfile>(()=>saved??{...DEFAULT_VOICE}),[text,setText]=useState(DEFAULT_AUDITION),[sample,setSample]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const request=useServerFn(generateVoiceSample),list=useServerFn(listCharacterSpeechModels),qc=useQueryClient(),running=useRef(false);
 const catalog=useQuery({queryKey:["character-speech-catalog"],queryFn:()=>list(),staleTime:300000,retry:false});
 const items=catalog.data?.items??STATIC_VOICE_CATALOG;
 const voices=items.find(m=>m.id===profile.model)?.voices??[];
 const available=voices.includes(profile.voice);
 const previousUrl=useRef<string|null>(null),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(previousUrl.current)URL.revokeObjectURL(previousUrl.current);};},[]);
 function change(next:VoiceProfile){setProfile(next);setSample(null);if(previousUrl.current){URL.revokeObjectURL(previousUrl.current);previousUrl.current=null;}}
 async function audition(){
  if(readOnly||running.current||!text.trim())return;running.current=true;setBusy(true);setError("");
  try{
   const r=await request({data:{projectId,entryId,profile,text}});
   if(!mounted.current)return;
   if(!r.ok){setError(r.error);return;}
   const bytes=Uint8Array.from(atob(r.audio),c=>c.charCodeAt(0));
   if(previousUrl.current)URL.revokeObjectURL(previousUrl.current);
   const url=URL.createObjectURL(new Blob([bytes],{type:r.mime}));previousUrl.current=url;setSample(url);
  }catch{if(mounted.current)setError("Unable to generate the voice sample. Check the connection.");}
  finally{running.current=false;if(mounted.current)setBusy(false);void qc.invalidateQueries({queryKey:["coins","wallet"]});void qc.invalidateQueries({queryKey:["wallet"]});}
 }
 useAudioWorkStatus(JSON.stringify(profile)!==JSON.stringify(saved??DEFAULT_VOICE)||text!==DEFAULT_AUDITION||!!sample,busy);
 const locked=readOnly||busy;
 let spoken="",previewError="";
 try{spoken=speechText(text,profile.pronunciationRules);}catch(e){previewError=e instanceof Error?e.message:"Invalid audition text.";}
 let rulesError="";try{parsePronunciationRules(profile.pronunciationRules??"");}catch(e){rulesError=(e as Error).message;}
 return <div className="min-w-0 space-y-3">
 <p className="text-xs text-muted-foreground">Choose and audition a reusable synthetic voice for this character. Voice design notes are saved for later custom voice generation; the sampler uses provider presets and literal pronunciation substitutions. Emotional variants are selectable when the provider supports them.</p>
 <div className="grid gap-2 sm:grid-cols-2">
 <label className="block text-xs">Speech model<select className="w-full min-h-10 rounded border bg-background p-2" disabled={locked} value={profile.model} onChange={e=>{const model=e.target.value as VoiceModel;const first=items.find(m=>m.id===model)?.voices[0];if(first)change({...profile,model,voice:first});}}>{!items.some(m=>m.id===profile.model)&&<option value={profile.model}>{profile.model} (unavailable)</option>}{items.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
 <label className="block text-xs">Voice<select className="w-full min-h-10 rounded border bg-background p-2" disabled={locked} value={profile.voice} onChange={e=>change({...profile,voice:e.target.value})}>{!available&&<option value={profile.voice}>{profile.voice} (unavailable)</option>}{voices.map(v=><option key={v} value={v}>{voiceLabel(v)}</option>)}</select></label></div>
 <p className="text-xs text-muted-foreground">{catalog.isPending?"Loading additional speech models…":catalog.data?.live?items.length+" available speech models. Each audition is a separate paid request.":"Live catalog unavailable; showing built-in models."}</p>
 <label className="block text-xs">Voice description<Textarea rows={3} maxLength={1000} value={profile.description} readOnly={locked} onChange={e=>change({...profile,description:e.target.value})} placeholder="Deep, weathered, warm, youthful, resonant…"/></label>
 <label className="block text-xs">Accent & language notes<Input maxLength={160} readOnly={locked} value={profile.accent} onChange={e=>change({...profile,accent:e.target.value})}/></label>
 <label className="block text-xs">Pronunciation notes (reference only)<Textarea rows={2} maxLength={1000} readOnly={locked} value={profile.pronunciation} onChange={e=>change({...profile,pronunciation:e.target.value})} placeholder="Invented names, dialects and unusual sounds"/></label>
 <label className="block text-xs">Pronunciation dictionary<Textarea rows={4} maxLength={1000} readOnly={locked} value={profile.pronunciationRules??""} onChange={e=>change({...profile,pronunciationRules:e.target.value})} placeholder={"Aelthar = Ayl thar\nNyreth = Nye reth"}/></label>
 <p className="text-xs text-muted-foreground">One word = spoken spelling per line. Matches whole words without changing your original prose. This is a spelling approximation, not phoneme-level control.</p>
 {rulesError&&<p role="alert" className="text-xs text-destructive">{rulesError}</p>}
 {!readOnly&&<><Button type="button" variant="outline" disabled={busy||!!rulesError||!available} onClick={()=>{onChange(writeVoiceProfile(properties,profile));setError("");}}>Save voice profile</Button><p className="text-xs text-muted-foreground">{saved?"A voice profile is recorded.":"No voice profile saved yet."} Check the entry save status after changes.</p>
 <div className="space-y-2 border-t pt-3"><label className="block text-xs">Audition text<Textarea rows={3} maxLength={300} value={text} disabled={busy} onChange={e=>setText(e.target.value)}/></label>{spoken&&spoken!==text.trim()&&<div className="rounded border p-2 text-xs"><p className="font-medium">Speech text preview</p><p className="whitespace-pre-wrap break-words">{spoken}</p></div>}{previewError&&text.trim()&&<p role="alert" className="text-xs text-destructive">{previewError}</p>}<SparkContextInspector scope="provider" description="This audition uses the selected speech preset and pronunciation substitutions. Voice descriptions, accent notes and wider lore are not automatically used to synthesize the sample." rows={[{label:"Model",value:profile.model},{label:"Voice",value:voiceLabel(profile.voice)},{label:"Availability",value:available?"Available preset":"Unavailable preset"},{label:"Destination",value:"Download or private world audio library"}]}><p className="font-medium">Speech text</p><p className="whitespace-pre-wrap break-words">{previewError||spoken||"No audition text"}</p></SparkContextInspector><SparkButton type="button" actions={["write"]} disabled={busy||!text.trim()||!!previewError||!available} onClick={audition}>{busy?"Generating sample…":"Generate voice sample"}</SparkButton>{sample&&<div className="space-y-2"><audio controls src={sample} className="w-full" aria-label="AI-generated voice sample"/><a href={sample} download="character-voice-sample.mp3" className="text-xs text-primary underline">Save MP3 sample</a><SaveWorldAudio key={sample} projectId={projectId} url={sample} label="Voice audition" role="voice"/></div>}<p className="text-xs text-muted-foreground">AI-generated audio. Download samples or save to the private library when available. Each audition is a separate paid Spark request.</p></div></>}
 {!readOnly&&<WorldAudioLibrary projectId={projectId} role="voice"/>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </div>;
}
