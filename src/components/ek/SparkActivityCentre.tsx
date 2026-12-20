import {EditDownload} from "./atlas/BackgroundEdits";
import {useWorldAudit} from "@/components/ek/WorldAuditProvider";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, CheckCircle2, Clock3, ImageIcon, ListChecks, RefreshCw, ScrollText, Search, AudioLines } from "lucide-react";
import { toast } from "sonner";
import { CharacterDraftDialog } from "@/components/ek/CharacterDraftDialog";
import { listCharacterDraftJobs, discardCharacterDraftJob } from "@/lib/ek/ai/character-draft-queue.functions";
import { characterDraftJobsKey, type CharacterDraftJob } from "@/lib/ek/character-draft-queue";
import { useReviewQueue } from "@/components/ek/ReviewQueue";
import {BackgroundSceneCollection} from "@/components/ek/write/BackgroundSceneCollection";
import {SaveWorldAudio} from "@/components/ek/WorldAudioLibrary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { backgroundAudioAvailable, listBackgroundAudio, getBackgroundAudioLink } from "@/lib/ek/ai/narration.functions";
import { listSparkImageActivity } from "@/lib/ek/ai/spark-activity.functions";
import {listAtlasMapJobs} from "@/lib/ek/ai/atlas-map-queue.functions";
import {atlasMapJobsKey} from "@/lib/ek/atlas-map-queue";
import {useAtlasGenerationDeletion} from "@/components/ek/atlas/useAtlasGenerationDeletion";
import { getCloudArtworkModel, TENCENT_IMAGE_MODEL } from "@/lib/ek/ai/cloud-artwork-models";
import { getPortraitModel } from "@/lib/ek/ai/portrait-models";
import {
  atlasMapActivityItem, audioActivityItem, activityKey, activityPollingInterval, filterActivity, imageActivityItem, isActiveImageJob,
  observeActivity, reviewActivityItem, sparkActivityImagesKey,
  type ActivityItem, type ActivityObservation, type ImageActivity,
} from "@/lib/ek/spark-activity";

const filters = ["All", "Active", "Ready", "Failed"] as const;
type Filter = typeof filters[number];
type Source = "reviews" | "characters" | "runpod" | "tencent" | "audio" | "atlas";

function kindLabel(job: ActivityItem) {
  if(job.kind==="map")return "Atlas map artwork";
  if (job.kind === "audio") return (job.audioKind==="music"||job.audioKind==="music-pro")?"Music Forge":job.audioKind==="effects"||job.audioKind==="ambience"?"Sound Forge":"Background narration";
  if (job.kind === "review") return "Lore review";
  if (job.kind === "character-draft") return "Character draft";
  if (job.kind === "reference-sheet") return "Reference sheet";
  return job.model === TENCENT_IMAGE_MODEL ? "Tencent artwork" : "Runpod artwork";
}
function modelLabel(model?: string) {
  return model ? getCloudArtworkModel(model)?.label ?? getPortraitModel(model)?.label ?? model : null;
}
function actionLabel(job: ActivityItem) {
  if (job.kind === "review") return job.group === "Ready" ? "Review result" : "Open review";
  if (job.kind === "character-draft") return "Open character draft";
  if (job.kind === "reference-sheet") return job.group === "Ready" ? "View sheet" : "Open sheet queue";
  return job.group === "Ready" ? "View artwork" : "Open image queue";
}
function ActivityStatus({ job }: { job: ActivityItem }) {
  const Icon = job.group === "Ready" ? CheckCircle2 : job.group === "Failed" ? AlertCircle : Clock3;
  return <span className={"inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium " +
    (job.group === "Failed" ? "text-destructive" : job.group === "Ready" ? "text-primary" : "text-muted-foreground")}>
    <Icon aria-hidden className="h-3.5 w-3.5" />{job.status}
  </span>;
}

