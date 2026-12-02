import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { discardLoreReview, listLoreReviews, reviewLore } from "@/lib/ek/ai/lore-review.functions";
import type { ReviewJob } from "@/lib/ek/review-queue";
import { supabase } from "@/integrations/supabase/client";

type Queue = {
  jobs: ReviewJob[];
  error: boolean;
  reload: () => Promise<unknown>;
  start: ReturnType<typeof useServerFn<typeof reviewLore>>;
  clear: (id: string) => Promise<void>;
};
const Context = createContext<Queue | null>(null);

export function ReviewQueueProvider({ children, projectId }: { children: ReactNode; projectId: string }) {
  const [owner, setOwner] = useState<string | null>(null);
  const queryClient = useQueryClient();
  useEffect(() => {
    let previous: string | null = null;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user.id ?? null;
      if (previous && previous !== next) {
        queryClient.removeQueries({ queryKey: ["spark-lore-reviews", previous] });
      }
      previous = next;
      setOwner(next);
    });
    return () => subscription.unsubscribe();
  }, [queryClient]);

  const key = ["spark-lore-reviews", owner, projectId] as const;
  const list = useServerFn(listLoreReviews);
  const create = useServerFn(reviewLore);
  const discard = useServerFn(discardLoreReview);
  const { data, isError, refetch } = useQuery({
    queryKey: key,
    enabled: Boolean(owner),
    queryFn: () => list({ data: { projectId } }),
    refetchInterval: (query) => query.state.data?.some((job) => job.status === "running") ? 4000 : false,
    staleTime: 0,
  });

  const start: Queue["start"] = async (input) => {
    if (!owner) return { ok: false, error: "Sign in before starting a Spark review." };
    const result = await create(input);
    if (result.ok) {
      await queryClient.cancelQueries({ queryKey: key });
      // Let the tray begin polling immediately, even if the first refresh fails.
      // Never refill an account cache that was cleared during sign-out.
      if (queryClient.getQueryState(key)) {
        queryClient.setQueryData<ReviewJob[]>(key, (jobs = []) => [
          result.job, ...jobs.filter((job) => job.entryId !== result.job.entryId),
        ]);
      }
    }
    void queryClient.invalidateQueries({ queryKey: key });
    return result;
  };

  async function clear(id: string) {
    if (!await discard({ data: { id, projectId } })) throw new Error("Could not discard the Spark review.");
    await queryClient.cancelQueries({ queryKey: key });
    queryClient.setQueryData<ReviewJob[]>(key, (jobs) => jobs?.filter((job) => job.id !== id));
    void queryClient.invalidateQueries({ queryKey: key });
  }

  return <Context.Provider value={{ jobs: data ?? [], start, clear, error: isError, reload: refetch }}>{children}</Context.Provider>;
}

export function useReviewQueue() {
  const queue = useContext(Context);
  if (!queue) throw new Error("ReviewQueueProvider is required");
  return queue;
}

export function ReviewQueueBar({ projectId }: { projectId: string }) {
  const { clear, jobs, error, reload } = useReviewQueue();
  const [expanded, setExpanded] = useState(false);
  const current = jobs.filter((job) => job.projectId === projectId);

  if (error) {
    return <div className="flex items-center gap-2 border-b px-3 py-1 text-xs">
      <span role="status">Spark reviews could not be loaded.</span>
      <Button size="sm" variant="ghost" onClick={() => void reload()}>Retry</Button>
    </div>;
  }
  if (!current.length) return null;

  const running = current.filter((job) => job.status === "running").length;
  const ready = current.filter((job) => job.status === "ready").length;
  const failed = current.length - running - ready;

  return <div className="shrink-0 border-b bg-background px-3 py-1.5 text-xs">
    <button type="button" className="flex w-full items-center justify-between gap-2 text-left"
      aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
      <span aria-live="polite" className="min-w-0 font-medium">
        Spark reviews · {running} running · {ready} ready{failed ? ` · ${failed} failed` : ""}
      </span>
      <span className="shrink-0 text-primary">{expanded ? "Hide" : "View"}</span>
    </button>
    {expanded && <div className="mt-2 max-h-48 space-y-2 overflow-y-auto">
      {current.map((job) => <div key={job.id} className="flex flex-wrap items-center gap-2 rounded border p-2">
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{job.name}</div>
          <div className="text-muted-foreground">
            {job.status === "running" ? "Reviewing…" : job.status === "ready" ? "Ready for approval" : job.error ?? "Failed"}
          </div>
        </div>
        <Button asChild size="sm" variant="outline">
          <Link to="/p/$projectId/lore/$entryId" params={{ projectId: job.projectId, entryId: job.entryId }}
            onClick={() => setExpanded(false)}>Open entry</Link>
        </Button>
        {job.status !== "running" && <Button size="sm" variant="ghost" onClick={() => {
          if (job.status === "failed" || window.confirm("Discard this unapplied review?")) {
            void clear(job.id).catch(() => toast.error("Could not discard the Spark review."));
          }
        }}>Discard</Button>}
      </div>)}
      <p className="text-muted-foreground">Review drafts are kept for seven days.</p>
    </div>}
  </div>;
}
