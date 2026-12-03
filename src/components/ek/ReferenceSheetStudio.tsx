import { SparkSelect } from "./SparkGenerationControls";
import { TencentResolutionPicker } from "@/components/ek/TencentResolutionPicker";
import { TENCENT_IMAGE_MODEL, type TencentResolution } from "@/lib/ek/ai/cloud-artwork-models";
import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Images, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useSignedUrl } from "@/lib/ek/api";
import { supabase } from "@/integrations/supabase/client";
import { cloudArtworkModels, getCloudArtworkModel } from "@/lib/ek/ai/cloud-artwork-models";
import { imageResponseError, streamImage } from "@/lib/ek/ai/stream-image";
import { deliverArtwork } from "@/lib/ek/artwork-download";
import { identitySlots, identityValue, identityPaths } from "@/lib/ek/character-identity";
import { REFERENCE_SHEET_PREFIX, sheetStyles, type SheetStyle, type SheetSubject, type QueuedReferenceSheet } from "@/lib/ek/reference-sheet";
import { renderReferenceSheet } from "@/lib/ek/reference-sheet-render";
import { galleryKey } from "@/lib/ek/lore-gallery";
import { imageActivityStatus, isActiveImageJob, sparkActivityImagesKey, type ReferenceSheetLaunch } from "@/lib/ek/spark-activity";
import type { ArtworkSource } from "@/lib/ek/artwork-reference";
function SourceTile({source,rank,disabled,onClick}:{source:ArtworkSource;rank:number;disabled:boolean;onClick:()=>void}){
  const {data:url}=useSignedUrl(source.path);
  return <button type="button" aria-pressed={rank>0} disabled={disabled} onClick={onClick} className="w-24 shrink-0 space-y-1 rounded border p-1 text-xs disabled:opacity-50">
    <div className="relative grid aspect-[3/4] place-items-center overflow-hidden rounded bg-muted">{url?<img src={url} alt={source.label} loading="lazy" decoding="async" className="h-full w-full object-contain"/>:"Loading…"}{rank>0&&<span className="absolute left-0 top-0 bg-primary px-2 text-primary-foreground">{rank}</span>}</div>
    <span className="block truncate">{source.label}</span>
  </button>;
}
type SheetJob = { id: string; status: string; error: string | null; createdAt: string; imageUrl: string | null; sheet: QueuedReferenceSheet; authenticatedPreview?: boolean };

