export const sparkActivityImagesKey = (owner: string | null, projectId?: string) =>
  projectId ? ["spark-activity-images", owner, projectId] as const : ["spark-activity-images", owner] as const;

export type SparkActivityTool = "review" | "artwork" | "token" | "reference-sheet" | "character-draft";
export type SparkActivitySearch = { spark?: SparkActivityTool; sparkJob?: string };
export type ReferenceSheetLaunch = { jobId?: string; consume: () => void };

export function parseSparkActivity(search: Record<string, unknown>): SparkActivitySearch {
  if (search.spark === "reference-sheet" || search.spark === "character-draft" || search.spark === "artwork") {
    const id = search.sparkJob;
    return { spark: search.spark, sparkJob: typeof id === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ? id : undefined };
  }
  return search.spark === "review" || search.spark === "token" ? { spark: search.spark } : {};
}

export type ImageActivity = {
  id: string;
  entryId: string;
  name: string;
  model: string;
  status: string;
  createdAt: number;
  error: string | null;
  referenceSheet?: boolean;
};

export function imageActivityStatus(status: string) {
  switch (status) {
    case "queued": return "Queued";
    case "running": return "Running";
    case "completed": return "Image ready";
    case "failed": return "Failed";
    case "expired": return "Expired";
    case "cancelled": case "canceled": return "Cancelled";
    case "timed_out": return "Timed out";
    case "unknown": return "Awaiting confirmation";
    case "submitting": return "Submitting";
    default: return "Status unavailable";
  }
}

export function isActiveImageJob(status: string) {
  return !["completed", "failed", "expired", "cancelled", "canceled", "timed_out"].includes(status);
}

export type ActivityGroup = "Active" | "Ready" | "Failed";
export type ActivityItem = {
  id: string;
  entryId: string | null;
  name: string;
  kind: "review" | "artwork" | "reference-sheet" | "character-draft" | "audio" | "map";
  chapterId?: string;
  audioKind?: "speech"|"ambience"|"effects"|"music"|"music-pro";
  time: number;
  group: ActivityGroup;
  status: string;
  model?: string;
  error?: string | null;
  uncertain?: boolean;
};
export function imageActivityItem(job: ImageActivity): ActivityItem {
  return {
    id: job.id, entryId: job.entryId, name: job.name, kind: job.referenceSheet ? "reference-sheet" : "artwork",
    time: job.createdAt, group: job.status === "completed" ? "Ready" : isActiveImageJob(job.status) ? "Active" : "Failed",
    status: imageActivityStatus(job.status), model: job.model, error: job.status === "completed" ? null : job.error,
    uncertain: job.status === "unknown",
  };
}
export function reviewActivityItem(kind: "review" | "character-draft", job: {
  id: string; entryId: string | null; name: string; startedAt: number; status: "running" | "ready" | "failed"; error?: string | null;
}): ActivityItem {
  return { id: job.id, entryId: job.entryId, name: job.name, kind, time: job.startedAt,
    group: job.status === "running" ? "Active" : job.status === "ready" ? "Ready" : "Failed",
    status: job.status === "running" ? kind === "review" ? "Reviewing" : "Drafting" : job.status === "ready" ? "Ready for approval" : "Failed",
    error: job.error };
}
export const activityKey = (job: Pick<ActivityItem, "kind" | "id">) => job.kind + ":" + job.id;
export function activityPollingInterval(active: boolean, open = false) {
  return active ? 8000 : open ? 30000 : 60000;
}
export function filterActivity(items: ActivityItem[], group: "All" | ActivityGroup, query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter(item => (group === "All" || item.group === group) &&
    terms.every(term => [item.name, item.kind, item.model, item.status].join(" ").toLowerCase().includes(term)))
    .sort((a,b) => Number(b.group === "Active") - Number(a.group === "Active") || b.time - a.time);
}
export type ActivityObservation = Map<string, Pick<ActivityItem, "time" | "group">>;
/** Observe only successful, same-account/source snapshots. Initial history, vanished
 * rows and retries with a different attempt timestamp are not completion events. */
export function observeActivity(previous: ActivityObservation | undefined, items: ActivityItem[]) {
  const next: ActivityObservation = new Map();
  const completed: ActivityItem[] = [];
  const failed: ActivityItem[] = [];
  for (const job of items) {
    const key = activityKey(job), old = previous?.get(key);
    if (old?.time === job.time && old.group === "Active" && job.group !== "Active") {
      (job.group === "Ready" ? completed : failed).push(job);
    }
    next.set(key, { time: job.time, group: job.group });
  }
  return { next, completed, failed };
}

export function audioActivityItem(job: import("./background-scene").BackgroundAudioJob): ActivityItem {
 return {id:job.id,entryId:job.entryId??null,chapterId:job.chapterId??undefined,audioKind:job.audioKind??"speech",name:job.label,kind:"audio",time:Date.parse(job.createdAt),
 group:job.status==="ready"?"Ready":job.status==="failed"?"Failed":"Active",
 status:job.status==="ready"?"Audio ready":job.status==="failed"?"Failed":job.status==="running"?"Generating audio":"Queued",error:job.error};
}

export function atlasMapActivityItem(job:import("./atlas-map-queue").AtlasMapJob):ActivityItem{
 return {id:job.id,entryId:null,name:job.name,kind:"map",time:Date.parse(job.createdAt),group:job.status==="completed"?"Ready":job.status==="running"?"Active":"Failed",status:job.status==="completed"?"Map ready":job.status==="running"?(job.phase==="planning"?"Planning geography":"Drawing map"):job.status==="expired"?"Expired":"Failed",error:job.error};
}