function AudioActivityResult({projectId,job}:{projectId:string;job:ActivityItem}){
 const read=useServerFn(getBackgroundAudioLink);
 const [url,setUrl]=useState<string|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const objectUrl=useRef<string|null>(null),mounted=useRef(true),running=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);};},[]);
 async function load(){
  if((!job.chapterId&&!job.entryId)||running.current)return;running.current=true;setBusy(true);setError("");
  try{const r=await read({data:{projectId,...(job.chapterId?{chapterId:job.chapterId}:{entryId:job.entryId!}),id:job.id}});if(!mounted.current)return;if(!r.ok){setError(r.error);return;}
   const response=await fetch(r.url,{credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store"});if(!response.ok||!response.body)throw new Error("Recording unavailable.");
   const reader=response.body.getReader(),parts:Uint8Array[]=[];let size=0;
   try{while(true){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>r.maxBytes||!mounted.current)throw new Error("Recording unavailable.");parts.push(next.value);}}finally{await reader.cancel().catch(()=>{});}
   if(!mounted.current)return;
   if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);
   objectUrl.current=URL.createObjectURL(new Blob(parts.map(p=>new Uint8Array(p)),{type:"audio/mpeg"}));setUrl(objectUrl.current);
  }catch{if(mounted.current)setError("Audio unavailable.");}
  finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 if(job.group!=="Ready")return null;
 return <div className="w-full min-w-0 space-y-2"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={load}>{busy?"Loading audio…":"Load recording"}</Button>{url&&<><audio controls className="w-full" src={url} aria-label="Background audio recording"/><a className="text-xs text-primary underline" href={url} download={(job.audioKind==="music"||job.audioKind==="music-pro")?"forge-music.mp3":"background-audio.mp3"}>Download recording</a><SaveWorldAudio key={url} projectId={projectId} url={url} label={job.name} role={(job.audioKind==="music"||job.audioKind==="music-pro")?"music":job.audioKind==="ambience"?"ambience":job.audioKind==="effects"?"effects":"dialogue"}/></>}{error&&<p role="alert" className="text-xs text-destructive">{error}</p>}</div>;
}

