import {TokenCircle} from "@/components/ek/TokenCircle";
import {useMemo,useState,useEffect} from "react";
import {useQuery} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {Link} from "@tanstack/react-router";
import {AudioLines,ChevronLeft,ChevronRight,Download,Film,ImageIcon,LayoutGrid,List,RefreshCw,Star} from "lucide-react";
import {supabase} from "@/integrations/supabase/client";
import {useSignedUrl,type LoreEntry} from "@/lib/ek/api";
import {deliverArtwork} from "@/lib/ek/artwork-download";
import {MEDIA_COLLECTIONS,filterProjectMedia,mergeMedia,type MediaAsset,type MediaCollection,type MediaKind,type MediaLink} from "@/lib/ek/project-media";
import {loadProjectArtwork,loadWorldMediaAudio,loadCharacterMediaAudio,loadQueuedMediaAudio} from "@/lib/ek/project-media-data";
import {backgroundAudioAvailable,listBackgroundAudio,getBackgroundAudioLink} from "@/lib/ek/ai/narration.functions";
import {worldAudioAvailability} from "@/lib/ek/ai/world-audio.functions";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {cn} from "@/lib/utils";

const PAGE_SIZE=24;
function AssetIcon({kind}:{kind:MediaKind}){const Icon=kind==="audio"?AudioLines:kind==="video"?Film:ImageIcon;return <Icon className="size-9 text-muted-foreground" aria-hidden/>;}
function SourceLink({projectId,link}:{projectId:string;link:MediaLink}){
 const cls="text-sm text-primary underline underline-offset-4 break-words";
 if(link.kind==="lore")return <Link className={cls} to="/p/$projectId/lore/$entryId" params={{projectId,entryId:link.id}}>{link.label}</Link>;
 if(link.kind==="map")return <Link className={cls} to="/p/$projectId/atlas/$mapId" params={{projectId,mapId:link.id}}>{link.label}</Link>;
 return <Link className={cls} to="/p/$projectId/write" params={{projectId}} search={{book:link.bookId,chapter:link.id}}>{link.label}</Link>;
}
function MediaDetail({projectId,asset}:{projectId:string;asset:MediaAsset}){
 const signJob=useServerFn(getBackgroundAudioLink);
 const image=useSignedUrl(asset.kind==="image"&&asset.source.kind==="file"?asset.source.path:null);
 const [error,setError]=useState(""),[busy,setBusy]=useState(false);
 const preview=useQuery({queryKey:["project-media-preview",projectId,asset.id],enabled:asset.kind!=="image",gcTime:0,staleTime:0,retry:false,queryFn:async()=>{
  const source=asset.source;
  if(source.kind==="job"){const result=await signJob({data:{projectId,id:source.id,...(source.entryId?{entryId:source.entryId}:{chapterId:source.chapterId!})}});if(!result.ok)throw new Error(result.error);return result.url;}
  const {data,error}=await supabase.storage.from(source.bucket).createSignedUrl(source.path,120);if(error||!data)throw new Error("Preview unavailable.");return data.signedUrl;
 }});
 async function download(){
  setBusy(true);setError("");
  try{
   let blob:Blob,filename:string;const source=asset.source;
   if(source.kind==="file"){const r=await supabase.storage.from(source.bucket).download(source.path);if(r.error||!r.data)throw new Error("File unavailable.");blob=r.data;filename=source.path.split("/").pop()??"media";}
   else{const r=await preview.refetch();if(r.error||!r.data)throw new Error("Recording unavailable.");const response=await fetch(r.data);if(!response.ok)throw new Error("Could not download recording.");blob=await response.blob();filename=(asset.title.replace(/[^a-z0-9_-]+/gi,"-").slice(0,100)||"recording")+".mp3";}
   await deliverArtwork(blob,filename);
  }catch(e){setError(e instanceof Error?e.message:"Download failed.");}finally{setBusy(false);}
 }
 return <div className="min-w-0 space-y-3">
  {asset.kind==="image"?(image.data?(asset.collections.includes("Tokens")?<div className="grid place-items-center"><TokenCircle diameter="large"><img src={image.data} alt={asset.title} className="h-full w-full object-contain"/></TokenCircle></div>:<img src={image.data} alt={asset.title} className="max-h-[55dvh] w-full rounded-lg bg-muted/30 object-contain"/>):<p role="status" className="text-sm">{image.isError?"Artwork unavailable or access denied.":"Loading artwork…"}</p>):preview.data?asset.kind==="audio"?<audio controls preload="none" src={preview.data} className="w-full" aria-label={asset.title}/>:<video controls preload="metadata" src={preview.data} className="max-h-[55dvh] w-full rounded-lg"/>:<p role="status" className="text-sm">{preview.isError?"Preview unavailable or access denied.":"Loading preview…"}</p>}
  {asset.kind!=="image"&&<Button size="sm" variant="outline" disabled={preview.isFetching} onClick={()=>void preview.refetch()}>Refresh playback link</Button>}
  <div className="flex flex-wrap gap-1 text-xs text-muted-foreground">{asset.collections.map(c=><span key={c} className="rounded-md border px-2 py-1">{c}</span>)}{asset.private&&<span className="rounded-md border px-2 py-1">Private recording</span>}</div>
  {asset.captions.length>0&&<p className="text-sm break-words">{asset.captions.join(" · ")}</p>}
  {asset.links.length>0&&<div className="space-y-1"><p className="text-xs font-medium text-muted-foreground">Linked to</p>{asset.links.map(l=><div key={l.kind+":"+l.id}><SourceLink projectId={projectId} link={l}/></div>)}</div>}
  <Button onClick={()=>void download()} disabled={busy}><Download/>{busy?"Preparing…":"Download original"}</Button>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </div>;
}
export function ProjectMediaGallery({projectId,entries,canEdit}:{projectId:string;entries:LoreEntry[];canEdit:boolean}){
 const account=useQuery({queryKey:["project-media-account",projectId],gcTime:0,staleTime:0,retry:false,queryFn:async()=>{const {data,error}=await supabase.auth.getUser();if(error||!data.user)throw new Error("Sign in to view media.");return data.user.id;}});
 if(!account.data)return <div className="workspace-page"><h1 className="text-3xl">Media Gallery</h1><p className="mt-3 text-sm text-muted-foreground">{account.isError?"Could not verify your account.":"Opening project media…"}</p>{account.isError&&<Button onClick={()=>void account.refetch()}>Retry</Button>}</div>;
 return <MediaWorkspace key={projectId+":"+account.data} projectId={projectId} userId={account.data} entries={entries} canEdit={canEdit}/>;
}
function MediaWorkspace({projectId,userId,entries,canEdit}:{projectId:string;userId:string;entries:LoreEntry[];canEdit:boolean}){
 const [collection,setCollection]=useState<MediaCollection>("All media"),[kind,setKind]=useState<MediaKind|"all">("all"),[search,setSearch]=useState(""),[sort,setSort]=useState<"recent"|"oldest"|"name">("recent"),[view,setView]=useState<"grid"|"list">("grid"),[page,setPage]=useState(0),[selected,setSelected]=useState<string|null>(null);
 const favouritesKey="calibre:media-favourites:"+userId+":"+projectId;
 const [favourites,setFavourites]=useState<Set<string>>(()=>{try{const saved:unknown=JSON.parse(localStorage.getItem(favouritesKey)??"[]");return new Set(Array.isArray(saved)?saved.filter((v):v is string=>typeof v==="string"):[]);}catch{return new Set();}});
 function toggleFavourite(id:string){setFavourites(old=>{const next=new Set(old);if(next.has(id))next.delete(id);else next.add(id);try{localStorage.setItem(favouritesKey,JSON.stringify([...next]));}catch{}return next;});}
 const checkWorld=useServerFn(worldAudioAvailability),checkQueue=useServerFn(backgroundAudioAvailable),listQueue=useServerFn(listBackgroundAudio);
 // Scope cache to the signed-in account, world and role. Existing private audio policy is retained.
 const key=[projectId,userId,canEdit] as const;
 const signature=useMemo(()=>entries.map(e=>e.id+":"+e.updated_at).join("|"),[entries]);
 const artwork=useQuery({queryKey:["project-media-artwork",...key,signature],queryFn:()=>loadProjectArtwork(projectId,entries,canEdit),staleTime:0,gcTime:0});
 const worldEnabled=useQuery({queryKey:["project-media-world-enabled",...key],enabled:canEdit,queryFn:()=>checkWorld(),retry:false,staleTime:60000});
 const queueEnabled=useQuery({queryKey:["project-media-queue-enabled",...key],enabled:canEdit,queryFn:()=>checkQueue(),retry:false,staleTime:60000});
 const worldAudio=useQuery({queryKey:["project-media-world-audio",...key],enabled:canEdit&&worldEnabled.data?.enabled===true,queryFn:()=>loadWorldMediaAudio(userId,projectId),staleTime:0,gcTime:0,retry:false});
 const characterAudio=useQuery({queryKey:["project-media-character-audio",...key,signature],enabled:canEdit,queryFn:()=>loadCharacterMediaAudio(userId,projectId,entries),staleTime:0,gcTime:0,retry:false});
 const queued=useQuery({queryKey:["project-media-queued-audio",...key,signature],enabled:canEdit&&queueEnabled.data?.enabled===true,queryFn:async()=>loadQueuedMediaAudio(projectId,entries,await listQueue({data:{projectId}})),staleTime:0,gcTime:0,retry:false});
 const assets=useMemo(()=>mergeMedia([...(artwork.data??[]),...(canEdit?worldAudio.data??[]:[]),...(canEdit?characterAudio.data??[]:[]),...(canEdit?queued.data??[]:[])]),[artwork.data,worldAudio.data,characterAudio.data,queued.data,canEdit]);
 const filtered=useMemo(()=>filterProjectMedia(assets,collection,kind,search,favourites,sort),[assets,collection,kind,search,favourites,sort]);
 const pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE)),currentPage=Math.min(page,pages-1),visible=filtered.slice(currentPage*PAGE_SIZE,(currentPage+1)*PAGE_SIZE);
 const paths=visible.flatMap(a=>a.kind==="image"&&a.source.kind==="file"&&a.source.bucket==="project-files"?[a.source.path]:[]);
 const previews=useQuery({queryKey:["project-media-thumbnails",...key,paths],enabled:view==="grid"&&paths.length>0,gcTime:0,staleTime:10000,refetchInterval:15000,refetchIntervalInBackground:false,retry:false,queryFn:async()=>{
  const {data,error}=await supabase.storage.from("project-files").createSignedUrls(paths,20);
  if(error)throw error;
  return Object.fromEntries((data??[]).filter(d=>d.path&&d.signedUrl&&!d.error).map(d=>[d.path!,d.signedUrl]));
 }});
 const active=assets.find(a=>a.id===selected);
 const sources=[{name:"Artwork and maps",query:artwork,enabled:true},{name:"Private character audio",query:characterAudio,enabled:canEdit},{name:"World audio availability",query:worldEnabled,enabled:canEdit},{name:"Private world audio",query:worldAudio,enabled:canEdit&&worldEnabled.data?.enabled===true},{name:"Background audio availability",query:queueEnabled,enabled:canEdit},{name:"Completed audio jobs",query:queued,enabled:canEdit&&queueEnabled.data?.enabled===true}];
 const failures=sources.filter(s=>s.enabled&&s.query.isError).map(s=>s.name),loading=sources.some(s=>s.enabled&&s.query.isPending),fetching=sources.some(s=>s.enabled&&s.query.isFetching);
 function refresh(){for(const s of sources)if(s.enabled)void s.query.refetch();}
 useEffect(()=>setPage(0),[collection,kind,search,sort]);
 return <div className="workspace-page min-w-0 space-y-4">
  <header className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow">Creative Studio</p><h1 className="mt-1 text-3xl sm:text-4xl">Media Gallery</h1><p className="mt-1 text-sm text-muted-foreground">Your project's saved artwork, maps and accessible recordings, organised without copying files.</p></div><Button variant="outline" disabled={fetching} onClick={refresh}><RefreshCw className={cn(fetching&&"animate-spin")}/>Refresh</Button></header>
  {failures.length>0&&<p role="alert" className="rounded-md border border-destructive/30 p-3 text-sm">Could not load: {failures.join(", ")}. Other available media remains visible. Refresh to retry.</p>}
  <div className="grid min-w-0 gap-3 lg:grid-cols-[190px_minmax(0,1fr)]">
   <nav aria-label="Media collections" className="flex min-w-0 gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible"><span className="hidden px-2 py-1 text-xs font-medium text-muted-foreground lg:block">Collections</span>{MEDIA_COLLECTIONS.map(c=><Button key={c} variant={collection===c?"secondary":"ghost"} aria-pressed={collection===c} onClick={()=>setCollection(c)} className="shrink-0 justify-between gap-2 whitespace-nowrap text-sm lg:w-full">{c}<span className="text-xs tabular-nums text-muted-foreground">{c==="All media"?assets.length:c==="Favourites"?assets.filter(a=>favourites.has(a.id)).length:assets.filter(a=>a.collections.includes(c)).length}</span></Button>)}</nav>
   <section className="min-w-0 space-y-3">
    <div className="flex flex-wrap gap-2"><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search titles, lore, captions, tags…" aria-label="Search media" className="h-11 min-w-0 flex-1 basis-40"/><select className="min-h-11 max-w-full rounded-md border bg-background px-2 text-sm" aria-label="Media type" value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="all">All types</option><option value="image">Images</option><option value="audio">Audio</option><option value="video">Video</option></select><select className="min-h-11 rounded-md border bg-background px-2 text-sm" aria-label="Sort media" value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="recent">Newest</option><option value="oldest">Oldest</option><option value="name">Name A–Z</option></select><div role="group" aria-label="Gallery view" className="flex rounded-md border"><Button variant={view==="grid"?"secondary":"ghost"} size="icon" aria-label="Grid view" aria-pressed={view==="grid"} onClick={()=>setView("grid")}><LayoutGrid/></Button><Button variant={view==="list"?"secondary":"ghost"} size="icon" aria-label="List view" aria-pressed={view==="list"} onClick={()=>setView("list")}><List/></Button></div></div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>{filtered.length} {filtered.length===1?"asset":"assets"}{loading?" · Loading additional sources…":""}</span>{pages>1&&<div className="flex items-center gap-1"><Button size="icon" variant="outline" aria-label="Previous media page" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}><ChevronLeft/></Button><span className="px-2">Page {currentPage+1} of {pages}</span><Button size="icon" variant="outline" aria-label="Next media page" disabled={currentPage+1>=pages} onClick={()=>setPage(currentPage+1)}><ChevronRight/></Button></div>}</div>
    {!filtered.length&&<div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">{loading?"Loading media…":failures.length?"No matching media from the available sources.":search||collection!=="All media"||kind!=="all"?"No media matches these filters.":"Saved project media will appear here automatically. Approve artwork or save a recording in its original studio."}</div>}
    {previews.isError&&view==="grid"&&paths.length>0&&<p className="text-xs text-muted-foreground">Thumbnails could not load. Open an asset to retry its preview.</p>}
    <div className={view==="grid"?"grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-3 2xl:grid-cols-4":"space-y-2"}>
     {visible.map(asset=>{
      const url=asset.source.kind==="file"?previews.data?.[asset.source.path]:undefined;
      return <article key={asset.id} className={cn("min-w-0 rounded-lg border bg-card overflow-hidden",view==="list"&&"flex items-center gap-2")}>
       <button type="button" onClick={()=>setSelected(asset.id)} className={cn("min-w-0 text-left hover:bg-accent/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",view==="grid"?"w-full":"flex flex-1 items-center gap-3")}>
        <div className={cn("grid place-items-center bg-muted/40 overflow-hidden",view==="grid"?"aspect-square w-full":"size-12 shrink-0")}>{asset.collections.includes("Tokens")?<TokenCircle diameter={view==="grid"?"preview":"icon"}>{view==="grid"&&url?<img src={url} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain"/>:<ImageIcon className="size-4 text-muted-foreground"/>}</TokenCircle>:view==="grid"&&url?<img src={url} alt="" loading="lazy" decoding="async" className="size-full object-contain"/>:<AssetIcon kind={asset.kind}/>}</div>
        <div className="min-w-0 p-2"><p className="line-clamp-2 break-words text-sm font-medium">{asset.title}</p><p className="mt-1 truncate text-xs text-muted-foreground">{asset.kind} · {asset.collections.join(" / ")}</p></div>
       </button>
       <div className={cn("flex items-center justify-between gap-1 px-2",view==="grid"?"border-t":"shrink-0")}><span className="min-w-0 truncate text-[11px] text-muted-foreground">{asset.private?"Private":asset.links[0]?.label??"Project media"}</span><Button variant="ghost" size="icon" aria-label={(favourites.has(asset.id)?"Remove favourite: ":"Favourite: ")+asset.title} aria-pressed={favourites.has(asset.id)} onClick={()=>toggleFavourite(asset.id)}><Star className={cn(favourites.has(asset.id)&&"fill-primary text-primary")}/></Button></div>
      </article>;
     })}
    </div>
    <p className="text-xs text-muted-foreground">Favourites are saved on this device. Manage, assign or delete linked files in their original studios. Temporary image drafts remain in Spark Activity until approved.</p>
   </section>
  </div>
  <Dialog open={!!active} onOpenChange={open=>{if(!open)setSelected(null);}}><DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle className="break-words">{active?.title??"Media"}</DialogTitle><DialogDescription>Original project asset and its linked sources.</DialogDescription></DialogHeader>{active&&<MediaDetail key={active.id} projectId={projectId} asset={active}/>}</DialogContent></Dialog>
 </div>;
}
