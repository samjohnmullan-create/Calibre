export const sparkActivityImagesKey = (owner: string | null, projectId?: string) =>
  projectId ? ["spark-activity-images", owner, projectId] as const : ["spark-activity-images", owner] as const;

export type SparkActivityTool = "review" | "artwork" | "token" | "reference-sheet" | "character-draft";
export type SparkActivitySearch = { spark?: SparkActivityTool; sparkJob?: string };
export type ReferenceSheetLaunch = { jobId?: string; consume: () => void };

export function parseSparkActivity(search: Record<string, unknown>): SparkActivitySearch {
  if (search.spark === "reference-sheet" || search.spark === "character-draft") {
    const id = search.sparkJob;
    return { spark: search.spark, sparkJob: typeof id === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ? id : undefined };
  }
  return search.spark === "review" || search.spark === "artwork" || search.spark === "token" ? { spark: search.spark } : {};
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
    case "unknown": return "Awaiting confirmation";
    default: return "Submitting";
  }
}

export function isActiveImageJob(status: string) {
  return status !== "completed" && status !== "failed";
}
