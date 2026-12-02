export const sparkActivityImagesKey = (owner: string | null, projectId?: string) =>
  projectId ? ["spark-activity-images", owner, projectId] as const : ["spark-activity-images", owner] as const;

export type SparkActivityTool = "review" | "artwork" | "token";

export function parseSparkActivity(search: Record<string, unknown>): { spark?: SparkActivityTool } {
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
