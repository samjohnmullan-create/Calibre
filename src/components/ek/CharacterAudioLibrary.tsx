import {useEffect,useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {AUDIO_BUCKET,MAX_AUDIO_BYTES,audioFolder,audioName,audioPath,isAudioName,audioTitle} from "@/lib/ek/character-audio";
const listKey=["character-audio-library"];
async function myFolder(projectId:string,entryId:string){
 const {data,error}=await supabase.auth.getUser();
 if(error||!data.user)throw new Error("Sign in to save audio.");
 return audioFolder(data.user.id,projectId,entryId);
}
export function SaveCharacterAudio({projectId,entryId,url,label}:{projectId:string;entryId:string;url:string;label:string}){
 const [title,setTitle]=useState(label),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const qc=useQueryClient(),running=useRef(false),saved=useRef(false);
 async function save(){
  if(running.current||saved.current)return;
  running.current=true;setBusy(true);setNotice("");
  try{
   const folder=await myFolder(projectId,entryId);
   if(!url.startsWith("blob:"))throw new Error("Only generated local samples can be saved.");
   const blob=await (await fetch(url)).blob();
   if(blob.size<4||blob.size>MAX_AUDIO_BYTES||blob.type!=="audio/mpeg")throw new Error("Invalid MP3 sample.");
   const path=audioPath(folder,audioName(title,crypto.randomUUID()));
   const {error}=await supabase.storage.from(AUDIO_BUCKET).upload(path,blob,{contentType:"audio/mpeg",upsert:false});
   if(error)throw new Error("Audio storage unavailable or access denied. Download the MP3 instead.");
   saved.current=true;setNotice("Saved to your private audio library.");void qc.invalidateQueries({queryKey:listKey});
  }catch(e){setNotice(e instanceof Error?e.message:"Could not save recording.");}
  finally{running.current=false;setBusy(false);}
 }
 return <div className="space-y-1 min-w-0"><label className="block text-xs">Recording title<Input value={title} maxLength={80} onChange={e=>setTitle(e.target.value)} disabled={busy||saved.current}/></label><Button type="button" size="sm" variant="outline" disabled={busy||saved.current} onClick={save}>{busy?"Saving…":saved.current?"Saved":"Save to private library"}</Button>{notice&&<p role="status" className="text-xs break-words">{notice}</p>}</div>;
}
export function CharacterAudioLibrary({projectId,entryId}:{projectId:string;entryId:string}){
 const [open,setOpen]=useState(false),[playing,setPlaying]=useState<{name:string;url:string}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const qc=useQueryClient(),url=useRef<string|null>(null),running=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(url.current)URL.revokeObjectURL(url.current);};},[]);
 const q=useQuery({queryKey:[...listKey,projectId,entryId],enabled:open,staleTime:0,retry:false,gcTime:0,queryFn:async()=>{
  const folder=await myFolder(projectId,entryId);
  const {data,error}=await supabase.storage.from(AUDIO_BUCKET).list(folder,{limit:100,sortBy:{column:"created_at",order:"desc"}});
  if(error)throw new Error("Private audio storage unavailable or access denied.");
  return (data??[]).filter(x=>isAudioName(x.name)).map(x=>({name:x.name,created:x.created_at}));
 }});
 async function action(name:string,remove=false){
  if(running.current)return;
  if(remove&&!window.confirm("Permanently delete this recording?"))return;
  running.current=true;setBusy(true);setError("");
  try{
   const path=audioPath(await myFolder(projectId,entryId),name),bucket=supabase.storage.from(AUDIO_BUCKET);
   if(remove){
    const {error}=await bucket.remove([path]);if(error)throw error;
    if(playing?.name===name){if(url.current)URL.revokeObjectURL(url.current);url.current=null;setPlaying(null);}
    await qc.invalidateQueries({queryKey:[...listKey,projectId,entryId]});return;
   }
   const {data,error}=await bucket.download(path);
   if(error||!data||data.size>MAX_AUDIO_BYTES)throw new Error("Unable to read recording.");
   if(!mounted.current)return;
   if(url.current)URL.revokeObjectURL(url.current);
   const next=URL.createObjectURL(new Blob([data],{type:"audio/mpeg"}));url.current=next;setPlaying({name,url:next});
  }catch{if(mounted.current)setError("Recording unavailable or access denied.");}
  finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 return <div className="space-y-2 border-t pt-3 min-w-0"><Button type="button" variant="outline" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?"Hide private audio library":"Open private audio library"}</Button>{open&&<>
 <p className="text-xs text-muted-foreground">Your saved recordings for this character. Playback uses authenticated downloads and no Spark coins. Audio is not shared with other world members.</p>
 {q.isPending?<p className="text-xs">Loading recordings…</p>:q.isError?<p role="alert" className="text-xs text-destructive">Private audio storage is unavailable. You can still download generated MP3 files.</p>:q.data?.length?<div className="space-y-2">{q.data.map(file=><div key={file.name} className="rounded border p-2 space-y-1"><p className="text-sm break-words capitalize">{audioTitle(file.name)}</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>action(file.name)}>Load audio</Button><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={()=>action(file.name,true)}>Delete</Button></div>{playing?.name===file.name&&<><audio controls src={playing.url} className="w-full" aria-label="Saved character recording"/><a href={playing.url} download={file.name} className="text-xs text-primary underline">Download MP3</a></>}</div>)}</div>:<p className="text-xs text-muted-foreground">No saved recordings.</p>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </>}</div>;
}
