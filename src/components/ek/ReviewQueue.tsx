import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { discardLoreReview, listLoreReviews, reviewLore } from "@/lib/ek/ai/lore-review.functions";
import { activityPollingInterval, sparkActivityImagesKey } from "@/lib/ek/spark-activity";
import type { ReviewJob } from "@/lib/ek/review-queue";
import { supabase } from "@/integrations/supabase/client";

type Queue = {
  owner: string | null;
  jobs: ReviewJob[];
  loading: boolean;
  fetching: boolean;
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
        queryClient.removeQueries({ queryKey: sparkActivityImagesKey(previous) });
        queryClient.removeQueries({queryKey:["spark-audio-jobs",previous]});
        queryClient.removeQueries({queryKey:["durable-audio-enabled",previous]});
        queryClient.removeQueries({ predicate: ({ queryKey }) => (queryKey[0] === "character-draft-jobs" && queryKey[2] === previous) || (queryKey[0] === "character-draft" && queryKey[1] === previous) || (queryKey[0] === "spark-image-jobs" && queryKey[3] === previous) });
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
  const { data, isError, isPending, isFetching, refetch } = useQuery({
    queryKey: key,
    enabled: Boolean(owner),
    queryFn: () => list({ data: { projectId } }),
    refetchInterval: (query) => query.state.data?.some((job) => job.status === "running") ? 4000 : activityPollingInterval(false),
    refetchIntervalInBackground: false,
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

  return <Context.Provider value={{ owner, jobs: data ?? [], loading: isPending, fetching: isFetching, start, clear, error: isError, reload: refetch }}>{children}</Context.Provider>;
}

export function useReviewQueue() {
  const queue = useContext(Context);
  if (!queue) throw new Error("ReviewQueueProvider is required");
  return queue;
}
