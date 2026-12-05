import {useAudioWorkStatus,useAudioLeave} from "@/components/ek/AudioWorkGuard";
import {useEffect,useRef,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {Link} from "@tanstack/react-router";
import {supabase} from "@/integrations/supabase/client";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {WorldAudioLibrary} from "./WorldAudioLibrary";
import {SceneAudioMixer} from "./write/SceneAudioMixer";
import {audiobookPackage,BOOK_MAX_BYTES,BOOK_MAX_FILES} from "@/lib/ek/audiobook-assembly";
import {parseBookAudioPlan,reviewBookAudioOrder} from "@/lib/ek/audio-package-plan";
import {WORLD_AUDIO_BUCKET,worldAudioFolder,worldAudioPath,parseWorldAudioName} from "@/lib/ek/world-audio";
export function AudiobookStudio({projectId,initialBook}:{projectId:string;initialBook?:string}){
 const [book,setBook]=useState(initialBook??""),[files,setFiles]=useState<Record<string,File>>({}),[start,setStart]=useState(1),[end,setEnd]=useState(40),[mixId,setMixId]=useState(""),[mixSource,setMixSource]=useState<string|undefined>(),[busy,setBusy]=useState(false),[error,setError]=useState(""),[progress,setProgress]=useState("");
 useAudioWorkStatus(Object.keys(files).length>0||!!mixSource,busy);const allowLeave=useAudioLeave();
 const active=useRef(true),lock=useRef(false),sourceRef=useRef<string|undefined>(undefined);
 useEffect(()=>{active.current=true;return()=>{active.current=false;if(sourceRef.current)URL.revokeObjectURL(sourceRef.current);};},[]);
 const books=useQuery({queryKey:["audio-books",projectId],queryFn:async()=>{const r=await supabase.from("manuscripts").select("id,title").eq("project_id",projectId).order("sort_order");if(r.error)throw r.error;return r.data;}});
 const chapters=useQuery({queryKey:["audio-chapters",projectId,book],enabled:!!book,queryFn:async()=>{const r=await supabase.from("chapters").select("id,title").eq("project_id",projectId).eq("manuscript_id",book).order("sort_order").order("id");if(r.error)throw r.error;return r.data;}});
 const rows=(chapters.data??[]).slice(Math.max(0,start-1),Math.min(end,start+BOOK_MAX_FILES-1)),count=rows.filter(c=>files[c.id]).length,bytes=rows.reduce((n,c)=>n+(files[c.id]?.size??0),0);
 function clearMix(){if(sourceRef.current)URL.revokeObjectURL(sourceRef.current);sourceRef.current=undefined;setMixSource(undefined);setMixId("");}
 function attach(id:string,file:File){if(lock.current)return;if(file.size<4||file.size>32*1024*1024||!(/\.(mp3|wav)$/i.test(file.name))){setError("Choose an MP3 or WAV file up to 32 MB.");return;}if(id===mixId)clearMix();setFiles(old=>({...old,[id]:file}));setError("");}
 function openMix(id:string){const file=files[id];if(!file)return;clearMix();const u=URL.createObjectURL(file);sourceRef.current=u;setMixSource(u);setMixId(id);}
 async function importReviewedPlan(file:File){
  if(lock.current)return;
  if(Object.keys(files).length&&!window.confirm("Replace the attached chapter recordings with the reviewed audiobook plan? Your original library files will remain."))return;
  lock.current=true;setBusy(true);setError("");setProgress("");
  try{
   if(file.size>40000)throw Error("Audiobook plan is too large.");
   const plan=parseBookAudioPlan(await file.text(),projectId);
   const auth=await supabase.auth.getUser(),owner=auth.data.user?.id;
   if(auth.error||!owner)throw Error("Sign in to your private audio library.");
   const bookRow=await supabase.from("manuscripts").select("id,title").eq("project_id",projectId).eq("id",plan.bookId).maybeSingle();
   if(bookRow.error||bookRow.data?.title!==plan.title)throw Error("The reviewed manuscript is unavailable or its title changed.");
   const result=await supabase.from("chapters").select("id,title,updated_at").eq("project_id",projectId).eq("manuscript_id",plan.bookId).order("sort_order").order("id").limit(501);
   if(result.error||!result.data||result.data.length>500)throw Error("Could not verify the reviewed chapter order.");
   const range=reviewBookAudioOrder(plan,result.data),folder=worldAudioFolder(owner,projectId),bucket=supabase.storage.from(WORLD_AUDIO_BUCKET);
   const listing=await bucket.list(folder,{limit:100});
   if(listing.error||!listing.data||listing.data.length===100)throw Error("Private recordings could not be checked.");
   const attached:Record<string,File>={};
   for(const [i,c] of plan.chapters.entries()){
    if(!active.current)return;
    const meta=parseWorldAudioName(c.filename),listed=listing.data.find(f=>f.name===c.filename);
    if(!meta||!listed||Number(listed.metadata?.size)!==c.size)throw Error("A reviewed chapter recording is unavailable or changed.");
    const r=await bucket.download(worldAudioPath(folder,c.filename));
    if(r.error||!r.data||r.data.size!==c.size)throw Error("A reviewed chapter recording is unavailable or changed.");
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await r.data.arrayBuffer()))).map(v=>v.toString(16).padStart(2,"0")).join("");
    if(digest!==c.sha256)throw Error("A reviewed recording changed. Prepare a fresh plan.");
    attached[c.id]=new File([r.data],c.filename,{type:meta.mime});
    if(active.current)setProgress("Verifying "+(i+1)+" / "+plan.chapters.length);
   }
   if(!active.current)return;
   const verified=await supabase.from("chapters").select("id,title,updated_at").eq("project_id",projectId).eq("manuscript_id",plan.bookId).order("sort_order").order("id").limit(501);
   if(verified.error||!verified.data||verified.data.length>500)throw Error("Could not recheck the manuscript.");
   const latestRange=reviewBookAudioOrder(plan,verified.data);
   if(latestRange.start!==range.start||latestRange.end!==range.end)throw Error("Chapter order changed during import.");
   if(!active.current)return;
   clearMix();setBook(plan.bookId);setStart(range.start);setEnd(range.end);setFiles(attached);
   setProgress("Reviewed recordings attached. Inspect the selection before exporting your ZIP.");
  }catch(e){if(active.current){setError(e instanceof Error?e.message:"Could not import audiobook plan.");setProgress("");}}
  finally{lock.current=false;if(active.current)setBusy(false);}
 }
 async function download(){if(lock.current||!rows.length||count!==rows.length||bytes>BOOK_MAX_BYTES)return;lock.current=true;setBusy(true);setError("");setProgress("");try{const recordings=[];for(const [i,c] of rows.entries()){if(!active.current)return;const f=files[c.id]!;recordings.push({chapterId:c.id,name:f.name,bytes:new Uint8Array(await f.arrayBuffer())});setProgress("Preparing "+(i+1)+" / "+rows.length);}const title=books.data?.find(b=>b.id===book)?.title??"Audiobook";const chunks=audiobookPackage(title,rows,recordings);if(!active.current)return;const url=URL.createObjectURL(new Blob(chunks.map(c=>c.buffer.slice(c.byteOffset,c.byteOffset+c.byteLength) as ArrayBuffer),{type:"application/zip"}));const a=document.createElement("a");a.href=url;a.download=(title.replace(/[^a-zA-Z0-9]+/g,"-").slice(0,60)||"audiobook")+"-chapters.zip";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);setProgress("Chapter package prepared.");}catch(e){if(active.current)setError(e instanceof Error?e.message:"Could not package recordings.");}finally{lock.current=false;if(active.current)setBusy(false);}}
 return <section className="rounded-xl border bg-card p-3 sm:p-4 space-y-3 min-w-0"><h2 className="font-display text-2xl">Audiobook Studio</h2><p className="text-sm text-muted-foreground">Assemble completed chapter recordings in manuscript order. Generate narration first in Narration Studio, then attach downloaded or privately saved MP3/WAV recordings. No additional AI charge for assembly.</p>
 <label className="block rounded border p-2 text-xs">Import a reviewed audiobook plan (JSON)<input type="file" className="mt-1 block w-full" accept=".json,application/json" aria-label="Import reviewed audiobook plan" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void importReviewedPlan(f);}}/><span className="mt-1 block text-muted-foreground">Attach the exact saved recordings from a reviewed plan. Chapter order and audio bytes are checked before any attachments change.</span></label>
 <label className="block text-xs">Book<select className="min-h-11 w-full rounded border bg-background p-2" value={book} disabled={busy} onChange={e=>{if(Object.keys(files).length&&!window.confirm("Change book and clear attached recordings?"))return;clearMix();setBook(e.target.value);setFiles({});setStart(1);setEnd(40);}}><option value="">Choose a book</option>{(books.data??[]).map(b=><option key={b.id} value={b.id}>{b.title}</option>)}</select></label>
 {books.isError||chapters.isError?<p role="alert" className="text-sm text-destructive">Unable to load manuscripts.</p>:null}
 {book&&<><div className="grid grid-cols-2 gap-2"><label className="block text-xs">From chapter<Input type="number" min={1} max={Math.max(1,chapters.data?.length??1)} value={start} disabled={busy} onChange={e=>{setStart(Math.max(1,Math.floor(Number(e.target.value)||1)));clearMix();}}/></label><label className="block text-xs">To chapter<Input type="number" min={start} value={end} disabled={busy} onChange={e=>{setEnd(Math.max(start,Math.floor(Number(e.target.value)||start)));clearMix();}}/></label></div><p className="text-xs text-muted-foreground">{count} / {rows.length} recordings attached · {(bytes/1024/1024).toFixed(1)} MB · up to 40 chapters / 128 MB per package.</p>
 {rows.map((c,i)=><details key={c.id} className="rounded border p-2"><summary className="cursor-pointer text-sm font-medium break-words">{start+i}. {c.title}{files[c.id]?" · Ready":""}</summary><div className="mt-2 space-y-2"><Button asChild size="sm" variant="outline"><Link to="/p/$projectId/lore" params={{projectId}} search={{studio:"audio",book,chapter:c.id}} onClick={e=>{if(!allowLeave())e.preventDefault();}}>Open chapter narration</Link></Button><input aria-label={"Attach recording for "+c.title} className="block w-full text-xs" type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)attach(c.id,f);}}/><WorldAudioLibrary projectId={projectId} onSelect={f=>attach(c.id,f)}/>{files[c.id]&&<><p className="text-xs break-all">{files[c.id]!.name}</p><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>openMix(c.id)}>Add chapter soundtrack</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>{if(mixId===c.id)clearMix();setFiles(old=>{const next={...old};delete next[c.id];return next;});}}>Remove recording</Button></>}</div></details>)}
 {mixSource&&mixId&&<section className="space-y-2 rounded border p-3"><h3 className="text-sm font-medium">Chapter soundtrack · {rows.find(c=>c.id===mixId)?.title}</h3><p className="text-xs text-muted-foreground">For recordings up to ten minutes. The original file is retained until you choose Use mix as chapter recording.</p><SceneAudioMixer key={mixSource} source={mixSource} projectId={projectId} onRendered={file=>{attach(mixId,file);clearMix();}}/><Button variant="ghost" size="sm" onClick={clearMix}>Close soundtrack editor</Button></section>}
 <Button disabled={busy||!rows.length||count!==rows.length||bytes>BOOK_MAX_BYTES} onClick={()=>void download()}>{busy?"Preparing audiobook…":"Export ordered audiobook ZIP"}</Button><p className="text-xs text-muted-foreground">Exports numbered MP3/WAV chapter files, a chapter manifest and an M3U playlist. Not a single M4B file. Attachments stay on this device until you export; no upload or automatic narration.</p></>}
 {progress&&<p role="status" className="text-xs">{progress}</p>}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </section>;
}