export function ReferenceSheetStudio({launch,projectId,entryId,name,properties,sources,onBeforeGenerate,subject="character",approvedPaths=[]}:{launch?:ReferenceSheetLaunch;projectId:string;entryId:string;name:string;properties:unknown;sources:ArtworkSource[];onBeforeGenerate:()=>Promise<void>;subject?:SheetSubject;approvedPaths?:string[]}){
  const species = subject === "species";
  const qc=useQueryClient();
  const [open,setOpen]=useState(false);
  const [mode,setMode]=useState<"quick"|"curated">("quick");
  const [source,setSource]=useState<"lore"|"identity"|"gallery">("lore");
  const [engine,setEngine]=useState(TENCENT_IMAGE_MODEL);
  const [tencentResolution,setTencentResolution]=useState<TencentResolution>("1K");
  const [style,setStyle]=useState<SheetStyle>("photorealistic");
  const [facts,setFacts]=useState(true);
  const [brief,setBrief]=useState("");
  const [picked,setPicked]=useState<string[]>([]);
  const [visible,setVisible]=useState(8);
  const [result,setResult]=useState<Blob>();
  const [saved,setSaved]=useState(false);
  const [preview,setPreview]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [queuedJobId, setQueuedJobId] = useState<string>();
  const [requestedJobId, setRequestedJobId] = useState<string>();
  const queueKey = ["reference-sheet-jobs", projectId, entryId] as const;
  const jobs = useQuery<SheetJob[]>({
    queryKey: queueKey, enabled: open,
    refetchInterval: (query) => query.state.data?.some((job) => isActiveImageJob(job.status)) ? 8000 : false,
    queryFn: async ({ signal }): Promise<SheetJob[]> => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Sign in again.");
      const params = new URLSearchParams({ project_id: projectId, entry_id: entryId, kind: "reference-sheet" });
      const response = await fetch("/api/generate-artwork?" + params, {
        headers: { Authorization: "Bearer " + data.session.access_token }, signal, cache: "no-store",
      });
      if (!response.ok) throw new Error(await imageResponseError(response));
      return (await response.json()).jobs;
    },
  });
  const cloud=getCloudArtworkModel(engine)!;
  const pins=species ? approvedPaths.filter(path=>sources.some(item=>item.path===path)) : identityPaths(properties);
  const curatedSpecies=species&&mode==="curated";
  const pickLimit=curatedSpecies ? 4 : cloud.maxReferences;
  const views=species
    ? picked.flatMap(path=>sources.filter(item=>item.path===path))
    : identitySlots.map(slot=>({label:slot.label,path:identityValue(properties,slot.key)})).filter(s=>s.path&&sources.some(x=>x.path===s.path));
  const paths=source==="lore"?[]:source==="identity"?pins.slice(0,cloud.maxReferences):picked;
  const valid=source==="lore"||(paths.length>0&&paths.length<=cloud.maxReferences&&paths.every(p=>sources.some(s=>s.path===p)));
  useEffect(()=>{if(!result){setPreview("");return;}const url=URL.createObjectURL(result);setPreview(url);return()=>URL.revokeObjectURL(url);},[result]);
  function reset() {
    setResult(undefined); setSaved(false); setError(""); setQueuedJobId(undefined); setRequestedJobId(undefined);
  }
  function start(){setMode("quick");setSource(pins.length?"identity":sources.length?"gallery":"lore");setPicked(sources.slice(0,1).map(s=>s.path));reset();setOpen(true);}
  useEffect(() => {
    if (!launch) return;
    launch.consume();
    reset();
    setRequestedJobId(launch.jobId);
    setMode("quick");
    setOpen(true);
  }, [launch]);

  const viewQueued = useCallback(async (job: SheetJob) => {
    if (!job.imageUrl || job.sheet.subject !== subject) return;
    setBusy(true); setError(""); setRequestedJobId(undefined);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Sign in again.");
      const headers=new Headers();
      if(job.authenticatedPreview !== false){
        if(!job.imageUrl.startsWith("/api/generate-artwork?"))throw new Error("Invalid private sheet preview.");
        headers.set("Authorization","Bearer "+data.session.access_token);
      }else{
        // Signed storage links must never receive the user's session bearer.
        if(new URL(job.imageUrl).protocol!=="https:")throw new Error("Invalid sheet storage link.");
      }
      const response = await fetch(job.imageUrl, { headers, cache: "no-store" });
      if (!response.ok) throw new Error(await imageResponseError(response));
      const image = await response.blob();
      const rendered = await renderReferenceSheet(job.sheet.name, [], [{ label: "Generated sheet", image }],
        false, true, job.sheet.subject, job.sheet.facts);
      setResult(rendered); setQueuedJobId(job.id); setSaved(false); setMode("quick");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not open this sheet.");
    } finally { setBusy(false); }
  }, [subject]);

  useEffect(() => {
    if (!open || busy || !requestedJobId || !jobs.data) return;
    const target = jobs.data.find((job) => job.id === requestedJobId);
    if (target?.status === "completed" && target.imageUrl) void viewQueued(target);
  }, [busy, jobs.data, open, requestedJobId, viewQueued]);

  async function create(){
    if(busy||(mode==="quick"&&!valid)||(mode==="curated"&&!views.length))return;
    setBusy(true);reset();
    try{
      await onBeforeGenerate();
      if(mode==="quick"){
        const {data}=await supabase.auth.getSession();if(!data.session)throw new Error("Sign in again.");
        const payload = {
          project_id: projectId, entry_id: entryId, cloudModel: engine,
          ...(engine === TENCENT_IMAGE_MODEL ? { cloudResolution: tencentResolution } : {}),
          cloudReferencePaths: paths, referenceSheet: style, brief, includeSheetFacts: facts,
        };
        if (engine === TENCENT_IMAGE_MODEL) {
          try {
            const response = await fetch("/api/generate-artwork", {
              method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + data.session.access_token },
              body: JSON.stringify({ ...payload, background: true, request_id: crypto.randomUUID() }),
            });
            if (!response.ok) throw new Error(await imageResponseError(response));
            toast.success("Reference sheet queued", { description: "Open the finished draft in Spark activity." });
          } finally {
            void qc.invalidateQueries({ queryKey: queueKey });
            void qc.invalidateQueries({ queryKey: sparkActivityImagesKey(data.session.user.id, projectId) });
          }
          return;
        }
        let final:string|undefined;
        await streamImage("/api/generate-artwork",payload,(url,isFinal)=>{if(isFinal)final=url;},undefined,{Authorization:"Bearer "+data.session.access_token});
        if(!final)throw new Error("No finished sheet returned.");
        const image=await(await fetch(final)).blob();
        setResult(await renderReferenceSheet(name,properties,[{label:"Generated sheet",image}],facts,true,subject));
      }else{
        const panels=await Promise.all(views.map(async view=>{const {data,error}=await supabase.storage.from("project-files").download(view.path);if(error||!data)throw new Error("Could not load "+view.label);return {label:view.label,image:data};}));
        setResult(await renderReferenceSheet(name,properties,panels,facts,false,subject));
      }
    }catch(e){setError(e instanceof Error?e.message:"Could not create reference sheet.");}finally{setBusy(false);}
  }
  async function save(){
    if(!result||busy||saved)return;
    setBusy(true);setError("");
    try{
      if(result.size>25*1024*1024)throw new Error("Sheet exceeds the 25 MB gallery limit. Download it instead.");
      const path=projectId+"/gallery/"+entryId+"/reference-sheet-"+(queuedJobId ?? crypto.randomUUID())+".png";
      const {error:uploadError}=await supabase.storage.from("project-files").upload(path,result,{contentType:"image/png",upsert:!!queuedJobId});if(uploadError)throw uploadError;
      const {error:rowError}=await supabase.from("lore_gallery_images").upsert({project_id:projectId,lore_entry_id:entryId,storage_path:path,caption:REFERENCE_SHEET_PREFIX+(mode==="quick"?"Generated":"Curated")}, { onConflict: "lore_entry_id,storage_path", ignoreDuplicates: true });
      if(rowError){if(!queuedJobId)await supabase.storage.from("project-files").remove([path]);throw rowError;}
      setSaved(true);await qc.invalidateQueries({queryKey:galleryKey(entryId)});toast.success("Reference sheet saved to gallery");
    }catch(e){setError(e instanceof Error?e.message:"Could not save the sheet.");}finally{setBusy(false);}
  }
  const sheetJobs = jobs.data?.filter((job) => job.sheet.subject === subject) ?? [];
  const missingRequestedJob = requestedJobId && jobs.isSuccess && !sheetJobs.some((job) => job.id === requestedJobId);
  const showPicker = curatedSpecies || (mode==="quick"&&source==="gallery");
  const picker = showPicker && <div className="space-y-1">
    <p className="text-xs">{picked.length}/{pickLimit} selected</p>
    <div className="flex gap-2 overflow-x-auto">
      {[...picked.flatMap(path=>sources.filter(item=>item.path===path)),...sources.filter(item=>!picked.includes(item.path)).slice(0,visible)].map(item=><SourceTile key={item.path} source={item} rank={picked.indexOf(item.path)+1} disabled={!picked.includes(item.path)&&picked.length>=pickLimit} onClick={()=>{
        setPicked(old=>old.includes(item.path)?old.filter(path=>path!==item.path):[...old,item.path]);
        reset();
      }}/>) }
    </div>
    {sources.length>visible+picked.length&&<button type="button" className="text-xs underline" onClick={()=>setVisible(n=>n+8)}>Show more references</button>}
  </div>;
  return <>
    <Button variant="outline" size="sm" onClick={start}><Images className="mr-1 h-4 w-4"/>Create reference sheet</Button>
    <Dialog open={open} onOpenChange={v=>{if(!busy){setOpen(v);if(!v)reset();}}}>
      <DialogContent className="max-h-[94dvh] w-[calc(100%-1rem)] max-w-4xl overflow-auto p-3 sm:p-6">
        <DialogHeader><DialogTitle className="font-display text-xl">Reference Sheet Studio</DialogTitle><DialogDescription>{name} · {species ? "Generate a turnaround or assemble a sheet from your artwork." : "Save a reference sheet alongside your cover and identity pins."}</DialogDescription></DialogHeader>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="grid min-h-24 md:min-h-40 place-items-center overflow-hidden rounded-md border bg-muted/20">{preview?<img src={preview} alt={species?"Completed species reference sheet":"Completed character reference sheet"} className="max-h-[65dvh] w-full object-contain"/>:<div className="p-3 md:p-6 text-center text-sm text-muted-foreground">{busy?<Loader2 className="mx-auto mb-2 h-7 w-7 animate-spin"/>:<Images className="mx-auto mb-2 h-8 w-8"/>}{busy?"Creating sheet…":"Your sheet preview"}</div>}</div>
          <fieldset disabled={busy} className="min-w-0 space-y-3">
            {(sheetJobs.length > 0 || jobs.isError || missingRequestedJob) && <section aria-label="Reference sheet queue" className="space-y-2 rounded border p-2">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm">Sheet queue</strong>
                <Button type="button" variant="ghost" size="sm" disabled={jobs.isFetching} onClick={() => void jobs.refetch()}>Refresh</Button>
              </div>
              {jobs.isError && <p role="status" className="text-xs text-destructive">Sheet activity could not be loaded.</p>}
              {missingRequestedJob && <p role="status" className="text-xs text-muted-foreground">This draft is no longer in the sheet queue.</p>}
              <ul className="max-h-48 space-y-2 overflow-y-auto">
                {sheetJobs.map((job) => <li key={job.id} className="rounded border p-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span>{imageActivityStatus(job.status)} · {new Date(job.createdAt).toLocaleString()}</span>
                    {job.imageUrl && <Button type="button" variant="outline" size="sm" onClick={() => void viewQueued(job)}>View</Button>}
                  </div>
                  {job.error && <p className="mt-1 text-destructive">{job.error}</p>}
                </li>)}
              </ul>
            </section>}
            <label className="block text-sm font-medium">Generation method<select className="mt-1 w-full rounded border bg-background p-2" value={mode} onChange={e=>{const next=e.target.value as typeof mode;setMode(next);if(species)setPicked(old=>old.slice(0,next==="curated"?4:cloud.maxReferences));reset();}}><option value="quick">Quick sheet · one paid request</option><option value="curated">Curated sheet · free assembly</option></select></label>
            {mode==="quick"?<>
              <label className="block text-sm font-medium">Source<select className="mt-1 w-full rounded border bg-background p-2" value={source} onChange={e=>{setSource(e.target.value as typeof source);reset();}}><option value="lore">Lore only</option><option value="identity" disabled={!pins.length}>{species?"Approved species references + lore":"Pinned identity + lore"}</option><option value="gallery" disabled={!sources.length}>Selected images + lore</option></select></label>
              <SparkSelect label="Model" value={engine} disabled={busy} onChange={value=>{setEngine(value);setPicked(old=>old.slice(0,getCloudArtworkModel(value)?.maxReferences??1));reset();}}>{cloudArtworkModels.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</SparkSelect>
              {engine===TENCENT_IMAGE_MODEL&&<TencentResolutionPicker value={tencentResolution} onChange={value=>{setTencentResolution(value);reset();}} disabled={busy}/>}
              <p className="text-xs text-muted-foreground">{cloud.price}. {engine === TENCENT_IMAGE_MODEL ? "Finished drafts appear in Spark activity." : "Keep this window open."} {source==="identity"?paths.length+(species?" approved images selected.":" pinned images selected."):""}</p>
              {picker}
              {!valid&&<p className="text-xs text-destructive">Choose valid existing references or lore only.</p>}
              <label className="block text-sm font-medium">Style<select className="mt-1 w-full rounded border bg-background p-2" value={style} onChange={e=>{setStyle(e.target.value as SheetStyle);reset();}}>{sheetStyles.map(s=><option key={s} value={s}>{species&&s==="technical character design"?"technical creature design":s}</option>)}</select></label>
              <label className="block text-sm font-medium">Extra direction<Textarea value={brief} maxLength={2000} rows={2} onChange={e=>{setBrief(e.target.value);reset();}}/></label>
            </>:curatedSpecies?<><p className="text-sm text-muted-foreground">Choose up to four images from this species. They will appear in selection order.</p>{picker}{!sources.length&&<p className="text-xs text-muted-foreground">Add a cover or gallery image first.</p>}</>:<p className="text-sm text-muted-foreground">{views.length}/4 approved views available. Only pinned views are assembled; use Generate view on the Identity sheet to fill missing slots. No AI request is made.</p>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={facts} onChange={e=>{setFacts(e.target.checked);reset();}}/>Include canonical lore facts</label>
            <Button className="w-full" disabled={busy||(mode==="quick"?!valid:!views.length)} onClick={()=>void create()}>{busy?"Working…":mode==="quick"?(engine===TENCENT_IMAGE_MODEL?"Queue sheet":"Generate sheet"):"Assemble sheet"}</Button>
            <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!result||busy||saved} onClick={()=>void save()}><Save className="mr-1 h-4 w-4"/>{saved?"Saved":"Save to gallery"}</Button><Button variant="outline" disabled={!result||busy} onClick={()=>{if(result)void deliverArtwork(result,subject+"-reference-sheet.png").catch(e=>setError(String(e)));}}><Download className="mr-1 h-4 w-4"/>PNG</Button></div>
            {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
          </fieldset>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
