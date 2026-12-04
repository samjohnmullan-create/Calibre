import {useAudioWorkStatus} from "@/components/ek/AudioWorkGuard";
import {QueueLoreAudio} from "./QueueLoreAudio";
import {useServerFn} from "@tanstack/react-start";
import {SparkButton} from "@/components/ek/SparkButton";
import {draftLoreLyrics} from "@/lib/ek/ai/songwriting.functions";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {buildSongPrompt,readSongPlan,writeSongPlan,MUSIC_PURPOSES,type MusicBrief,type MusicInstrument,type SongPlan} from "@/lib/ek/music-forge";
import type {Property} from "@/lib/ek/api";
export function SongwritingStudio({projectId,entryId,brief,name,summary,instruments,properties,readOnly,onChange}:{projectId:string;entryId:string;brief:MusicBrief;name:string;summary?:string|null;instruments:MusicInstrument[];properties:Property[];readOnly:boolean;onChange:(p:Property[])=>void}){
 const [open,setOpen]=useState(false),[plan,setPlan]=useState< SongPlan>(()=>readSongPlan(properties)),[draft,setDraft]=useState(""),[notice,setNotice]=useState(""),[direction,setDirection]=useState(""),[lyricsDraft,setLyricsDraft]=useState(""),[lyricsBusy,setLyricsBusy]=useState(false);
 useAudioWorkStatus(JSON.stringify(plan)!==JSON.stringify(readSongPlan(properties))||!!draft||!!lyricsDraft||!!direction.trim(),lyricsBusy);
 const generateLyrics=useServerFn(draftLoreLyrics);
 async function suggestLyrics(){if(readOnly||lyricsBusy)return;setLyricsBusy(true);setNotice("");setLyricsDraft("");try{const r=await generateLyrics({data:{projectId,entryId,plan,brief,direction}});if(!r.ok){setNotice(r.error);return;}setLyricsDraft(r.lyrics);}catch{setNotice("Lyrics generation unavailable.");}finally{setLyricsBusy(false);}}
 function patch(p:Partial<SongPlan>){setPlan(old=>({...old,...p}));setDraft("");setNotice("");}
 return <section className="space-y-2 border-t pt-3 min-w-0">
 <Button type="button" variant="outline" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?"Hide songwriting studio":"Open songwriting studio"}</Button>
 {open&&<div className="space-y-3">
 <p className="text-xs text-muted-foreground">Prepare a full-length composition for this lore entry using Lyria Pro. Song planning is free. Full-song generation is experimental. Lyria Pro uses a fixed 12-coin charge, independent of Spark mode. Only MP3 results are supported; failed generations are eligible for refund. No automatic paid retry.</p>
 <label className="block text-xs">Purpose<select className="min-h-10 w-full rounded border bg-background p-2" disabled={readOnly} value={plan.purpose} onChange={e=>patch({purpose:e.target.value as SongPlan["purpose"]})}>{MUSIC_PURPOSES.map(p=><option key={p} value={p}>{p.replace(/-/g," ")}</option>)}</select></label>
 <label className="block text-xs">Composition<select className="min-h-10 w-full rounded border bg-background p-2" disabled={readOnly} value={plan.vocal} onChange={e=>patch({vocal:e.target.value as SongPlan["vocal"]})}><option value="instrumental">Instrumental</option><option value="vocals">Song with vocals</option></select></label>
 {plan.vocal==="vocals"&&<><label className="block text-xs">Language<Input value={plan.language} maxLength={60} readOnly={readOnly} onChange={e=>patch({language:e.target.value})} placeholder="Common tongue, Elvish…"/></label><label className="block text-xs">Vocal direction<Input value={plan.voiceDirection} maxLength={120} readOnly={readOnly} onChange={e=>patch({voiceDirection:e.target.value})} placeholder="Rough tavern chorus, solemn choir…"/></label><label className="block text-xs">Original lyrics<Textarea value={plan.lyrics} maxLength={1800} rows={7} readOnly={readOnly} onChange={e=>patch({lyrics:e.target.value})} placeholder="Write your own verses and chorus. Leave blank to request original model-generated vocals."/></label>{!readOnly&&<div className="space-y-2 rounded border p-2"><label className="block text-xs">Lyric direction<Textarea value={direction} maxLength={500} rows={3} disabled={lyricsBusy} onChange={e=>setDirection(e.target.value)} placeholder="A soldiers’ lament, a tavern song about a lost king…"/></label><SparkButton type="button" actions={["write"]} disabled={lyricsBusy} onClick={suggestLyrics}>{lyricsBusy?"Writing lyrics…":"Draft lore-aware lyrics"}</SparkButton>{lyricsDraft&&<><label className="block text-xs">Review Spark’s draft<Textarea value={lyricsDraft} maxLength={1800} rows={7} onChange={e=>setLyricsDraft(e.target.value)}/></label><Button type="button" variant="outline" onClick={()=>{patch({lyrics:lyricsDraft});setLyricsDraft("");}}>Use reviewed lyrics</Button><Button type="button" variant="ghost" onClick={()=>setLyricsDraft("")}>Discard draft</Button></>}</div>}</>}
 <label className="block text-xs">Song structure<Textarea rows={3} maxLength={180} value={plan.structure} readOnly={readOnly} onChange={e=>patch({structure:e.target.value})}/></label>
 {!readOnly&&<div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={()=>{onChange(writeSongPlan(properties,plan));setNotice("Song plan saved.");}}>Save song plan</Button><Button type="button" variant="outline" onClick={()=>{setDraft(buildSongPrompt(brief,plan,{name,summary},instruments));setNotice("");}}>Build composition prompt</Button></div>}
 {draft&&<><label className="block text-xs">Reviewed composition prompt<Textarea rows={8} value={draft} readOnly={readOnly} maxLength={6000} onChange={e=>setDraft(e.target.value)}/></label><Button type="button" variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(draft);setNotice("Prompt copied.");}catch{setNotice("Clipboard unavailable. Select the prompt text to copy.");}}}>Copy prompt</Button>{!readOnly&&<QueueLoreAudio projectId={projectId} entryId={entryId} request={{kind:"music-pro",prompt:draft}} disabled={!draft.trim()||draft.length>6000}/>}</>}
 {notice&&<p role="status" className="text-xs">{notice}</p>}</div>}
 </section>;
}