export function SparkActivityCentre({ projectId, compact=false }: { projectId: string; compact?:boolean }) {
  const [open, setOpen] = useState(false);
  const audit=useWorldAudit();
  const [filter, setFilter] = useState<Filter>("All");
  const [search, setSearch] = useState("");
  const [newCharacterDraft, setNewCharacterDraft] = useState<string>();
  const [removing, setRemoving] = useState<string | null>(null);
  const reviews = useReviewQueue();
  const qc = useQueryClient();
  const listDrafts = useServerFn(listCharacterDraftJobs);
  const discardDraft = useServerFn(discardCharacterDraftJob);
  const listImages = useServerFn(listSparkImageActivity);
  const owner = reviews.owner;
  const listAtlas=useServerFn(listAtlasMapJobs);
  const atlasDeletion=useAtlasGenerationDeletion(projectId,owner);
  const atlas=useQuery({queryKey:atlasMapJobsKey(owner,projectId),enabled:!!owner,queryFn:()=>listAtlas({data:{projectId}}),refetchInterval:q=>activityPollingInterval(!!q.state.data?.jobs.some(j=>j.status==="running"),open),retry:false});
  const atlasItems=useMemo(()=>(atlas.data?.jobs??[]).map(atlasMapActivityItem),[atlas.data]);
  const checkAudio=useServerFn(backgroundAudioAvailable),listAudio=useServerFn(listBackgroundAudio);
  const audioEnabled=useQuery({queryKey:["durable-audio-enabled",owner],enabled:!!owner,queryFn:()=>checkAudio(),staleTime:60000,retry:false}).data?.enabled===true;
  const audio=useQuery({queryKey:["spark-audio-jobs",owner,projectId],enabled:!!owner&&audioEnabled,queryFn:()=>listAudio({data:{projectId}}),refetchInterval:q=>activityPollingInterval(!!q.state.data?.some(j=>j.status==="queued"||j.status==="running"),open),refetchIntervalInBackground:false,gcTime:0,staleTime:0,retry:false});
  const audioItems=useMemo(()=>audioEnabled?(audio.data??[]).map(audioActivityItem):[],[audioEnabled,audio.data]);
  const draftsKey = characterDraftJobsKey(projectId, owner);
  const drafts = useQuery<CharacterDraftJob[]>({
    queryKey: draftsKey,
    enabled: Boolean(owner),
    queryFn: () => listDrafts({ data: { projectId } }),
    refetchInterval: query => activityPollingInterval(!!query.state.data?.some(job => job.status === "running"), open),
    refetchIntervalInBackground: false,
    staleTime: 0,
  });
  const imageKey = sparkActivityImagesKey(owner, projectId);
  // Keep lightweight job summaries active outside the dialog. Each provider has
  // its own cache and error state; queue invalidations still use the shared prefix.
  const runpod = useQuery<ImageActivity[]>({
    queryKey: [...imageKey, "runpod"],
    enabled: Boolean(owner),
    queryFn: () => listImages({ data: { projectId, provider: "runpod" } }),
    refetchInterval: query => activityPollingInterval(!!query.state.data?.some(job => isActiveImageJob(job.status)), open),
    refetchIntervalInBackground: false,
    staleTime: 0,
  });
  const tencent = useQuery<ImageActivity[]>({
    queryKey: [...imageKey, "tencent"],
    enabled: Boolean(owner),
    queryFn: () => listImages({ data: { projectId, provider: "tencent" } }),
    refetchInterval: query => activityPollingInterval(!!query.state.data?.some(job => isActiveImageJob(job.status)), open),
    refetchIntervalInBackground: false,
    staleTime: 0,
  });
  const reviewItems = useMemo(() => reviews.jobs.filter(job => job.projectId === projectId).map(job => reviewActivityItem("review", job)), [reviews.jobs, projectId]);
  const draftItems = useMemo(() => (drafts.data ?? []).map(job => reviewActivityItem("character-draft", job)), [drafts.data]);
  const runpodItems = useMemo(() => (runpod.data ?? []).map(imageActivityItem), [runpod.data]);
  const tencentItems = useMemo(() => (tencent.data ?? []).map(imageActivityItem), [tencent.data]);
  const activity = useMemo(() => owner ? [...reviewItems, ...draftItems, ...runpodItems, ...tencentItems, ...audioItems,...atlasItems] : [],
    [owner, reviewItems, draftItems, runpodItems, tencentItems, audioItems,atlasItems]);
  const counts = { All: activity.length, Active: 0, Ready: 0, Failed: 0 };
  for (const job of activity) counts[job.group]++;
  const visible = filterActivity(activity, filter, search);
  const loading = !!owner && (reviews.loading || drafts.isPending || runpod.isPending || tencent.isPending || (audioEnabled&&audio.isPending)||atlas.isPending);
  const fetching = reviews.fetching || drafts.isFetching || runpod.isFetching || tencent.isFetching || (audioEnabled&&audio.isFetching)||atlas.isFetching;
  const unavailable = [
    reviews.error && "Lore reviews", drafts.isError && "Character drafts",
    runpod.isError && "Runpod", tencent.isError && "Tencent", audioEnabled&&audio.isError&&"Audio",atlas.isError&&"Atlas maps",
  ].filter(Boolean).join(", ");
  const scope = owner ? owner + ":" + projectId : "";
  const observations = useRef<{ scope: string; sources: Partial<Record<Source, ActivityObservation>> }>({ scope: "", sources: {} });

  useEffect(() => {
    // Never announce a different user's/world's cached history, or treat an
    // incomplete/error response as a completed job.
    if (observations.current.scope !== scope) observations.current = { scope, sources: {} };
    if (!scope) return;
    const sources: { source: Source; healthy: boolean; items: ActivityItem[] }[] = [
      { source: "reviews", healthy: !reviews.loading && !reviews.fetching && !reviews.error, items: reviewItems },
      { source: "characters", healthy: drafts.isSuccess && !drafts.isFetching, items: draftItems },
      { source: "runpod", healthy: runpod.isSuccess && !runpod.isFetching, items: runpodItems },
      { source: "tencent", healthy: tencent.isSuccess && !tencent.isFetching, items: tencentItems },
      { source: "audio", healthy: audioEnabled&&audio.isSuccess&&!audio.isFetching, items: audioItems },
      {source:"atlas",healthy:atlas.isSuccess&&!atlas.isFetching,items:atlasItems},
    ];
    let ready = 0, failed = 0;
    for (const source of sources) {
      if (!source.healthy) continue;
      const observed = observeActivity(observations.current.sources[source.source], source.items);
      observations.current.sources[source.source] = observed.next;
      ready += observed.completed.length;
      failed += observed.failed.length;
    }
    const reveal = (next: Filter) => () => {
      if (observations.current.scope !== scope) return;
      setSearch(""); setFilter(next); setOpen(true);
    };
    if (ready) toast.success(ready === 1 ? "Spark result ready" : ready + " Spark results ready", {
      description: "Open Activity to inspect the result before saving it.",
      action: { label: "View activity", onClick: reveal("Ready") },
    });
    if (failed) toast.error(failed === 1 ? "A Spark job needs attention" : failed + " Spark jobs need attention", {
      description: "Review the error and the original tool before retrying.",
      action: { label: "View activity", onClick: reveal("Failed") },
    });
  }, [scope, reviewItems, draftItems, runpodItems, tencentItems,
    reviews.loading, reviews.fetching, reviews.error, drafts.isSuccess, drafts.isFetching,
    runpod.isSuccess, runpod.isFetching, tencent.isSuccess, tencent.isFetching, audioEnabled,audio.isSuccess,audio.isFetching,audioItems,atlas.isSuccess,atlas.isFetching,atlasItems]);

  const previousScope = useRef(scope);
  useEffect(() => {
    if (previousScope.current && previousScope.current !== scope) {
      setOpen(false); setFilter("All"); setSearch(""); setNewCharacterDraft(undefined); setRemoving(null);
    }
    previousScope.current = scope;
  }, [scope]);

  function refresh() {
    if (!owner) return;
    void Promise.allSettled([reviews.reload(), drafts.refetch(), runpod.refetch(), tencent.refetch(),atlas.refetch(), ...(audioEnabled?[audio.refetch()]:[])]);
  }

  async function removeAtlasHistory(target:import("@/lib/ek/atlas-generation-history").AtlasGenerationRemoval){
    try{const ids=await atlasDeletion.remove(target);if(ids!==null)toast.success(ids.length?ids.length+" Atlas generation(s) deleted. Imported maps are unchanged.":"No settled failed generations to clear.");}
    catch(e){toast.error(e instanceof Error?e.message:"Could not delete Atlas generation history.");}
  }
  async function removeJob(job: ActivityItem) {
    if (removing || !owner || job.group === "Active") return;
    if (job.group === "Ready" && !window.confirm("Discard this unapplied " + (job.kind === "review" ? "review" : "character draft") + "?")) return;
    const key = activityKey(job);
    setRemoving(key);
    try {
      if (job.kind === "review") await reviews.clear(job.id);
      else if (job.kind === "character-draft") {
        if (!await discardDraft({ data: { projectId, id: job.id } })) throw new Error();
        await qc.invalidateQueries({ queryKey: draftsKey });
      }
    } catch { toast.error("Could not discard this draft. Refresh activity and try again."); }
    finally { setRemoving(current => current === key ? null : current); }
  }

  return <><Dialog open={open} onOpenChange={setOpen}>
    <div className={compact?"flex min-w-0 shrink-0 items-center":"flex shrink-0 justify-end border-b bg-background px-3 py-1"}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className={compact?"h-11 max-w-full gap-1.5 px-2":"h-9 max-w-full gap-2 px-2"} aria-label={"Spark activity"+(counts.Active?" · "+counts.Active+" active":"")+(counts.Ready?" · "+counts.Ready+" ready":"")} disabled={!owner}>
          <ListChecks aria-hidden className="h-4 w-4 shrink-0 text-primary" />
          <span className={compact?"hidden xl:inline":"inline"}>Spark activity</span>
          {(counts.Active > 0 || counts.Ready > 0) && <span className={compact?"hidden truncate text-xs font-normal tabular-nums text-muted-foreground sm:inline":"truncate text-xs font-normal tabular-nums text-muted-foreground"}>
            {counts.Active > 0 && counts.Active + " active"}{counts.Active > 0 && counts.Ready > 0 && " · "}{counts.Ready > 0 && counts.Ready + " ready"}
          </span>}
          {!!unavailable && <AlertCircle aria-label="Some activity is unavailable" className="h-4 w-4 shrink-0 text-muted-foreground" />}
        </Button>
      </DialogTrigger>
    </div>
    <DialogContent className="max-h-[92dvh] w-[calc(100%-1rem)] max-w-2xl grid-rows-[auto_auto_minmax(0,1fr)] gap-3 rounded-xl p-3 sm:p-6">
      <DialogHeader className="pr-8 text-left">
        <DialogTitle className="font-display text-2xl">Spark Activity Centre</DialogTitle>
        <DialogDescription>Jobs and results for this world. Results never change your lore until you approve them.</DialogDescription>
      </DialogHeader>
      <div className="space-y-2 border-b pb-3">
        {audit?.ready&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-xs"><div><p className="font-medium">World Audit</p><p className="text-muted-foreground">{audit.busy==="run"?"Reviewing batch "+((audit.currentBatch??0)+1):audit.busy?"Preparing world check…":audit.plan?audit.plan.completed.length+" / "+audit.plan.selected.length+" selected batches checked":audit.check?audit.check.findings.length+" rule-based findings":"Check the consistency of your world."}</p></div><Button asChild variant="outline" size="sm"><Link to="/p/$projectId/lore" params={{projectId}} search={{studio:"audit"}} onClick={()=>setOpen(false)}>Open audit</Link></Button></div>}
        <div className="grid grid-cols-3 gap-2" aria-label="Activity summary">
          {(["Active","Ready","Failed"] as const).map(group => <button key={group} type="button"
            onClick={() => setFilter(group)} aria-pressed={filter === group}
            className={"min-h-14 rounded-md border p-2 text-left " + (filter === group ? "border-primary bg-accent" : "bg-card hover:bg-accent")}>
            <span className="block text-lg font-semibold tabular-nums">{counts[group]}</span>
            <span className="text-xs text-muted-foreground">{group}</span>
          </button>)}
        </div>
        <div className="flex min-w-0 gap-2">
          <div className="relative min-w-0 flex-1">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
            <Input aria-label="Search Spark activity" placeholder="Search names, models or jobs…" value={search} onChange={event => setSearch(event.target.value)} className="h-11 pl-9" />
          </div>
          <Button variant="outline" size="icon" className="h-11 w-11 shrink-0" aria-label="Refresh activity" disabled={!owner || fetching} onClick={refresh}>
            <RefreshCw aria-hidden className={fetching ? "h-4 w-4 animate-spin motion-reduce:animate-none" : "h-4 w-4"} />
          </Button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button size="sm" className="min-h-9" variant={filter === "All" ? "secondary" : "ghost"} aria-pressed={filter === "All"} onClick={() => setFilter("All")}>All jobs ({counts.All})</Button>
          <span className="text-xs tabular-nums text-muted-foreground">{visible.length} shown{unavailable ? " · partial data" : ""}</span>
        </div>
      </div>
      <div className="min-h-0 space-y-2 overscroll-contain overflow-y-auto pr-1">
        {!!unavailable && <div role="status" className="rounded-lg border p-3 text-sm">
          <p className="font-medium">Some activity could not be refreshed</p>
          <p className="mt-1 text-xs text-muted-foreground">{unavailable}. Other sources remain visible; shown records may be older. Refresh to try again.</p>
        </div>}
        {!visible.length && (loading ? <p role="status" className="text-sm text-muted-foreground">Loading activity…</p>
          : <p className="text-sm text-muted-foreground">{!owner ? "Sign in to view activity." : unavailable ? "No matching jobs from the available sources." : search.trim() || filter !== "All" ? "No jobs match this filter." : "No background Spark jobs in this world yet."}</p>)}
        {filter==="All"&&!search.trim()&&audioEnabled&&<BackgroundSceneCollection key={scope} projectId={projectId} jobs={audio.data??[]}/>}
        {(atlas.data?.jobs??[]).some(j=>j.status==="failed")&&(filter==="All"||filter==="Failed")&&<Button type="button" size="sm" variant="outline" disabled={!!atlasDeletion.removing} onClick={()=>void removeAtlasHistory({kind:"failed"})}>{atlasDeletion.removing==="failed"?"Clearing…":"Clear failed Atlas generations"}</Button>}
        {visible.map(job => {
          const Icon = job.kind === "audio" ? AudioLines : job.kind === "review" || job.kind === "character-draft" ? ScrollText : ImageIcon;
          const validTime = Number.isFinite(job.time) && job.time > 0;
          return <article key={activityKey(job)} className="space-y-2 rounded-lg border bg-card p-3">
            <div className="flex items-start gap-2">
              <Icon aria-hidden className="mt-1 h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="break-words font-medium">{job.name || "Untitled job"}</div>
                <p className="mt-0.5 text-xs text-muted-foreground">{kindLabel(job)}</p>
                {job.model && <p className="mt-0.5 break-words text-xs text-muted-foreground">{modelLabel(job.model)}</p>}
                {validTime && <time className="mt-1 block text-xs text-muted-foreground" dateTime={new Date(job.time).toISOString()}>{new Date(job.time).toLocaleString()}</time>}
              </div>
              <ActivityStatus job={job} />
            </div>
            {job.error && <p className="break-words rounded bg-muted p-2 text-xs text-muted-foreground">{job.error}</p>}
            {job.uncertain && <p className="text-xs text-muted-foreground">Submission has not been confirmed. Refresh rather than starting a duplicate paid job.</p>}
            {job.group === "Failed" && <p className="text-xs text-muted-foreground">Inspect the original tool before trying again. A new generation may cost coins.</p>}
            <div className="flex flex-wrap gap-2">
              {job.kind==="map"&&atlas.data?.jobs.find(j=>j.id===job.id)?.edit?(job.group==="Ready"?<EditDownload key={scope+job.id} projectId={projectId} id={job.id}/>:null):job.kind==="map"?<Button asChild variant="outline" size="sm" className="min-h-10"><Link to="/p/$projectId/atlas/import" params={{projectId}} search={{create:true}} onClick={()=>setOpen(false)}>{job.group==="Ready"?"Review map":"Open Atlas queue"}</Link></Button>:job.kind==="audio" ? <AudioActivityResult key={scope+":"+job.id} projectId={projectId} job={job}/> : job.entryId ? <Button asChild variant="outline" size="sm" className="min-h-10">
                <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: job.entryId }}
                  search={{ spark: job.kind, sparkJob: job.kind === "reference-sheet" || job.kind === "character-draft" || job.kind === "artwork" ? job.id : undefined }}
                  onClick={() => setOpen(false)}>{actionLabel(job)}</Link>
              </Button> : <Button variant="outline" size="sm" className="min-h-10" onClick={() => {
                setOpen(false); setNewCharacterDraft(job.id);
              }}>{actionLabel(job)}</Button>}
              {job.kind==="map"&&job.group!=="Active"&&<Button type="button" size="sm" variant="ghost" className="min-h-10 text-destructive" disabled={!!atlasDeletion.removing} onClick={()=>void removeAtlasHistory({kind:"one",id:job.id})}>{atlasDeletion.removing===job.id?"Deleting…":"Delete generation"}</Button>}
              {(job.kind === "character-draft" || job.kind === "review") && job.group !== "Active" &&
                <Button variant="ghost" size="sm" className="min-h-10" disabled={!!removing} onClick={() => void removeJob(job)}>
                  {removing === activityKey(job) ? "Discarding…" : "Discard"}
                </Button>}
            </div>
          </article>;
        })}
        <p className="px-1 py-2 text-xs text-muted-foreground">Activity checks automatically while this workspace is open. Ready images include recent image history; review and character drafts are retained for seven days. Jobs from other worlds are not shown.</p>
      </div>
    </DialogContent>
  </Dialog>
  {newCharacterDraft && owner && <CharacterDraftDialog key={newCharacterDraft} projectId={projectId} jobId={newCharacterDraft}
    onClose={() => setNewCharacterDraft(undefined)} />}
  </>;
}
