import {useEffect,useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {supabase} from "@/integrations/supabase/client";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {worldAudioAvailability} from "@/lib/ek/ai/world-audio.functions";
import {WORLD_AUDIO_BUCKET,WORLD_AUDIO_LIMIT,AUDIO_ROLES,worldAudioFolder,worldAudioName,worldAudioPath,parseWorldAudioName,findWorldAudio,type AudioRole} from "@/lib/ek/world-audio";
function useWorldAudioEnabled(){
 const check=useServerFn(worldAudioAvailability);
 return useQuery({queryKey:["world-audio-enabled"],queryFn:()=>check(),staleTime:60000,retry:false}).data?.enabled===true;
}
async function account(){
 const {data,error}=await supabase.auth.getUser();if(error||!data.user)throw new Error("Sign in to use your private audio library.");return data.user.id;
}
export function SaveWorldAudio({projectId,url,label,role}:{projectId:string;url:string;label:string;role:AudioRole}){
 const enabled=useWorldAudioEnabled(),qc=useQueryClient();
 const [title,setTitle]=useState(label),[busy,setBusy]=useState(false),[saved,setSaved]=useState(false),[notice,setNotice]=useState("");
 const running=useRef(false);
 async function save(){
  if(!enabled||running.current||saved)return;
  running.current=true;setBusy(true);setNotice("");
  try{
   if(!url.startsWith("blob:"))throw new Error("Only a local recording can be saved.");
   const user=await account(),folder=worldAudioFolder(user,projectId),r=await fetch(url);if(!r.ok)throw new Error("Recording unavailable.");
   const blob=await r.blob();if(blob.size<4||blob.size>WORLD_AUDIO_LIMIT)throw new Error("Recording exceeds the 32 MB library limit.");
   const name=worldAudioName(role,title,crypto.randomUUID(),blob.type);
   if(await account()!==user)throw new Error("Account changed.");
   const {error}=await supabase.storage.from(WORLD_AUDIO_BUCKET).upload(worldAudioPath(folder,name),blob,{contentType:blob.type,upsert:false});
   if(error)throw new Error("Private audio storage unavailable or quota reached. Download the file instead.");
   setSaved(true);setNotice("Saved to your private world audio library.");void qc.invalidateQueries({queryKey:["world-audio-list",projectId]});
  }catch(e){setNotice(e instanceof Error?e.message:"Could not save audio.");}
  finally{running.current=false;setBusy(false);}
 }
 if(!enabled)return null;
 return <div className="space-y-1 min-w-0"><label className="block text-xs">Recording title<Input value={title} maxLength={80} onChange={e=>setTitle(e.target.value)} disabled={busy||saved}/></label><Button type="button" size="sm" variant="outline" disabled={busy||saved} onClick={save}>{saved?"Saved":busy?"Saving…":"Save to world audio library"}</Button>{notice&&<p role="status" className="text-xs break-words">{notice}</p>}</div>;
}
export function WorldAudioLibrary({projectId,onSelect,role,maxBytes=WORLD_AUDIO_LIMIT}:{projectId:string;onSelect?:(file:File)=>void;role?:AudioRole;maxBytes?:number}){
 const enabled=useWorldAudioEnabled(),qc=useQueryClient();
 const [open,setOpen]=useState(false),[user,setUser]=useState<string|null>(null),[filter,setFilter]=useState<AudioRole|"all">(role??"all"),[page,setPage]=useState(0),[query,setQuery]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[playing,setPlaying]=useState<{name:string;url:string}|null>(null);
 const url=useRef<string|null>(null),running=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(url.current)URL.revokeObjectURL(url.current);};},[]);
 const lastAccount=useRef<string|null>(null);
 useEffect(()=>{const {data}=supabase.auth.onAuthStateChange((_event,session)=>{const next=session?.user.id??null;if(next===lastAccount.current)return;lastAccount.current=next;setUser(next);setOpen(false);setPlaying(null);setQuery("");setPage(0);if(url.current)URL.revokeObjectURL(url.current);url.current=null;});return()=>data.subscription.unsubscribe();},[]);
 async function toggle(){
  if(open){setOpen(false);return;}
  try{setUser(await account());setPage(0);setOpen(true);setError("");}catch(e){setError((e as Error).message);}
 }
 const q=useQuery({queryKey:["world-audio-list",projectId,user],enabled:enabled&&open&&!!user,retry:false,gcTime:0,staleTime:0,queryFn:async()=>{
  const current=await account();if(current!==user)throw new Error("Account changed.");
  const {data,error}=await supabase.storage.from(WORLD_AUDIO_BUCKET).list(worldAudioFolder(current,projectId),{limit:100,sortBy:{column:"created_at",order:"desc"}});
  if(error)throw error;return data??[];
 }});
 async function action(name:string,mode:"play"|"select"|"delete"){
  if(running.current||!user)return;
  if(mode==="delete"&&!window.confirm("Permanently delete this recording from your library?"))return;
  running.current=true;setBusy(true);setError("");
  try{
   const current=await account();if(current!==user)throw new Error("Account changed.");
   const meta=parseWorldAudioName(name);if(!meta)throw new Error("Invalid recording.");
   const path=worldAudioPath(worldAudioFolder(current,projectId),name),bucket=supabase.storage.from(WORLD_AUDIO_BUCKET);
   if(mode==="delete"){const {error}=await bucket.remove([path]);if(error)throw error;if(playing?.name===name){if(url.current)URL.revokeObjectURL(url.current);url.current=null;setPlaying(null);}void qc.invalidateQueries({queryKey:["world-audio-list",projectId]});return;}
   const {data,error}=await bucket.download(path);
   if(error||!data||data.size>WORLD_AUDIO_LIMIT)throw new Error("Recording unavailable.");
   if(!mounted.current||await account()!==current)return;
   if(mode==="select"){if(data.size>maxBytes)throw new Error("This recording exceeds the mixer's import limit.");onSelect?.(new File([data],name,{type:meta.mime}));return;}
   if(url.current)URL.revokeObjectURL(url.current);url.current=URL.createObjectURL(new Blob([data],{type:meta.mime}));setPlaying({name,url:url.current});
  }catch(e){if(mounted.current)setError(e instanceof Error?e.message:"Audio unavailable.");}
  finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 if(!enabled)return null;
 const matched=findWorldAudio(q.data??[],filter,query),currentPage=Math.min(page,Math.max(0,Math.ceil(matched.length/20)-1)),files=matched.slice(currentPage*20,currentPage*20+20);
 return <div className="space-y-2 border-t pt-2 min-w-0"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={toggle} aria-expanded={open}>{open?"Hide library":onSelect?"Choose from audio library":"Open private world audio library"}</Button>
 {open&&<><p className="text-xs text-muted-foreground">Your account-owned recordings from this world, across all Forge tools. Save files explicitly; temporary Spark results expire. Each file is limited to 32 MB. The library has a 64-recording account cap and reserves room for a maximum-size upload within a 256 MiB storage budget. Search and filters cover the loaded library (up to 100 newest objects, above the standard 64-recording cap).</p><select aria-label="Filter audio library" className="min-h-10 w-full rounded border bg-background p-2" value={filter} onChange={e=>{setFilter(e.target.value as AudioRole|"all");setPage(0);}}><option value="all">All audio</option>{AUDIO_ROLES.map(r=><option key={r}>{r}</option>)}</select><Input aria-label="Search recordings" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}} placeholder="Search recording titles or categories"/>{!q.isPending&&!q.isError&&<p className="text-xs text-muted-foreground">{matched.length} matching recordings</p>}
 {q.isPending?<p className="text-xs">Loading…</p>:q.isError?<p role="alert" className="text-xs text-destructive">Private audio library unavailable.</p>:files.length?files.map(f=><div key={f.name} className="rounded border p-2 space-y-1"><p className="text-sm break-words">{f.title} · {f.role}</p><div className="flex flex-wrap gap-1">{onSelect&&<Button type="button" size="sm" disabled={busy} onClick={()=>action(f.name,"select")}>Use in mix</Button>}<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>action(f.name,"play")}>Listen</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>action(f.name,"delete")}>Delete</Button></div>{playing?.name===f.name&&<><audio controls src={playing.url} className="w-full"/><a className="text-xs text-primary underline" href={playing.url} download={f.name}>Download</a></>}</div>):<p className="text-xs text-muted-foreground">No matching recordings.</p>}
 <div className="flex gap-2"><Button type="button" size="sm" variant="outline" disabled={busy||currentPage===0} onClick={()=>setPage(currentPage-1)}>Previous</Button><Button type="button" size="sm" variant="outline" disabled={busy||(currentPage+1)*20>=matched.length} onClick={()=>setPage(currentPage+1)}>Next</Button></div></>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}</div>;
}
