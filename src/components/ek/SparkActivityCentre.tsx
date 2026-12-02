import { TENCENT_IMAGE_MODEL } from "@/lib/ek/ai/cloud-artwork-models";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ImageIcon, ListChecks, RefreshCw, ScrollText } from "lucide-react";
import { toast } from "sonner";
import { CharacterDraftDialog } from "@/components/ek/CharacterDraftDialog";
import { listCharacterDraftJobs, discardCharacterDraftJob } from "@/lib/ek/ai/character-draft-queue.functions";
import { characterDraftJobsKey, type CharacterDraftJob } from "@/lib/ek/character-draft-queue";
import { useReviewQueue } from "@/components/ek/ReviewQueue";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { listSparkImageActivity } from "@/lib/ek/ai/spark-activity.functions";
import { imageActivityStatus, isActiveImageJob, sparkActivityImagesKey } from "@/lib/ek/spark-activity";

const filters = ["All", "Active", "Ready", "Failed"] as const;
type Filter = typeof filters[number];
type Activity = {
  id: string;
  entryId: string | null;
  name: string;
  kind: "review" | "artwork" | "reference-sheet" | "character-draft";
  time: number;
  group: Exclude<Filter, "All">;
  status: string;
  model?: string;
  error?: string | null;
};

export function SparkActivityCentre({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("All");
  const [newCharacterDraft, setNewCharacterDraft] = useState<string>();
  const reviews = useReviewQueue();
  const qc = useQueryClient();
  const listDrafts = useServerFn(listCharacterDraftJobs);
  const discardDraft = useServerFn(discardCharacterDraftJob);
  const draftsKey = characterDraftJobsKey(projectId, reviews.owner);
  const drafts = useQuery<CharacterDraftJob[]>({
    queryKey: draftsKey,
    enabled: Boolean(reviews.owner),
    queryFn: () => listDrafts({ data: { projectId } }),
    refetchInterval: (query) => query.state.data?.some((job) => job.status === "running") ? 8000 : false,
    staleTime: 0,
  });
  const listImages = useServerFn(listSparkImageActivity);
  const images = useQuery({
    queryKey: sparkActivityImagesKey(reviews.owner, projectId),
    enabled: open && Boolean(reviews.owner),
    queryFn: () => listImages({ data: { projectId } }),
    refetchInterval: (query) => open && query.state.data?.some((job) => isActiveImageJob(job.status)) ? 8000 : false,
    staleTime: 0,
  });
  const activity: Activity[] = [
    ...reviews.jobs.filter((job) => job.projectId === projectId).map((job): Activity => ({
      id: job.id, entryId: job.entryId, name: job.name, kind: "review",
      time: job.startedAt, group: job.status === "running" ? "Active" : job.status === "ready" ? "Ready" : "Failed",
      status: job.status === "running" ? "Reviewing" : job.status === "ready" ? "Ready for approval" : "Failed",
      error: job.error,
    })),
    ...(drafts.data ?? []).map((job): Activity => ({
      id: job.id, entryId: job.entryId, name: job.name, kind: "character-draft",
      time: job.startedAt, group: job.status === "running" ? "Active" : job.status === "ready" ? "Ready" : "Failed",
      status: job.status === "running" ? "Drafting" : job.status === "ready" ? "Ready for approval" : "Failed",
      error: job.error,
    })),
    ...(images.data ?? []).map((job): Activity => ({
      id: job.id, entryId: job.entryId, name: job.name, kind: job.referenceSheet ? "reference-sheet" : "artwork", time: job.createdAt,
      group: job.status === "completed" ? "Ready" : job.status === "failed" ? "Failed" : "Active",
      status: imageActivityStatus(job.status), model: job.model, error: job.status === "completed" ? null : job.error,
    })),
  ];
  const ready = activity.filter((job) => job.group === "Ready").length;
  const active = activity.filter((job) => job.group === "Active").length;
  const visible = activity.filter((job) => filter === "All" || job.group === filter)
    .sort((a, b) => Number(b.group === "Active") - Number(a.group === "Active") || b.time - a.time);
  const loading = reviews.loading || images.isPending || (Boolean(reviews.owner) && drafts.isPending);
  const fetching = reviews.fetching || images.isFetching || drafts.isFetching;
  const error = reviews.error || images.isError || drafts.isError;

  function refresh() {
    void Promise.all([reviews.reload(), images.refetch(), drafts.refetch()]);
  }

  async function removeDraft(id: string) {
    try {
      if (!await discardDraft({ data: { projectId, id } })) throw new Error();
      await qc.invalidateQueries({ queryKey: draftsKey });
    } catch { toast.error("Could not discard the character draft. Refresh activity and try again."); }
  }

  return <><Dialog open={open} onOpenChange={setOpen}>
    <div className="flex shrink-0 justify-end border-b bg-background px-3 py-1">
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-9 gap-2 px-2">
          <ListChecks aria-hidden className="h-4 w-4 text-primary" />
          Spark activity
          {(active > 0 || ready > 0) && <span className="text-xs font-normal tabular-nums text-muted-foreground">
            {active > 0 && `${active} active`}{active > 0 && ready > 0 && " · "}{ready > 0 && `${ready} ready`}
          </span>}
        </Button>
      </DialogTrigger>
    </div>
    <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] max-w-2xl grid-rows-[auto_auto_minmax(0,1fr)] gap-3 rounded-xl p-4 sm:p-6">
      <DialogHeader className="pr-8 text-left">
        <DialogTitle className="font-display text-2xl">Spark Activity Centre</DialogTitle>
        <DialogDescription>Character drafts, lore reviews and background image jobs for this world.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter activity">
          {filters.map((choice) => <Button key={choice} size="sm"
            variant={filter === choice ? "secondary" : "ghost"} aria-pressed={filter === choice}
            onClick={() => setFilter(choice)}>{choice}</Button>)}
        </div>
        <Button variant="ghost" size="icon" aria-label="Refresh activity" disabled={!reviews.owner || fetching} onClick={refresh}>
          <RefreshCw aria-hidden className={fetching ? "h-4 w-4 animate-spin motion-reduce:animate-none" : "h-4 w-4"} />
        </Button>
      </div>
      <div className="min-h-0 space-y-2 overflow-y-auto pr-1">
        {error && <p role="status" className="pb-1 text-sm text-destructive">
          Some Spark activity could not be loaded. Use Refresh activity to try again.
        </p>}
        {!visible.length && (loading ? <p role="status" className="text-sm text-muted-foreground">Loading activity…</p>
          : !error && <p className="text-sm text-muted-foreground">{filter === "All" ? "No background Spark jobs in this world yet." : "No jobs match this filter."}</p>)}
        {visible.map((job) => {
          const Icon = job.kind === "review" || job.kind === "character-draft" ? ScrollText : ImageIcon;
          const label = job.kind === "review" ? "Open review" : job.kind === "character-draft" ? "Open character draft" : job.kind === "reference-sheet" ? "Open reference sheet" : "Open image queue";
          return <div key={`${job.kind}:${job.id}`} className="flex flex-wrap items-start gap-3 rounded-lg border bg-card p-3">
            <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1 basis-40">
              <div className="break-words font-medium">{job.name}</div>
              <p className="mt-0.5 text-xs text-muted-foreground">{job.kind === "review" ? "Lore review" : job.kind === "character-draft" ? "Character draft" : job.kind === "reference-sheet" ? "Tencent reference sheet" : job.model === TENCENT_IMAGE_MODEL ? "Tencent image" : "Runpod image"} · {job.status}</p>
              {job.model && <p className="mt-0.5 break-words text-xs text-muted-foreground">{job.model}</p>}
              {job.error && <p className="mt-1 break-words text-xs text-destructive">{job.error}</p>}
              <time className="mt-1 block text-xs text-muted-foreground" dateTime={new Date(job.time).toISOString()}>
                {new Date(job.time).toLocaleString()}
              </time>
            </div>
            <div className="flex flex-wrap gap-1">
              {job.entryId ? <Button asChild variant="outline" size="sm">
                <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: job.entryId }}
                  search={{ spark: job.kind, sparkJob: job.kind === "reference-sheet" || job.kind === "character-draft" ? job.id : undefined }}
                  onClick={() => setOpen(false)}>{label}</Link>
              </Button> : <Button variant="outline" size="sm" onClick={() => {
                setOpen(false);
                setNewCharacterDraft(job.id);
              }}>{label}</Button>}
              {job.kind === "character-draft" && job.group !== "Active" && <Button variant="ghost" size="sm" onClick={() => {
                if (job.group === "Failed" || window.confirm("Discard this unapplied character draft?")) void removeDraft(job.id);
              }}>Discard</Button>}
              {job.kind === "review" && job.group !== "Active" && <Button variant="ghost" size="sm" onClick={() => {
                if (job.group === "Failed" || window.confirm("Discard this unapplied review?")) {
                  void reviews.clear(job.id).catch(() => toast.error("Could not discard the Spark review."));
                }
              }}>Discard</Button>}
            </div>
          </div>;
        })}
        {visible.some((job) => job.kind === "review") && <p className="text-xs text-muted-foreground">Review drafts are kept for seven days.</p>}
      </div>
    </DialogContent>
  </Dialog>
  {newCharacterDraft && <CharacterDraftDialog key={newCharacterDraft} projectId={projectId} jobId={newCharacterDraft}
    onClose={() => setNewCharacterDraft(undefined)} />}
  </>;
}
