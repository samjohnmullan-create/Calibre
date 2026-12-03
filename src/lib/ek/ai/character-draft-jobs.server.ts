import { openLoreReviewJobs, type ReviewJobStore } from "./lore-review-jobs.server";
import { createSupabaseReviewStore } from "./postgres-review-jobs.server";
import { sparkJobDatabasePath } from "./spark-job-database.server";
import { refundFailedReviews } from "./lore-review-runner.server";
import type { CharacterDraftResult } from "@/lib/ek/character-draft-queue";

let store: ReturnType<typeof openLoreReviewJobs<CharacterDraftResult>> | undefined;
let durableStore: ReviewJobStore<CharacterDraftResult> | undefined;

export function characterDraftJobs(): ReviewJobStore<CharacterDraftResult> {
  if (process.env.CALIBRE_DURABLE_CHARACTER_DRAFTS === "1") return durableStore ??= createSupabaseReviewStore<CharacterDraftResult>("character");
  return store ??= openLoreReviewJobs<CharacterDraftResult>(
    process.env.CALIBRE_CHARACTER_DRAFT_DB_PATH ?? sparkJobDatabasePath("characters.sqlite"),
    Date.now,
    "character draft",
  );
}

export async function readCharacterDraftJobs(owner: string, projectId: string) {
  const jobs = characterDraftJobs();
  const result = await jobs.list(owner, projectId);
  await refundFailedReviews(owner, jobs).catch(() => {});
  return result;
}
